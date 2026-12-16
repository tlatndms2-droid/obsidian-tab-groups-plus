import { Plugin, WorkspaceLeaf, WorkspaceTabs } from "obsidian";
import { around } from "monkey-around";

type Tabs = { children: WorkspaceLeaf[]; tabsContainerEl: HTMLElement; updateTabDisplay(): void };
type WebFrame = { executeJavaScript(code: string): Promise<unknown> };
type Remote = { webContents: { fromId(id: number): { mainFrame: WebFrame & { framesInSubtree: WebFrame[] } } | undefined } };
type WebViewerView = { getViewType(): string; webview?: HTMLElement & { getWebContentsId(): number; executeJavaScript(code: string): Promise<unknown> } };

/** 웹 페이지 안에서 재생 중인 영상·소리를 일시정지만 한다. 다시 보여도 이어 재생하지 않는다(기획 결정). */
const PAUSE_SCRIPT = `for (const media of document.querySelectorAll("video, audio")) if (!media.paused) media.pause();`;

/**
 * 보이지 않으면 재생 멈추기 (데스크톱 전용, 설정 스위치 없음).
 * 같은 그룹에서 다른 탭을 골라 웹 뷰어 탭이 가려지면 그 웹 뷰어의 영상을 일시정지한다.
 * 그룹을 막대로 접을 때는 FoldingTabGroups가 pauseGroupMedia를 부른다.
 */
export function registerPauseHiddenMedia(plugin: Plugin) {
	plugin.register(around(WorkspaceTabs.prototype as unknown as Tabs, {
		// 옵시디언은 탭 화면을 보이거나 숨기는 일을 모두 updateTabDisplay에서 한다.
		// 탭 번호(currentTab)는 탭을 앞쪽에 끼워 넣을 때 맞지 않을 수 있어서, 화면 상태를 앞뒤로 비교한다.
		updateTabDisplay(old) {
			return function (this: Tabs) {
				const shown = this.children.filter(leaf => isShownIn(this, leaf));
				const result = old.call(this);
				// 다른 그룹으로 옮겨 간 탭은 children에 없으므로 멈추지 않는다. 쌓아 보기에서는 탭을 바꿔도 화면이 남아 멈추지 않는다.
				for (const leaf of shown) if (this.children.includes(leaf) && !isShownIn(this, leaf)) pauseLeafMedia(leaf);
				return result;
			};
		},
	}));
}

/** 접힌 그룹 안의 모든 웹 뷰어 탭을 일시정지한다. */
export function pauseGroupMedia(group: { children: unknown[] }) {
	for (const child of group.children) if (child instanceof WorkspaceLeaf) pauseLeafMedia(child);
}

/** 이 탭 줄 안에 붙어 있고 숨김(display: none)이 아닌 탭. 막 옮겨 온 탭은 아직 붙지 않아 빠진다. */
function isShownIn(tabs: Tabs, leaf: WorkspaceLeaf) {
	return leaf.containerEl.parentElement === tabs.tabsContainerEl && leaf.containerEl.style.display !== "none";
}

function pauseLeafMedia(leaf: WorkspaceLeaf) {
	// 탭 바꾸기·그룹 접기 도중에 불리므로, 여기서 난 예외가 옵시디언의 나머지 처리를 끊지 않게 모두 잡아 남긴다.
	try {
		const view = leaf.view as unknown as WebViewerView | undefined;
		const webview = view?.getViewType() === "webviewer" ? view.webview : undefined;
		// 아직 한 번도 열리지 않은 탭(불러오기 전)은 webview가 없거나 화면에 붙지 않아 재생 중일 수 없다.
		if (!webview?.isConnected) return;
		const frames = pageFrames(webview);
		if (frames) {
			// 다른 사이트의 iframe(예: 블로그에 넣은 유튜브)도 멈추려고 모든 프레임에서 실행한다.
			// 아직 불러오는 중인 빈 프레임은 "Script not run"으로 실패하는데, 그 안에는 재생 중인 영상이 없으므로 넘어간다.
			for (const frame of frames) frame.executeJavaScript(PAUSE_SCRIPT).catch(() => undefined);
			return;
		}
		webview.executeJavaScript(PAUSE_SCRIPT).catch(warnPauseFailed);
	} catch (error) {
		warnPauseFailed(error);
	}
}

function warnPauseFailed(error: unknown) {
	console.warn("[vertical-tabs-custom] 웹 뷰어 영상을 일시정지하지 못했습니다.", error);
}

/** 웹 페이지의 모든 프레임. 옵시디언이 Electron remote를 내주지 않거나 페이지가 준비 전이면 undefined(맨 위 프레임만 멈춘다). */
function pageFrames(webview: NonNullable<WebViewerView["webview"]>): WebFrame[] | undefined {
	try {
		const remote = (window as unknown as { require?: (id: string) => Remote }).require?.("@electron/remote");
		return remote?.webContents.fromId(webview.getWebContentsId())?.mainFrame.framesInSubtree;
	} catch {
		return undefined;
	}
}
