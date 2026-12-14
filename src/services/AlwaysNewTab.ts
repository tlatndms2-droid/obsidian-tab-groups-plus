import { FileView, OpenViewState, Platform, Plugin, TFile, Workspace, WorkspaceLeaf, WorkspaceWindow, parseLinktext } from "obsidian";
import { around } from "monkey-around";

/*
 * '항상 새 탭으로 열기' 기능.
 * 옵시디언이 파일을 여는 공통 통로(WorkspaceLeaf.canNavigate, Workspace.getLeaf, WorkspaceLeaf.openFile)를
 * 한 곳에서 바꿔서, 링크·Ctrl+O·파일 탐색기·검색·백링크·캔버스 카드 등 모든 화면에 똑같이 적용한다.
 * - 그냥 클릭: 지금 그룹에 새 탭 (이미 다른 탭에 열린 문서면 그 탭으로 이동)
 * - Shift+W/A/S/D를 누른 채 클릭: 그 방향(위/왼쪽/아래/오른쪽)에 새 그룹을 만들어 연다 (이미 열린 문서도 하나 더 연다)
 * 데스크톱 전용. 설정이 꺼져 있으면 옵시디언 기본 동작 그대로다.
 */

type Direction = "up" | "left" | "down" | "right";
const KEY_TO_DIRECTION: Record<string, Direction> = { KeyW: "up", KeyA: "left", KeyS: "down", KeyD: "right" };
const DIRECTION_LABEL: Record<Direction, string> = {
	up: "↑ 위에 새 그룹으로 열기",
	left: "← 왼쪽에 새 그룹으로 열기",
	down: "↓ 아래에 새 그룹으로 열기",
	right: "→ 오른쪽에 새 그룹으로 열기",
};
/** 키를 누른 채 '클릭'했을 때만 방향을 쓰기 위해, 클릭 뒤 이 시간 안에 열린 경우만 인정한다. */
const CLICK_WINDOW_MS = 800;
/** 키를 뗀 뒤에도 잠깐은 검색창 글자 변경을 되돌린다 (한글 입력이 늦게 확정되는 경우 대비). */
const INPUT_GUARD_MS = 300;
/** Ctrl+O(빠른 전환) 창에만 붙이는 표시. 명령 팔레트·자동완성 등 다른 목록은 건드리지 않는다. */
const QUICK_SWITCHER_CLASS = "vt-quick-switcher";
const QUICK_SWITCHER_LIST = `.${QUICK_SWITCHER_CLASS} .prompt-results`;
const QUICK_SWITCHER_INPUT = `.${QUICK_SWITCHER_CLASS} .prompt-input`;
const SUGGESTION_ITEM = ".suggestion-item";
/**
 * 글을 쓰는 중에도 Shift+W/A/S/D를 방향 키로 쓰는 '여는 대상'. 마우스가 이 위에 있을 때만 글자 대신 방향으로 쓴다.
 * (편집 화면의 링크, 파일 탐색기·검색·백링크 항목, 캔버스 카드 제목 등)
 */
const OPEN_TARGETS = [
	"a", ".internal-link", ".cm-hmd-internal-link", ".cm-link", ".cm-url", ".cm-underline", ".internal-embed",
	".tree-item-self", ".search-result-file-title", ".search-result-file-match", ".canvas-node-label", QUICK_SWITCHER_LIST,
].join(", ");
const SHIFT_KEYS = ["ShiftLeft", "ShiftRight"];
const MOUSE_EVENTS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;

type Commands = { executeCommand(command: { id: string }, event?: unknown): boolean };

export class AlwaysNewTab {
	/** 이 기능이 방금 만든 탭. 이미 열린 문서로 이동할 때 이 탭은 닫는다. 한 번 쓰면 표시를 지운다. */
	private freshLeaves = new WeakSet<WorkspaceLeaf>();
	/** Shift+W/A/S/D로 만든 새 그룹의 탭. 이미 열린 문서여도 그대로 하나 더 연다. 한 번 쓰면 표시를 지운다. */
	private directionalLeaves = new WeakSet<WorkspaceLeaf>();
	/** 닫은 탭 → 대신 이동한 탭. 여는 쪽이 닫힌 탭에 스크롤 위치·강조를 보내도 이동한 탭으로 넘긴다. */
	private redirects = new WeakMap<WorkspaceLeaf, WorkspaceLeaf>();
	/** 이미 보고 있는 문서 안의 제목 링크 등은 새 탭을 만들지 않고 원래대로 연다. */
	private bypass = 0;
	/** 지금 누르고 있는 방향 키 (먼저 누른 순서). */
	private heldKeys: string[] = [];
	private lastClickAt = 0;
	private pointer: { x: number; y: number; target: Element | null; doc: Document } | null = null;
	private hintEl: HTMLElement | null = null;
	private markedItem: Element | null = null;
	/** Ctrl+O 검색창 보호: 방향 키를 누르는 동안 읽기 전용으로 바꾸고, 바뀐 글자는 되돌린다. */
	private guard: { input: HTMLInputElement; value: string; until: number } | null = null;
	private windows = new Map<Window, AbortController>();

