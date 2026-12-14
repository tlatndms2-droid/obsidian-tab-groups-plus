import { FileView, OpenViewState, Platform, Plugin, TFile, Workspace, WorkspaceLeaf, WorkspaceWindow } from "obsidian";
import { around } from "monkey-around";

/*
 * '항상 새 탭으로 열기' 기능.
 * 옵시디언이 파일을 여는 공통 통로(WorkspaceLeaf.canNavigate, Workspace.getLeaf, WorkspaceLeaf.openFile)를
 * 한 곳에서 바꿔서, 링크·Ctrl+O·파일 탐색기·검색·백링크·캔버스 카드 등 모든 화면에 똑같이 적용한다.
 * - 그냥 클릭: 지금 그룹에 새 탭 (이미 다른 탭에 열린 문서면 그 탭으로 이동)
 * - W/A/S/D를 누른 채 클릭: 그 방향(위/왼쪽/아래/오른쪽)에 새 그룹을 만들어 연다 (이미 열린 문서도 하나 더 연다)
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
const CLICK_WINDOW_MS = 1500;
/** Ctrl+O 같은 목록 창의 결과 영역. 이 위에 마우스가 있으면 W/A/S/D를 검색창에 입력하지 않는다. */
const SUGGESTION_AREA = ".prompt-results, .suggestion-container";
const SUGGESTION_ITEM = ".suggestion-item";

export class AlwaysNewTab {
	/** 이 기능이 새로 만든 탭. 이미 열린 문서로 이동할 때 이 탭은 닫는다. */
	private freshLeaves = new WeakSet<WorkspaceLeaf>();
	/** W/A/S/D로 만든 새 그룹의 탭. 이미 열린 문서여도 그대로 하나 더 연다. */
	private directionalLeaves = new WeakSet<WorkspaceLeaf>();
	/** 지금 누르고 있는 방향 키 (먼저 누른 순서). */
	private heldKeys: string[] = [];
	private lastClickAt = 0;
	private pointer: { x: number; y: number; target: Element | null; doc: Document } | null = null;
	private hintEl: HTMLElement | null = null;
	private markedItem: Element | null = null;
	private boundWindows = new WeakSet<Window>();

