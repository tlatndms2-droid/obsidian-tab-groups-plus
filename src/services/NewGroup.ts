import { App, Menu, MenuItem, Plugin, WorkspaceLeaf } from "obsidian";
import { around } from "monkey-around";

export type Direction = "up" | "left" | "down" | "right";
export const KEY_TO_DIRECTION: Record<string, Direction> = { KeyW: "up", KeyA: "left", KeyS: "down", KeyD: "right" };
export const DIRECTION_NAME: Record<Direction, string> = { up: "위", left: "왼쪽", down: "아래", right: "오른쪽" };
const BADGE_TEXT: Record<Direction, string> = { up: "↑ 위에", left: "← 왼쪽에", down: "↓ 아래에", right: "→ 오른쪽에" };
const CURRENT_GROUP_TEXT = "지금 그룹에";

/**
 * 새 그룹 만들기.
 * - direction 없음: 지금 그룹에 빈 탭을 하나 연다.
 * - direction 있음: 그 방향에 새 그룹을 만들고 빈 탭을 연다.
 * 열린 문서는 복사하지 않는다.
 */
export async function openEmptyGroup(app: App, source: WorkspaceLeaf, direction: Direction | null): Promise<void> {
	const leaf = direction
		? app.workspace.createLeafBySplit(source, direction === "up" || direction === "down" ? "horizontal" : "vertical", direction === "up" || direction === "left")
		// getLeaf("tab")은 '항상 새 탭으로 열기'가 가로채므로, 지금 그룹에 직접 만든다.
		: app.workspace.createLeafInParent(source.parent,source.parent?.children.length ?? 0);
	await leaf.setViewState({ type: "empty", state: {}, active: true });
	app.workspace.setActiveLeaf(leaf, { focus: true });
}

/**
 * 메뉴에 '새 그룹 만들기'를 넣는다.
 * 메뉴가 열려 있는 동안 Alt+W/A/S/D를 누르면 옆 표시가 '↑ 위에'처럼 바뀌고, 그 상태로 클릭하면 그 방향에 만든다.
 */
export function addNewGroupItem(menu: Menu, doc: Document, onCreate: (direction: Direction | null) => void) {
	const held: string[] = [];
	let badge: HTMLElement | null = null;
	const direction = () => { const first = held[0]; return first ? KEY_TO_DIRECTION[first] ?? null : null; };
	const render = () => {
		const current = direction();
		badge?.setText(current ? BADGE_TEXT[current] : CURRENT_GROUP_TEXT);
		badge?.toggleClass("is-direction", !!current);
	};
	menu.addItem(item => {
		item.setTitle("새 그룹 만들기").setIcon("layout-panel-top").onClick(() => onCreate(direction()));
		badge = (item as MenuItem & { dom: HTMLElement }).dom.createSpan({ cls: "vt-new-group-badge" });
		render();
	});
	// 메뉴가 Alt+W/A/S/D를 먼저 가져가거나 같은 키의 단축키가 실행되지 않게, 창에서 가장 먼저 받는다.
	const win = doc.defaultView ?? window;
	const controller = new AbortController();
	win.addEventListener("keydown", event => {
		if (!(event.code in KEY_TO_DIRECTION) || !event.altKey || event.ctrlKey || event.shiftKey || event.metaKey) return;
		event.preventDefault();
		event.stopImmediatePropagation();
		if (!held.includes(event.code)) { held.push(event.code); render(); }
	}, { capture: true, signal: controller.signal });
	win.addEventListener("keyup", event => {
		// Alt를 먼저 떼면 방향도 끝난다.
		if (event.code === "AltLeft" || event.code === "AltRight") held.length = 0;
		else { const index = held.indexOf(event.code); if (index < 0) return; held.splice(index, 1); }
		render();
	}, { capture: true, signal: controller.signal });
	win.addEventListener("blur", () => { held.length = 0; render(); }, { signal: controller.signal });
	menu.onHide(() => controller.abort());
}

/** 접힌 막대. '항상 새 탭으로 열기'도 이 위에서는 자기 방향 안내를 띄우지 않는다. */
export const FOLD_BAR_SELECTOR = ".vt-fold-bar";
const BAR_HINT_TEXT: Record<Direction, string> = {
	up: "↑ 위에 새 그룹 만들기",
	left: "← 왼쪽에 새 그룹 만들기",
	down: "↓ 아래에 새 그룹 만들기",
	right: "→ 오른쪽에 새 그룹 만들기",
};
type KeyScope = { handleKey(event: KeyboardEvent, context: unknown): unknown };