	constructor(private plugin: Plugin, private isEnabled: () => boolean) {
		if (!Platform.isDesktop) return;
		AlwaysNewTab.patch(this);
		this.bindWindow(window);
		const workspace = plugin.app.workspace;
		plugin.registerEvent(workspace.on("window-open", (_win: WorkspaceWindow, win: Window) => this.bindWindow(win)));
		plugin.registerEvent(workspace.on("window-close", (_win: WorkspaceWindow, win: Window) => this.unbindWindow(win)));
	}

	private get enabled() { return Platform.isDesktop && this.isEnabled(); }

	/** 본문 영역(가운데 + 팝아웃 창)의 탭인지. 양쪽 사이드바와 호버 미리보기는 건드리지 않는다. */
	private isMainLeaf(leaf: WorkspaceLeaf | null | undefined): leaf is WorkspaceLeaf {
		if (!leaf) return false;
		const root = leaf.getRoot();
		return root === this.plugin.app.workspace.rootSplit || root instanceof WorkspaceWindow;
	}

	private isEmptyLeaf(leaf: WorkspaceLeaf) { return leaf.view?.getViewType() === "empty"; }

	private currentDirection(): Direction | null {
		if (Date.now() - this.lastClickAt > CLICK_WINDOW_MS) return null;
		const first = this.heldKeys[0];
		return first ? KEY_TO_DIRECTION[first] ?? null : null;
	}

