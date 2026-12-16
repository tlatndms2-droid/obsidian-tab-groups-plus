import { FileView, OpenViewState, Platform, Plugin, TFile, Workspace, WorkspaceLeaf, WorkspaceWindow, parseLinktext } from "obsidian";
import { around } from "monkey-around";
import { FOLD_BAR_SELECTOR } from "./NewGroup";

/*
 * '항상 새 탭으로 열기' 기능.
 * 옵시디언이 파일을 여는 공통 통로(WorkspaceLeaf.canNavigate, Workspace.getLeaf, WorkspaceLeaf.openFile)를
 * 한 곳에서 바꿔서, 링크·Ctrl+O·파일 탐색기·검색·백링크·캔버스 카드 등 모든 화면에 똑같이 적용한다.
 * - 그냥 클릭: 지금 그룹에 새 탭 (이미 다른 탭에 열린 문서면 그 탭으로 이동)
 * - Alt+W/A/S/D를 누른 채 클릭: 그 방향(위/왼쪽/아래/오른쪽)에 새 그룹을 만들어 연다 (이미 열린 문서도 하나 더 연다)
 * - Ctrl+클릭, '오른쪽에 열기'처럼 여는 곳을 직접 고른 경우: 옵시디언 기본 동작 그대로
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
/** Ctrl+O(빠른 전환) 창에만 붙이는 표시. 명령 팔레트·자동완성 등 다른 목록은 건드리지 않는다. */
const QUICK_SWITCHER_CLASS = "vt-quick-switcher";
const QUICK_SWITCHER_LIST = `.${QUICK_SWITCHER_CLASS} .prompt-results`;
const SUGGESTION_ITEM = ".suggestion-item";
/**
 * 마우스가 이 위에 있을 때만 Alt+W/A/S/D를 다른 단축키보다 먼저 쓴다 (예: Alt+S를 쓰는 맞춤법 검사).
 * (편집 화면의 링크, 파일 탐색기·검색·백링크 항목, 캔버스 카드 제목 등)
 */
const OPEN_TARGETS = [
	"a", ".internal-link", ".cm-hmd-internal-link", ".cm-link", ".cm-url", ".cm-underline", ".internal-embed",
	".tree-item-self", ".search-result-file-title", ".search-result-file-match", ".canvas-node-label", QUICK_SWITCHER_LIST,
].join(", ");
const ALT_KEYS = ["AltLeft", "AltRight"];
const MOUSE_EVENTS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;

type HintPoint = { doc: Document; x: number; y: number };
type KeyScope ={ handleKey(event: KeyboardEvent, context: unknown): unknown };
type Commands = { executeCommand(command: { id: string }, event?: unknown): boolean };

export class AlwaysNewTab {
	/** 이 기능이 방금 만든 탭. 이미 열린 문서로 이동할 때 이 탭은 닫는다. 한 번 쓰면 표시를 지운다. */
	private freshLeaves = new WeakSet<WorkspaceLeaf>();
	/** 그냥 클릭했을 때 다시 쓰기로 한 빈 탭. 한 번 쓰면 표시를 지운다. */
	private reusedLeaves = new WeakSet<WorkspaceLeaf>();
	/** 닫은 탭 → 대신 이동한 탭. 여는 쪽이 닫힌 탭에 스크롤 위치·강조를 보내도 이동한 탭으로 넘긴다. */
	private redirects = new WeakMap<WorkspaceLeaf, WorkspaceLeaf>();
	/** 이미 보고 있는 문서 안의 제목 링크 등은 새 탭을 만들지 않고 원래대로 연다. */
	private bypass = 0;
	/** 지금 누르고 있는 방향 키 (먼저 누른 순서). */
	private heldKeys: string[] = [];
	private lastClickAt = 0;
	/** 마우스 위치. x·y·doc은 마우스가 있는 문서 기준, hint는 힌트를 띄울 바깥 창 기준이다 (캔버스 카드 편집 칸 안이면 둘이 다르다). */
	private pointer: { x: number; y: number; target: Element | null; doc: Document; hint: HintPoint } | null = null;
	private hintEl: HTMLElement | null = null;
	private markedItem: Element | null = null;
	private windows = new Map<Window, AbortController>();
	/** 마우스를 받고 있는 iframe 문서 (캔버스 카드 편집 칸 등). */
	private frames = new Map<Document, AbortController>();

