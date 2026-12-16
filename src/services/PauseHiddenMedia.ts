import { Plugin, WorkspaceLeaf, WorkspaceTabs } from "obsidian";
import { around } from "monkey-around";

type SelectTabs = { children: WorkspaceLeaf[]; currentTab: number; isStacked?: boolean; selectTabIndex(index: number): void };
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
	plugin.register(around(WorkspaceTabs.prototype as unknown as SelectTabs, {
		selectTabIndex(old) {
			return function (this: SelectTabs, index: number) {
				// 쌓아 보기(stacked)에서는 다른 탭을 골라도 앞의 탭이 화면에 남으므로 멈추지 않는다.
				const shown = this.isStacked ? undefined : this.children[this.currentTab];
				const result = old.call(this, index);
				if (shown && shown !== this.children[this.currentTab] && this.children.includes(shown)) pauseLeafMedia(shown);
				return result;
			};
		},
	}));
}

/** 접힌 그룹 안의 모든 웹 뷰어 탭을 일시정지한다. */
export function pauseGroupMedia(group: { children: unknown[] }) {
	for (const child of group.children) if (child instanceof WorkspaceLeaf) pauseLeafMedia(child);
}

function pauseLeafMedia(leaf: WorkspaceLeaf) {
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
	webview.executeJavaScript(PAUSE_SCRIPT).catch(error => console.warn("[vertical-tabs-custom] 웹 뷰어 영상을 일시정지하지 못했습니다.", error));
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