	private static patch(self: AlwaysNewTab) {
		const workspace = self.plugin.app.workspace;
		self.plugin.register(around(WorkspaceLeaf.prototype, {
			// 탭이 '이 자리에서 다른 문서로 바뀔 수 있는지'. 기능을 켜면 본문 탭은 바뀌지 않게 해서 새 탭이 생기게 한다.
			// 빈 탭(새 탭 화면)은 그대로 써도 되므로 원래대로 둔다.
			canNavigate(old) {
				return function (this: WorkspaceLeaf) {
					if (self.enabled && !self.bypass && self.isMainLeaf(this) && !self.isEmptyLeaf(this)) return false;
					return old.call(this);
				};
			},
			openFile(old) {
				return async function (this: WorkspaceLeaf, file: TFile, openState?: OpenViewState) {
					// 표시는 한 번만 쓴다. 나중에 다른 플러그인이 이 탭에 파일을 열 때는 원래 동작대로.
					const fresh = self.freshLeaves.delete(this);
					const directional = self.directionalLeaves.delete(this);
					if (!self.enabled || directional || !(file instanceof TFile)) return old.call(this, file, openState);
					const empty = self.isEmptyLeaf(this);
					const existing = fresh || empty ? self.findOpenLeaf(file, this) : null;
					if (!existing) return old.call(this, file, openState);
					// 이미 다른 탭에 열린 문서를 그냥 열면 그 탭으로 이동한다.
					// 이 기능이 만든 탭, 또는 같은 그룹에 다른 탭이 있는 빈 탭은 닫는다 (빈 그룹 하나만 남은 경우는 둔다).
					if (fresh || (this.parent?.children?.length ?? 0) > 1) {
						self.redirects.set(this, existing);
						this.detach();
					}
					// 스크롤 위치·검색어 강조(eState)는 그대로 넘긴다.
					await old.call(existing, file, { ...openState, active: true });
					workspace.setActiveLeaf(existing, { focus: true });
				};
			},
			setEphemeralState(old) {
				return function (this: WorkspaceLeaf, state: unknown) {
					const target = self.redirects.get(this);
					if (target) return target.setEphemeralState(state);
					return old.call(this, state);
				};
			},
		}));
		self.plugin.register(around(Workspace.prototype, {
			getLeaf(original) {
				const old = original as (this: Workspace, ...args: unknown[]) => WorkspaceLeaf;
				return function (this: Workspace, newLeaf?: unknown, ...rest: unknown[]) {
					const reusable = newLeaf === undefined || newLeaf === false || newLeaf === true || newLeaf === "tab";
					if (!self.enabled || self.bypass || !reusable) return old.call(this, newLeaf, ...rest);
					const direction = self.currentDirection();
					const base = this.getMostRecentLeaf();
					if (direction && self.isMainLeaf(base)) {
						const leaf = this.createLeafBySplit(base, direction === "up" || direction === "down" ? "horizontal" : "vertical", direction === "up" || direction === "left");
						self.directionalLeaves.add(leaf);
						// 한 번 클릭에 한 번만 방향을 쓴다. 키를 계속 누른 채 다시 클릭하면 또 그 방향에 연다.
						self.lastClickAt = 0;
						return leaf;
					}
					if (newLeaf) return old.call(this, newLeaf, ...rest);
					// 지금 보고 있는 탭이 빈 탭이면 그대로 쓴다.
					if (self.isMainLeaf(base) && self.isEmptyLeaf(base)) return base;
					// 지금 그룹에 새 탭을 만든다. 다른 그룹의 빈 탭으로 가지 않도록 'tab'으로 직접 만든다.
					if (self.isMainLeaf(base)) {
						const leaf = old.call(this, "tab");
						self.freshLeaves.add(leaf);
						return leaf;
					}
					// 본문 탭이 하나도 없을 때: 새로 생긴 탭인지 부르기 전 목록과 비교한다.
					const before = new Set<WorkspaceLeaf>();
					this.iterateAllLeaves(leaf => { before.add(leaf); });
					const leaf = old.call(this, newLeaf, ...rest);
					if (!before.has(leaf)) self.freshLeaves.add(leaf);
					return leaf;
				};
			},
			openLinkText(original) {
				const old = original as (this: Workspace, ...args: unknown[]) => Promise<void>;
				return async function (this: Workspace, linktext: string, sourcePath: string, newLeaf?: unknown, ...rest: unknown[]) {
					// 지금 보고 있는 문서를 가리키는 링크(같은 문서 안의 제목 링크 등)는 새 탭을 만들지 않는다.
					if (!self.enabled || newLeaf || self.currentDirection() || !self.pointsToActiveFile(linktext, sourcePath)) {
						return old.call(this, linktext, sourcePath, newLeaf, ...rest);
					}
					self.bypass++;
					try { return await old.call(this, linktext, sourcePath, newLeaf, ...rest); }
					finally { self.bypass--; }
				};
			},
		}));
		// Ctrl+O(빠른 전환)를 열 때만 그 창에 표시를 붙인다.
		const commands = (self.plugin.app as unknown as { commands?: Commands }).commands;
		if (commands?.executeCommand) {
			self.plugin.register(around(commands, {
				executeCommand(old) {
					return function (this: Commands, command: { id: string }, ...rest: unknown[]) {
						const result = old.call(this, command, ...rest);
						if (command?.id === "switcher:open") {
							const containers = activeDocument.body.querySelectorAll(".modal-container");
							containers[containers.length - 1]?.addClass(QUICK_SWITCHER_CLASS);
						}
						return result;
					};
				},
			}));
		}
	}

	private pointsToActiveFile(linktext: string, sourcePath: string): boolean {
		const active = this.plugin.app.workspace.getMostRecentLeaf();
		if (!this.isMainLeaf(active) || !(active.view instanceof FileView) || !active.view.file) return false;
		const { path } = parseLinktext(linktext);
		const dest = path ? this.plugin.app.metadataCache.getFirstLinkpathDest(path, sourcePath)?.path : sourcePath;
		return dest === active.view.file.path;
	}

	/**
	 * 같은 문서를 보여 주는 다른 본문 탭.
	 * 문서를 직접 보여 주는 탭(로컬 그래프 등 다른 화면 제외) > 같은 그룹 > 최근에 본 탭 순으로 고른다.
	 */
	private findOpenLeaf(file: TFile, target: WorkspaceLeaf): WorkspaceLeaf | null {
		let best: WorkspaceLeaf | null = null, bestScore = -Infinity;
		this.plugin.app.workspace.iterateAllLeaves(leaf => {
			if (leaf === target || !this.isMainLeaf(leaf)) return;
			const deferred = (leaf as WorkspaceLeaf & { isDeferred?: boolean }).isDeferred === true;
			const path = leaf.view instanceof FileView ? leaf.view.file?.path
				: deferred ? (leaf.getViewState().state as { file?: unknown } | undefined)?.file : undefined;
			if (path !== file.path) return;
			const score = (leaf.parent === target.parent ? 1e15 : 0) + ((leaf as WorkspaceLeaf & { activeTime?: number }).activeTime ?? 0);
			if (score > bestScore) { best = leaf; bestScore = score; }
		});
		return best;
	}