	constructor(private plugin: Plugin, private isEnabled: () => boolean) {
		if (!Platform.isDesktop) return;
		AlwaysNewTab.patch(this);
		this.bindWindow(window);
		const workspace = plugin.app.workspace;
		plugin.registerEvent(workspace.on("window-open", (_win: WorkspaceWindow, win: Window) => this.bindWindow(win)));
		plugin.registerEvent(workspace.on("window-close", (_win: WorkspaceWindow, win: Window) => this.unbindWindow(win)));
	}

	private get enabled() { return Platform.isDesktop && this.isEnabled(); }

	/** 방향 키(Alt+W/A/S/D)와 빈 탭 다시 쓰기 없이 옵시디언 기본 그대로 fn을 부른다. 사이트 리본·명령은 방향 키를 쓰지 않는다. */
	runPlain<T>(fn: () => T): T {
		this.bypass++;
		try { return fn(); }
		finally { this.bypass--; }
	}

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
					const reused = self.reusedLeaves.delete(this);
					// 여는 곳을 직접 고른 탭(방향 키, Ctrl+클릭, '오른쪽에 열기' 등)은 표시가 없으므로 이미 열린 문서도 그대로 연다.
					if (!self.enabled || !(fresh || reused) || !(file instanceof TFile)) return old.call(this, file, openState);
					const existing = self.findOpenLeaf(file, this);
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
						// 한 번 클릭에 한 번만 방향을 쓴다. 키를 계속 누른 채 다시 클릭하면 또 그 방향에 연다.
						self.lastClickAt = 0;
						return leaf;
					}
					if (newLeaf) return old.call(this, newLeaf, ...rest);
					// 지금 보고 있는 탭이 빈 탭이면 그대로 쓴다.
					if (self.isMainLeaf(base) && self.isEmptyLeaf(base)) { self.reusedLeaves.add(base); return base; }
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
		// 옵시디언은 이 플러그인보다 먼저 키를 받아 단축키를 실행한다. 방향 키로 쓸 때는 같은 키의 단축키를 건너뛴다.
		self.plugin.register(around(self.plugin.app.scope as unknown as KeyScope, {
			handleKey(old) {
				return function (this: KeyScope, event: KeyboardEvent, context: unknown) {
					if (self.isDirectionKey(event) && self.pointerOverOpenTarget()) return undefined;
					return old.call(this, event, context);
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
		this.bindPointer(doc, signal);
		// 캔버스 카드를 편집하면 편집 칸이 iframe(안쪽 창)으로 열려, 그 안의 마우스는 바깥 문서에 오지 않는다.
		// 마우스가 iframe에 들어올 때 그 문서에도 같은 마우스 처리를 붙인다. 키는 옵시디언이 바깥 창으로 넘겨준다.
		doc.addEventListener("pointerover", event => {
			const target = event.target as Element | null;
			if (target?.tagName === "IFRAME") this.bindFrame(target as HTMLIFrameElement);
		}, { capture: true, passive: true, signal });
	}

	/** 마우스 위치 기록, 클릭 시각 기록, Alt+방향 키 클릭을 그냥 클릭으로 바꾸기. */
	private bindPointer(doc: Document, signal: AbortSignal) {
		doc.addEventListener("pointermove", event => {
			this.pointer = { x: event.clientX, y: event.clientY, target: event.target as Element | null, doc, hint: this.toOuterPoint(doc, event.clientX, event.clientY) };
			if (this.heldKeys.length) this.updateHint();
		}, { capture: true, passive: true, signal });
		doc.addEventListener("pointerdown", () => { this.lastClickAt = Date.now(); }, { capture: true, signal });
		// Alt+W/A/S/D를 누른 채 클릭하면 Alt+클릭의 원래 동작(편집 화면 커서 추가 등)
		// 대신 '그냥 클릭'으로 바꿔 전달한다. 그러면 그 화면이 평소처럼 파일을 열고, 이 기능이 방향 그룹에 연다.
		for (const type of MOUSE_EVENTS) {
			doc.addEventListener(type, event => this.toPlainClick(event), { capture: true, signal });
		}
	}

	private bindFrame(frame: HTMLIFrameElement) {
		let doc: Document | null = null;
		try { doc = frame.contentDocument; } catch { /* 다른 사이트를 띄운 iframe은 들여다볼 수 없으니 건드리지 않는다. */ }
		if (!doc || this.frames.has(doc)) return;
		// 닫힌 편집 칸의 기록은 여기서 정리한다.
		for (const [old, controller] of this.frames) {
			if (!old.defaultView || old.defaultView.closed) { controller.abort(); this.frames.delete(old); }
		}
		const controller = new AbortController();
		this.frames.set(doc, controller);
		this.bindPointer(doc, controller.signal);
	}

	/** iframe 안의 좌표를 힌트를 띄울 바깥 창 좌표로 바꾼다. 캔버스 확대·축소도 반영한다. */
	private toOuterPoint(doc: Document, x: number, y: number): HintPoint {
		let frame = doc.defaultView?.frameElement as HTMLElement | null | undefined;
		while (frame) {
			const rect = frame.getBoundingClientRect();
			const scaleX = frame.offsetWidth ? rect.width / frame.offsetWidth : 1;
			const scaleY = frame.offsetHeight ? rect.height / frame.offsetHeight : 1;
			x = rect.left + (frame.clientLeft + x) * scaleX;
			y = rect.top + (frame.clientTop + y) * scaleY;
			doc = frame.ownerDocument;
			frame = doc.defaultView?.frameElement as HTMLElement | null | undefined;
		}
		return { doc, x, y };
	}

	private unbindWindow(win: Window) {
		this.windows.get(win)?.abort();
		this.windows.delete(win);
		if (this.pointer?.hint.doc === win.document) this.pointer = null;
		if (this.hintEl?.ownerDocument === win.document) { this.hintEl.remove(); this.hintEl = null; }
	}

	/** 마우스가 '여는 대상' 위에 있는지. Ctrl+O 창이 마우스 아래에 막 열렸을 수도 있어 지금 위치로 다시 확인한다. */
	private pointerOverOpenTarget() {
		const pointer = this.pointer;
		// 편집을 마쳐 닫힌 카드 편집 칸에 남은 위치는 쓰지 않는다.
		if (!pointer?.doc.defaultView) return false;
		pointer.target = pointer.doc.elementFromPoint(pointer.x, pointer.y) ?? pointer.target;
		return !!pointer.target?.closest(OPEN_TARGETS);
	}

	private toPlainClick(event: MouseEvent) {
		if (!event.isTrusted || !event.altKey || !this.heldKeys.length || !this.enabled || event.button !== 0) return;
		// pointerdown/pointerup을 막으면 브라우저가 뒤따르는 mousedown/mouseup을 보내지 않으므로, 전달만 멈추고 기본 동작은 둔다.
		// click도 pointerId가 있으므로 이름으로 구분한다. click을 막지 않으면 Alt+링크 클릭이 '링크 다운로드' 창을 띄운다.
		if (!event.type.startsWith("pointer")) event.preventDefault();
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

	private isDirectionKey(event: KeyboardEvent) {
		return this.enabled && event.code in KEY_TO_DIRECTION && event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey;
	}

	private onKeyDown(event: KeyboardEvent) {
		if (!this.isDirectionKey(event)) return;
		if (this.pointerOverOpenTarget()) {
			event.preventDefault();
			event.stopImmediatePropagation();
		}
		if (!this.heldKeys.includes(event.code)) this.heldKeys.push(event.code);
		this.updateHint();
	}

	private onKeyUp(event: KeyboardEvent) {
		// Alt를 먼저 떼면 방향도 끝난다.
		if (ALT_KEYS.includes(event.code)) { if (this.heldKeys.length) this.clearHeld(); return; }
		const index = this.heldKeys.indexOf(event.code);
		if (index < 0) return;
		this.heldKeys.splice(index, 1);
		this.updateHint();
	}

	private clearHeld() {
		this.heldKeys = [];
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
		// 접힌 막대 위에서는 막대가 '새 그룹 만들기' 안내를 따로 띄운다.
		const overBar = pointer?.target instanceof Element && !!pointer.target.closest(FOLD_BAR_SELECTOR);
		if (!direction || !pointer || !this.enabled || overBar) {
			this.hintEl?.remove();
			this.hintEl = null;
			return;
		}
		const { hint } = pointer;
		if (!this.hintEl || this.hintEl.ownerDocument !== hint.doc) {
			this.hintEl?.remove();
			this.hintEl = hint.doc.body.createDiv({ cls: "vt-open-dir-hint" });
		}
		this.hintEl.setText(DIRECTION_LABEL[direction]);
		this.hintEl.setCssStyles({ left: `${hint.x + 16}px`, top: `${hint.y + 18}px` });
	}

	dispose() {
		this.clearHeld();
		for (const controller of this.windows.values()) controller.abort();
		this.windows.clear();
		for (const controller of this.frames.values()) controller.abort();
		this.frames.clear();
		this.markedItem?.removeClass("vt-open-dir-target");
		document.querySelectorAll(`.${QUICK_SWITCHER_CLASS}`).forEach(el => el.removeClass(QUICK_SWITCHER_CLASS));
	}
}