/**
 * 접힌 막대 위에서 Alt+W/A/S/D를 누르고 있는지 기록하고, 마우스 옆에 안내를 띄운다.
 * 막대를 클릭할 때 direction()으로 방향을 읽어 그 방향에 새 그룹을 만든다.
 * 마우스가 막대 위에 있을 때만 키를 가져가므로, 다른 곳의 Alt+S 같은 단축키는 그대로다.
 */
export class BarDirectionKeys {
	private held: string[] = [];
	private pointer: { doc: Document; x: number; y: number } | null = null;
	private hintEl: HTMLElement | null = null;
	private windows = new Map<Window, AbortController>();
	private unpatch: () => void;

	constructor(plugin: Plugin) {
		// 옵시디언은 창의 키 처리보다 먼저 단축키를 실행하므로, 막대 위에서는 같은 키의 단축키를 건너뛴다.
		const overBar = () => this.pointerOverBar();
		this.unpatch = around(plugin.app.scope as unknown as KeyScope, {
			handleKey(old) {
				return function (this: KeyScope, event: KeyboardEvent, context: unknown) {
					if (isDirectionKey(event) && overBar()) return undefined;
					return old.call(this, event, context);
				};
			},
		});
	}

	/** 지금 누르고 있는 방향 (두 키면 먼저 누른 키). */
	direction(): Direction | null {
		const first = this.held[0];
		return first ? KEY_TO_DIRECTION[first] ?? null : null;
	}

	bind(doc: Document) {
		const win = doc.defaultView;
		if (!win || this.windows.has(win)) return;
		const controller = new AbortController(), signal = controller.signal;
		this.windows.set(win, controller);
		win.addEventListener("keydown", event => {
			if (!isDirectionKey(event) || !this.pointerOverBar()) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			if (!this.held.includes(event.code)) this.held.push(event.code);
			this.updateHint();
		}, { capture: true, signal });
		win.addEventListener("keyup", event => {
			// Alt를 먼저 떼면 방향도 끝난다.
			if (event.code === "AltLeft" || event.code === "AltRight") this.held = [];
			else { const index = this.held.indexOf(event.code); if (index < 0) return; this.held.splice(index, 1); }
			this.updateHint();
		}, { capture: true, signal });
		win.addEventListener("blur", () => { this.held = []; this.updateHint(); }, { signal });
		doc.addEventListener("pointermove", event => {
			this.pointer = { doc, x: event.clientX, y: event.clientY };
			if (this.held.length) this.updateHint();
		}, { capture: true, passive: true, signal });
	}

	private pointerOverBar() {
		const pointer = this.pointer;
		if (!pointer?.doc.defaultView) return false;
		return !!pointer.doc.elementFromPoint(pointer.x, pointer.y)?.closest(FOLD_BAR_SELECTOR);
	}

	/** 막대 위에서 키를 누르는 동안만 '← 왼쪽에 새 그룹 만들기' 같은 안내를 띄운다. */
	private updateHint() {
		const direction = this.direction(), pointer = this.pointer;
		if (!direction || !pointer || !this.pointerOverBar()) { this.hintEl?.remove(); this.hintEl = null; return; }
		if (!this.hintEl || this.hintEl.ownerDocument !== pointer.doc) {
			this.hintEl?.remove();
			this.hintEl = pointer.doc.body.createDiv({ cls: "vt-open-dir-hint" });
		}
		this.hintEl.setText(BAR_HINT_TEXT[direction]);
		this.hintEl.setCssStyles({ left: `${pointer.x + 16}px`, top: `${pointer.y + 18}px` });
	}

	dispose() {
		this.unpatch();
		for (const controller of this.windows.values()) controller.abort();
		this.windows.clear();
		this.hintEl?.remove();
		this.hintEl = null;
	}
}

function isDirectionKey(event: KeyboardEvent) {
	return event.code in KEY_TO_DIRECTION && event.altKey && !event.ctrlKey && !event.shiftKey && !event.metaKey;
}