	private bindWindow(win: Window) {
		if (this.windows.has(win)) return;
		const controller = new AbortController();
		this.windows.set(win, controller);
		const doc = win.document, signal = controller.signal;
		win.addEventListener("keydown", event => this.onKeyDown(event), { capture: true, signal });
		win.addEventListener("keyup", event => this.onKeyUp(event), { capture: true, signal });
		win.addEventListener("blur", () => this.clearHeld(), { signal });
		// Ctrl+O 검색창 보호: 한글 조합 입력은 키 막기로 안 막히는 경우가 있어, 바뀐 글자를 되돌리고 목록이 바뀌지 않게 한다.
		doc.addEventListener("beforeinput", event => { if (this.guardActive(event.target)) event.preventDefault(); }, { capture: true, signal });
		doc.addEventListener("input", event => {
			if (!this.guardActive(event.target) || !this.guard) return;
			if (this.guard.input.value !== this.guard.value) this.guard.input.value = this.guard.value;
			event.stopImmediatePropagation();
		}, { capture: true, signal });
		doc.addEventListener("pointermove", event => {
			this.pointer = { x: event.clientX, y: event.clientY, target: event.target as Element | null, doc };
			if (this.heldKeys.length) this.updateHint();
		}, { capture: true, passive: true, signal });
		doc.addEventListener("pointerdown", () => { this.lastClickAt = Date.now(); }, { capture: true, signal });
		// Shift+W/A/S/D를 누른 채 클릭하면 Shift+클릭의 원래 동작(탐색기 다중 선택, 편집 화면 범위 선택, 캔버스 다중 선택 등)
		// 대신 '그냥 클릭'으로 바꿔 전달한다. 그러면 그 화면이 평소처럼 파일을 열고, 이 기능이 방향 그룹에 연다.
		for (const type of MOUSE_EVENTS) {
			doc.addEventListener(type, event => this.unshiftClick(event), { capture: true, signal });
		}
	}

	private unbindWindow(win: Window) {
		this.windows.get(win)?.abort();
		this.windows.delete(win);
		if (this.pointer?.doc === win.document) this.pointer = null;
		if (this.hintEl?.ownerDocument === win.document) { this.hintEl.remove(); this.hintEl = null; }
	}

	private guardActive(target: EventTarget | null) {
		return !!this.guard && target === this.guard.input && (this.heldKeys.length > 0 || Date.now() < this.guard.until);
	}

	private pointerOverOpenTarget() {
		const target = this.pointer?.target;
		return !!(target instanceof Element && target.closest(OPEN_TARGETS));
	}

	/** 마우스가 Ctrl+O 창의 결과 목록 위에 있는지. 창이 마우스 아래에 막 열렸을 수도 있어 지금 위치로 다시 확인한다. */
	private pointerOverQuickSwitcher() {
		const pointer = this.pointer;
		if (!pointer) return false;
		pointer.target = pointer.doc.elementFromPoint(pointer.x, pointer.y) ?? pointer.target;
		return !!pointer.target?.closest(QUICK_SWITCHER_LIST);
	}

	private unshiftClick(event: MouseEvent) {
		if (!event.isTrusted || !event.shiftKey || !this.heldKeys.length || !this.enabled || event.button !== 0) return;
		// pointer 이벤트를 막으면 브라우저가 뒤따르는 mousedown/mouseup을 보내지 않으므로, 전달만 멈추고 기본 동작은 둔다.
		if (!("pointerId" in event)) event.preventDefault();
		event.stopImmediatePropagation();
		const init: PointerEventInit = {
			bubbles: true, cancelable: true, composed: true, view: event.view, detail: event.detail,
			screenX: event.screenX, screenY: event.screenY, clientX: event.clientX, clientY: event.clientY,
			button: event.button, buttons: event.buttons, relatedTarget: event.relatedTarget,
			shiftKey: false, ctrlKey: false, altKey: false, metaKey: false,
		};
		// 팝아웃 창에서도 맞는 창의 이벤트 종류로 만든다.
		const win = (event.view as typeof window | null) ?? window;
		const clone = "pointerId" in event
			? new win.PointerEvent(event.type, { ...init, pointerId: (event as PointerEvent).pointerId, pointerType: (event as PointerEvent).pointerType, isPrimary: (event as PointerEvent).isPrimary })
			: new win.MouseEvent(event.type, init);
		event.target?.dispatchEvent(clone);
	}