	constructor(private plugin: Plugin, private isEnabled: () => boolean) {
		if (!Platform.isDesktop) return;
		AlwaysNewTab.patch(this);
		this.bindWindow(window);
		plugin.registerEvent(plugin.app.workspace.on("window-open", (_win: WorkspaceWindow, win: Window) => this.bindWindow(win)));
		plugin.register(() => this.clearHeld());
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
					if (self.enabled && self.isMainLeaf(this) && !self.isEmptyLeaf(this)) return false;
					return old.call(this);
				};
			},
			openFile(old) {
				return async function (this: WorkspaceLeaf, file: TFile, openState?: OpenViewState) {
					if (!self.enabled || !(file instanceof TFile)) return old.call(this, file, openState);
					const existing = self.findOpenLeaf(file, this);
					// 이미 다른 탭에 열린 문서를 그냥 열면 그 탭으로 이동한다 (W/A/S/D로 만든 그룹은 예외).
					if (existing && !self.directionalLeaves.has(this) && (self.freshLeaves.has(this) || self.isEmptyLeaf(this))) {
						if (self.freshLeaves.has(this)) this.detach();
						await old.call(existing, file, { ...openState, active: true });
						workspace.setActiveLeaf(existing, { focus: true });
						return;
					}
					return old.call(this, file, openState);
				};
			},
		}));
		self.plugin.register(around(Workspace.prototype, {
			getLeaf(original) {
				const old = original as (this: Workspace, ...args: unknown[]) => WorkspaceLeaf;
				return function (this: Workspace, newLeaf?: unknown, ...rest: unknown[]) {
					const reusable = newLeaf === undefined || newLeaf === false || newLeaf === true || newLeaf === "tab";
					if (!self.enabled || !reusable) return old.call(this, newLeaf, ...rest);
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
					// 새로 만들어진 탭인지 알기 위해, 부르기 전의 탭 목록과 비교한다.
					const before = new Set<WorkspaceLeaf>();
					this.iterateAllLeaves(leaf => { before.add(leaf); });
					const leaf = old.call(this, newLeaf, ...rest);
					if (!before.has(leaf)) self.freshLeaves.add(leaf);
					return leaf;
				};
			},
		}));
	}

	/** 같은 문서를 보여 주는 다른 본문 탭. 같은 그룹 안의 탭, 그다음 최근에 본 탭을 먼저 고른다. */
	private findOpenLeaf(file: TFile, target: WorkspaceLeaf): WorkspaceLeaf | null {
		let best: WorkspaceLeaf | null = null, bestScore = -Infinity;
		this.plugin.app.workspace.iterateAllLeaves(leaf => {
			if (leaf === target || !this.isMainLeaf(leaf)) return;
			const path = leaf.view instanceof FileView ? leaf.view.file?.path : (leaf.getViewState().state as { file?: unknown } | undefined)?.file;
			if (path !== file.path) return;
			const score = (leaf.parent === target.parent ? 1e15 : 0) + ((leaf as WorkspaceLeaf & { activeTime?: number }).activeTime ?? 0);
			if (score > bestScore) { best = leaf; bestScore = score; }
		});
		return best;
	}

	private bindWindow(win: Window) {
		if (this.boundWindows.has(win)) return;
		this.boundWindows.add(win);
		const doc = win.document;
		this.plugin.registerDomEvent(win, "keydown", event => this.onKeyDown(event), { capture: true });
		this.plugin.registerDomEvent(win, "keyup", event => this.onKeyUp(event), { capture: true });
		this.plugin.registerDomEvent(win, "blur", () => this.clearHeld());
		this.plugin.registerDomEvent(doc, "beforeinput", event => {
			// 목록 위에서 방향 키를 누르는 동안에는 검색창에 글자가 들어가지 않게 한다 (한글 입력 상태 포함).
			if (this.heldKeys.length && this.pointerOverSuggestions()) event.preventDefault();
		}, { capture: true });
		this.plugin.registerDomEvent(doc, "pointermove", event => {
			this.pointer = { x: event.clientX, y: event.clientY, target: event.target as Element | null, doc };
			if (this.heldKeys.length) this.updateHint();
		}, { capture: true, passive: true });
		this.plugin.registerDomEvent(doc, "pointerdown", () => { this.lastClickAt = Date.now(); }, { capture: true });
	}

	private pointerOverSuggestions() {
		const pointer = this.pointer;
		if (!pointer) return false;
		// Ctrl+O 창이 마우스 아래에 막 열린 경우도 있으니, 지금 마우스 아래 요소를 다시 확인한다.
		pointer.target = pointer.doc.elementFromPoint(pointer.x, pointer.y) ?? pointer.target;
		return !!pointer.target?.closest(SUGGESTION_AREA);
	}

	private isTyping(event: KeyboardEvent) {
		const el = event.target instanceof HTMLElement ? event.target : null;
		return !!el && (el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT");
	}

	private onKeyDown(event: KeyboardEvent) {
		if (!this.enabled || !(event.code in KEY_TO_DIRECTION) || event.ctrlKey || event.metaKey || event.altKey) return;
		const overSuggestions = this.pointerOverSuggestions();
		// 글을 쓰는 중이면 W/A/S/D는 글자 입력이다. 단, Ctrl+O 같은 목록 위에 마우스가 있으면 방향 키로 쓴다.
		if (this.isTyping(event) && !overSuggestions) return;
		if (overSuggestions) event.preventDefault();
		if (!this.heldKeys.includes(event.code)) this.heldKeys.push(event.code);
		this.updateHint();
	}

	private onKeyUp(event: KeyboardEvent) {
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
		const item = direction && pointer?.target instanceof Element ? pointer.target.closest(SUGGESTION_ITEM) : null;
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
	}
}
