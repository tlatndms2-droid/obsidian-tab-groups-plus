import { Notice, Platform, Plugin, WorkspaceLeaf, WorkspaceWindow, arrayBufferToBase64, debounce, requestUrl } from "obsidian";
import { SiteData, faviconCandidates, initialColor, initialOf, isUsable, normalizeUrl, sameUrl } from "./SiteLayout";

/*
 * 지정 사이트 명령어화 (기능 5, 디자인 11쪽).
 * - 설정에 등록한 사이트마다 명령 '사이트 열기: 이름'을 만든다. 기본 단축키는 없다(사용자 결정).
 * - '리본' 켠 사이트는 왼쪽 리본에 그 사이트 로고로 놓는다. 순서는 설정 목록 순서. 로고를 못 받으면 이름 첫 글자.
 * - 열기: 등록한 주소와 똑같은 주소의 웹 뷰어 탭이 이미 있으면 그 탭으로 이동, 없으면 지금 그룹에 새 탭으로 웹 뷰어를 연다.
 *   web tab이 켜져 있고 web tab 그룹이 있으면 web tab 규칙(기능 3)이 그 탭을 web tab 그룹으로 옮긴다.
 * - 리본·명령은 Alt+W/A/S/D 방향 키를 쓰지 않는다.
 * 데스크톱 전용 (웹 뷰어가 데스크톱에만 있다).
 */

const WEBVIEWER = "webviewer";
const RIBBON_PREFIX = "vertical-tabs-custom:site:";
const COMMAND_PREFIX = "open-site-";
const LOGO_CLASS = "vt-site-logo";
/** 너무 큰 그림은 data.json에 넣지 않는다. */
const MAX_FAVICON_BYTES = 100_000;