	private isTyping(event: KeyboardEvent) {
		const el = event.target instanceof HTMLElement ? event.target : null;
		return !!el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
	}

	private onKeyDown(event: KeyboardEvent) {
		if (!this.enabled || !(event.code in KEY_TO_DIRECTION) || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
		const overSwitcher = this.pointerOverQuickSwitcher();
		const overTarget = overSwitcher || this.pointerOverOpenTarget();
		// 글을 쓰는 중이면 Shift+W/A/S/D는 대문자·쌍자음 입력이다. 단, 마우스가 링크 같은 '여는 대상' 위에 있으면 방향 키로 쓴다.
		if (this.isTyping(event) && !overTarget) return;
		if (this.isTyping(event) && !overSwitcher) {
			// 편집 화면: 글자가 들어가지 않게 막고, 한글 조합도 시작되지 않도록 입력 칸에서 초점을 잠시 뺀다.
			event.preventDefault();
			const focused = event.target instanceof HTMLElement ? event.target : null;
			focused?.blur();
		}
		if (overSwitcher) {
			event.preventDefault();
			const input = this.pointer?.doc.querySelector<HTMLInputElement>(QUICK_SWITCHER_INPUT);
			if (input && this.guard?.input !== input) {
				this.releaseGuard();
				// 읽기 전용이면 한글 조합도 시작되지 않는다.
				this.guard = { input, value: input.value, until: Infinity };
				input.readOnly = true;
			}
		}
		if (!this.heldKeys.includes(event.code)) this.heldKeys.push(event.code);
		this.updateHint();
	}

	private onKeyUp(event: KeyboardEvent) {
		// Shift를 먼저 떼면 방향도 끝난다.
		if (SHIFT_KEYS.includes(event.code)) { if (this.heldKeys.length) this.clearHeld(); return; }
		const index = this.heldKeys.indexOf(event.code);
		if (index < 0) return;
		this.heldKeys.splice(index, 1);
		if (!this.heldKeys.length) this.releaseGuard();
		this.updateHint();
	}

	private releaseGuard() {
		const guard = this.guard;
		if (!guard) return;
		guard.input.readOnly = false;
		if (guard.input.value !== guard.value) guard.input.value = guard.value;
		guard.until = Date.now() + INPUT_GUARD_MS;
		window.setTimeout(() => { if (this.guard === guard && !this.heldKeys.length) this.guard = null; }, INPUT_GUARD_MS);
	}

	private clearHeld() {
		this.heldKeys = [];
		this.releaseGuard();
		this.updateHint();
	}

	/** 키를 누르는 동안 마우스 옆에 '→ 오른쪽에 새 그룹으로 열기' 같은 미리보기를 띄운다. */
	private updateHint() {
		const first = this.heldKeys[0];
		const direction = first ? KEY_TO_DIRECTION[first] : undefined;
		const pointer = this.pointer;
		const item = direction && pointer?.target instanceof Element && pointer.target.closest(QUICK_SWITCHER_LIST)
			? pointer.target.closest(SUGGESTION_ITEM) : null;
		if (this.markedItem !== item) {
			this.markedItem?.removeClass("vt-open-dir-target");
			item?.addClass("vt-open-dir-target");
			this.markedItem = item;
		}
		if (!direction || !pointer || !this.enabled) {
			this.hintEl?.remove();
			this.hintEl = null;
			return;
		}
		if (!this.hintEl || this.hintEl.ownerDocument !== pointer.doc) {
			this.hintEl?.remove();
			this.hintEl = pointer.doc.body.createDiv({ cls: "vt-open-dir-hint" });
		}
		this.hintEl.setText(DIRECTION_LABEL[direction]);
		this.hintEl.setCssStyles({ left: `${pointer.x + 16}px`, top: `${pointer.y + 18}px` });
	}

	dispose() {
		this.clearHeld();
		for (const controller of this.windows.values()) controller.abort();
		this.windows.clear();
		this.markedItem?.removeClass("vt-open-dir-target");
		document.querySelectorAll(`.${QUICK_SWITCHER_CLASS}`).forEach(el => el.removeClass(QUICK_SWITCHER_CLASS));
	}
}
