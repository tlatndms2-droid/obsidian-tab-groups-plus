import { Plugin, WorkspaceLeaf } from "obsidian";
import { around } from "monkey-around";

type HeaderLeaf = { updateHeader(): void };
type WebViewerView = { getViewType(): string; faviconUrl?: string; faviconImgEl?: HTMLElement };

/**
 * 웹 뷰어 탭 머리의 사이트 로고를 지키기.
 * 옵시디언은 탭을 고정·연결하거나 다른 그룹으로 옮길 때 updateHeader로 탭 머리 아이콘을 기본 지구본으로 다시 그린다.
 * 웹 뷰어는 로고 주소가 같으면 로고를 다시 넣지 않아서, 같은 사이트에 있는 동안은 새로고침해도 로고가 돌아오지 않는다.
 * 그래서 다시 그린 직후, 웹 뷰어가 이미 만들어 둔 로고 요소를 그대로 다시 붙인다.
 */
export function registerWebViewFavicon(plugin: Plugin) {
	plugin.register(around(WorkspaceLeaf.prototype as unknown as HeaderLeaf, {
		updateHeader(old) {
			return function (this: HeaderLeaf) {
				const result = old.call(this);
				restoreFavicon(this as unknown as WorkspaceLeaf);
				return result;
			};
		},
	}));
}

function restoreFavicon(leaf: WorkspaceLeaf) {
	const view = leaf.view as unknown as WebViewerView | undefined;
	if (view?.getViewType() !== "webviewer" || !view.faviconUrl) return;
	const logo = view.faviconImgEl;
	const iconEl = (leaf as unknown as { tabHeaderInnerIconEl?: HTMLElement }).tabHeaderInnerIconEl;
	// 로고 그림이 아직 없으면(불러오기 전·실패) 지구본을 그대로 둔다.
	if (!logo?.firstElementChild || !iconEl || logo.parentElement === iconEl) return;
	iconEl.empty();
	iconEl.appendChild(logo);
}
