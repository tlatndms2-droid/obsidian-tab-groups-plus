import { App, Menu, MenuItem, WorkspaceLeaf } from "obsidian";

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