type RibbonItem = { id: string; buttonEl?: HTMLElement };
type Ribbon = { items: RibbonItem[]; addRibbonItemButton(id: string, icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement };
type WebViewerPlugin = { enabled?: boolean };

export type SiteSettings = { sites: SiteData[] };

export class SiteCommands {
	private commandIds = new Set<string>();
	/** 로고를 받는 중인 사이트 id → 받기 시작할 때의 주소. 받는 사이 주소가 바뀌면 결과를 버린다. */
	private fetching = new Map<string, string>();
	private disposed = false;
	/** 설정에서 글자를 칠 때마다 명령·리본을 다시 만들지 않도록 잠깐 모아서 한다. */
	private refreshSoon = debounce(() => this.refresh(), 400, true);

	constructor(private plugin: Plugin, private settings: SiteSettings, private save: () => Promise<void>, private runPlain: <T>(fn: () => T) => T) {
		if (!Platform.isDesktop) return;
		this.renderCommands();
		// 리본은 옵시디언이 저장된 순서를 불러온 뒤에 놓아야 목록 순서대로 붙는다.
		plugin.app.workspace.onLayoutReady(() => {
			if (this.disposed) return;
			this.renderRibbon();
			this.fetchMissingFavicons();
		});
	}

	get sites() { return this.settings.sites; }

	/** 설정이 바뀐 뒤 부른다. 저장하고 명령·리본을 다시 만들고, 빠진 로고를 받는다. */
	changed(immediate = false) {
		void this.save();
		if (immediate) { this.refreshSoon.cancel(); this.refresh(); }
		else this.refreshSoon();
	}

	/** 주소를 바꾸면 예전 로고는 맞지 않으므로 지우고 다시 받는다. */
	setUrl(site: SiteData, url: string) {
		if (site.url === url) return;
		site.url = url;
		site.favicon = "";
		this.fetching.delete(site.id);
		this.changed();
	}

	private refresh() {
		if (this.disposed) return;
		this.renderCommands();
		this.renderRibbon();
		this.fetchMissingFavicons();
	}

	private renderCommands() {
		for (const id of this.commandIds) this.plugin.removeCommand(id);
		this.commandIds.clear();
		for (const site of this.sites) {
			if (!isUsable(site)) continue;
			// id는 사이트마다 고정이라, 이름을 바꿔도 걸어 둔 단축키가 이어진다.
			const id = COMMAND_PREFIX + site.id;
			this.plugin.addCommand({ id, name: `사이트 열기: ${site.name.trim()}`, callback: () => { void this.open(site.id); } });
			this.commandIds.add(id);
		}
	}

	private get ribbon() { return (this.plugin.app.workspace as unknown as { leftRibbon?: Ribbon }).leftRibbon; }

	private removeRibbonItems() {
		const ribbon = this.ribbon;
		if (!ribbon) return;
		// 예전에 놓은 것과 옵시디언이 저장해 둔 자리표까지 모두 지운다. 다시 붙일 때 목록 순서대로 맨 뒤에 붙게 하려는 것.
		for (const item of ribbon.items.filter(item => item.id.startsWith(RIBBON_PREFIX))) {
			item.buttonEl?.detach();
			ribbon.items.remove(item);
		}
	}

	private renderRibbon() {
		const ribbon = this.ribbon;
		if (!ribbon || this.disposed) return;
		this.removeRibbonItems();
		for (const site of this.sites) {
			if (!site.ribbon || !isUsable(site)) continue;
			const button = ribbon.addRibbonItemButton(RIBBON_PREFIX + site.id, "globe", site.name.trim(), () => { void this.open(site.id); });
			renderLogo(button, site);
		}
	}

	/** 사이트를 연다. 같은 주소의 웹 뷰어 탭이 있으면 그 탭으로 간다. */
	async open(siteId: string) {
		const site = this.sites.find(item => item.id === siteId);
		const url = site ? normalizeUrl(site.url) : null;
		if (!site || !url) return;
		const workspace = this.plugin.app.workspace;
		const webviewer = (this.plugin.app as unknown as { internalPlugins?: { plugins?: Record<string, WebViewerPlugin> } }).internalPlugins?.plugins?.[WEBVIEWER];
		if (!webviewer?.enabled) {
			new Notice("웹 뷰어 코어 플러그인을 켜야 사이트를 열 수 있어요. 설정 › 코어 플러그인 › 웹 뷰어");
			return;
		}
		const opened = this.findOpenLeaf(url);
		if (opened) {
			await workspace.revealLeaf(opened);
			workspace.setActiveLeaf(opened, { focus: true });
			return;
		}
		// 방향 키를 쓰지 않으므로 '항상 새 탭으로 열기'의 방향 처리를 거치지 않고 지금 그룹에 새 탭을 만든다.
		const leaf = this.runPlain(() => workspace.getLeaf("tab"));
		await leaf.setViewState({ type: WEBVIEWER, state: { url, navigate: true }, active: true });
	}

	/** 본문(가운데 + 팝아웃 창)의 웹 뷰어 탭 중 주소가 똑같은 탭. 여러 개면 가장 최근에 본 탭. */
	private findOpenLeaf(url: string): WorkspaceLeaf | null {
		const workspace = this.plugin.app.workspace;
		const matches: WorkspaceLeaf[] = [];
		workspace.iterateAllLeaves(leaf => {
			const root = leaf.getRoot();
			if (root !== workspace.rootSplit && !(root instanceof WorkspaceWindow)) return;
			// 아직 불러오지 않은 탭도 저장된 상태에서 주소를 읽는다.
			const state = leaf.getViewState();
			if (state.type === WEBVIEWER && sameUrl(url, (state.state as { url?: string } | undefined)?.url)) matches.push(leaf);
		});
		const activeTime = (leaf: WorkspaceLeaf) => (leaf as WorkspaceLeaf & { activeTime?: number }).activeTime ?? 0;
		return matches.sort((a, b) => activeTime(b) - activeTime(a))[0] ?? null;
	}

	private fetchMissingFavicons() {
		for (const site of this.sites) {
			if (site.favicon || !isUsable(site) || this.fetching.has(site.id)) continue;
			const url = normalizeUrl(site.url)!;
			this.fetching.set(site.id, url);
			void fetchFavicon(url).then(favicon => {
				// 받는 사이 주소가 바뀌었거나 사이트가 지워졌으면 버린다.
				if (this.fetching.get(site.id) !== url) return;
				this.fetching.delete(site.id);
				if (this.disposed || !favicon || !this.sites.includes(site) || normalizeUrl(site.url) !== url) return;
				site.favicon = favicon;
				void this.save();
				this.renderRibbon();
				this.onFavicon?.(site);
			});
		}
	}

	/** 로고를 새로 받으면 설정 화면이 그 줄의 로고를 바꿀 수 있게 알린다. */
	onFavicon?: (site: SiteData) => void;

	dispose() {
		this.disposed = true;
		this.refreshSoon.cancel();
		this.fetching.clear();
		for (const id of this.commandIds) this.plugin.removeCommand(id);
		this.commandIds.clear();
		this.removeRibbonItems();
	}
}

/** 리본 단추·설정 줄에 사이트 로고를 그린다. 로고가 없거나 그림이 깨지면 이름 첫 글자 동그라미. */
export function renderLogo(el: HTMLElement, site: SiteData) {
	el.empty();
	const doc = el.ownerDocument;
	const showInitial = () => {
		el.empty();
		const badge = el.appendChild(doc.win.createSpan({ cls: [LOGO_CLASS, "vt-site-initial"], text: initialOf(site.name) }));
		badge.style.setProperty("--vt-site-color", initialColor(site.name));
	};
	if (!site.favicon) { showInitial(); return; }
	const img = el.appendChild(doc.win.createEl("img", { cls: LOGO_CLASS, attr: { alt: "" } }));
	img.addEventListener("error", showInitial, { once: true });
	img.src = site.favicon;
}

/** 사이트 첫 페이지에서 로고 주소를 찾아 그림을 받아 data: 주소로 돌려준다. 못 받으면 빈 값. */
async function fetchFavicon(pageUrl: string): Promise<string> {
	let html = "";
	try {
		const page = await requestUrl({ url: pageUrl, throw: false });
		if (page.status >= 200 && page.status < 400) html = page.text;
	} catch (error) {
		console.warn("[vertical-tabs-custom] 사이트 첫 페이지를 받지 못했어요:", pageUrl, error);
	}
	for (const candidate of faviconCandidates(html, pageUrl)) {
		if (candidate.startsWith("data:")) {
			if (candidate.startsWith("data:image/") && candidate.length <= MAX_FAVICON_BYTES * 2) return candidate;
			continue;
		}
		try {
			const res = await requestUrl({ url: candidate, throw: false });
			if (res.status < 200 || res.status >= 300) continue;
			const bytes = res.arrayBuffer.byteLength;
			if (!bytes || bytes > MAX_FAVICON_BYTES) continue;
			const type = imageType(res.headers, candidate);
			if (type) return `data:${type};base64,${arrayBufferToBase64(res.arrayBuffer)}`;
		} catch (error) {
			console.warn("[vertical-tabs-custom] 사이트 로고를 받지 못했어요:", candidate, error);
		}
	}
	return "";
}

/** 받은 파일이 그림인지. 서버가 종류를 안 알려 주면 파일 이름 끝으로 짐작한다. 없는 페이지(html)는 그림이 아니다. */
function imageType(headers: Record<string, string>, url: string): string | null {
	const header = Object.entries(headers).find(([key]) => key.toLowerCase() === "content-type")?.[1]?.split(";")[0]?.trim().toLowerCase() ?? "";
	if (header.startsWith("image/")) return header;
	if (header && header !== "application/octet-stream" && header !== "binary/octet-stream") return null;
	const path = url.split(/[?#]/)[0]!.toLowerCase();
	if (path.endsWith(".ico")) return "image/x-icon";
	if (path.endsWith(".png")) return "image/png";
	if (path.endsWith(".svg")) return "image/svg+xml";
	if (path.endsWith(".gif")) return "image/gif";
	if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
	if (path.endsWith(".webp")) return "image/webp";
	return null;
}
