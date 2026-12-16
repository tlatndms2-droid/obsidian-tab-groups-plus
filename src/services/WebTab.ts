import { App, Menu, MenuItem, Modal, Platform, Plugin, ViewState, Workspace, WorkspaceLeaf, WorkspaceParent, WorkspaceSplit, WorkspaceTabs, WorkspaceWindow, addIcon, debounce, setIcon } from "obsidian";
import { around } from "monkey-around";
import { groupNames } from "./GroupNames";
import { groupTabDisplay } from "./GroupTabDisplay";
import { tabToReshow } from "./FreshLeafLayout";

/*
 * web tab: 사용자가 지정한 그룹(여러 개 가능)에 웹 뷰어 웹페이지를 모아 연다.
 * - 웹 뷰어를 여는 공통 통로(WorkspaceLeaf.setViewState)를 바꿔서, 링크·명령·검색 등 모든 화면에 똑같이 적용한다.
 * - web tab 그룹이 하나면 거기에, 여러 개면 팝업에서 고른 그룹에 연다. 이미 web tab 그룹 안에서 열면 그 그룹에 그대로 연다.
 * - web tab 그룹이 없거나 설정이 꺼져 있으면 옵시디언 기본 동작 그대로다.
 * - web tab 그룹에 새 탭('+', Ctrl+T 등)을 만들면 웹 뷰어 기본 페이지를 연다.
 * - web tab 그룹에서 md 같은 파일을 열면 가장 최근에 쓴 문서 그룹에 새 탭으로 연다. 문서 그룹이 없으면 오른쪽에 새 그룹을 만든다.
 * 데스크톱 전용.
 */

export const WEB_TAB_ICON = "vt-web-tab";
// 디자인 7쪽: 브라우저 탭 윤곽 안에 지구본. 원본은 24 크기라 옵시디언 아이콘 크기(100)로 키운다.
// 선 굵기는 지정하지 않아 옵시디언 아이콘 굵기 설정을 그대로 따른다.
const ICON_SVG = `<g transform="scale(4.1667)" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20.5c1.6 0 2.2-1 2.2-2.6V7a3 3 0 0 1 3-3h9.6a3 3 0 0 1 3 3v10.9c0 1.6.6 2.6 2.2 2.6"/><circle cx="12" cy="13" r="4.3"/><path d="M7.7 13h8.6M12 8.7a6.5 6.5 0 0 1 0 8.6a6.5 6.5 0 0 1 0-8.6"/></g>`;
const WEBVIEWER = "webviewer";
const BADGE_CLASS = "vt-web-tab-badge";
const BAR_CLASS = "vt-web-tab-bar";
const BAR_LABEL_CLASS = "vt-fold-web-tab";
const COLOR_VAR = "--vt-web-tab-color";

/** webTabColor: 막대·표시 색. 빈 문자열이면 테마 강조색을 쓴다. */
export type WebTabSettings = { webTabEnabled: boolean; webTabGroups: string[]; webTabColor: string };
type Group = WorkspaceParent & { id: string; tabHeaderContainerEl?: HTMLElement; selectTab?(leaf: WorkspaceLeaf): void };
type TabsPrototype = { insertChild(index: number, child: unknown): void };
type WebViewerPlugin = { enabled?: boolean; instance?: { localOptions?: { homepage?: string } } };

export class WebTab {
	/**
	 * getLeaf가 방금 새로 만든 탭 → 그 탭이 생기기 전에 같은 그룹에서 보이던 탭. 웹페이지를 web tab 그룹으로 옮기면 새 탭은 닫고,
	 * 그룹에는 원래 보이던 탭을 다시 보여 준다. 한 번 쓰면 표시를 지운다.
	 */
	private freshLeaves = new WeakMap<WorkspaceLeaf, WorkspaceLeaf | undefined>();
	private badges = new Set<HTMLElement>();
	/** 한 번이라도 본 탭. 처음 보는 탭이 web tab 그룹에 들어오면 새 탭으로 보고 기본 페이지를 연다 (옮겨 온 탭은 제외). */
	private seenLeaves = new WeakSet<WorkspaceLeaf>();
	/** 기본 페이지를 열기로 한 새 탭. 그 전에 다른 화면이 열리면(파일 열기 등) 표시를 지운다. */
	private pendingHome = new WeakSet<WorkspaceLeaf>();
	/** 0보다 크면 화면을 열 때 그룹을 옮기지 않는다. 닫은 탭 묶음을 원래 모습 그대로 다시 열 때 쓴다. */
	private plainDepth = 0;
	/** 가장 최근에 쓴 문서 그룹(web tab이 아닌 본문 그룹). web tab 그룹에서 연 파일을 여기로 보낸다. */
	private lastDocumentGroup: Group | null = null;
	/**
	 * 닫힌 그룹의 id를 web tab 목록에서 지운다. 배치를 불러오는 동안에는 그룹이 잠깐 없어 보일 수 있으므로,
	 * 배치를 다 불러온 뒤(layoutReady)에만, 그리고 배치 변경이 1초 동안 멈췄을 때만 정리한다.
	 */
	private pruneClosedGroups = debounce(() => this.pruneNow(), 1000, true);
	private disposed = false;
	/** 접힌 막대를 다시 그리게 한다. 막대는 FoldingTabGroups가 만들어서, 지정·색이 바뀌면 이걸로 알린다. */
	refreshBars?: () => void;

	constructor(private plugin: Plugin, private settings: WebTabSettings, private save: () => Promise<void>) {
		if (!Platform.isDesktop) return;
		addIcon(WEB_TAB_ICON, ICON_SVG);
		this.patch();
		const workspace = plugin.app.workspace;
		plugin.registerEvent(workspace.on("layout-change", () => { this.renderBadges(); this.pruneClosedGroups(); }));
		plugin.register(groupNames.onChange(() => this.renderBadges()));
		plugin.registerEvent(workspace.on("active-leaf-change", leaf => this.rememberDocumentGroup(leaf)));
		workspace.onLayoutReady(() => {
			// 저장된 배치에서 불러온 탭은 새 탭이 아니다.
			workspace.iterateAllLeaves(leaf => { this.seenLeaves.add(leaf); });
			this.rememberDocumentGroup(workspace.getMostRecentLeaf());
			this.renderBadges();
			// 예전 버전에서 쌓인 닫힌 그룹 id도 정리한다.
			this.pruneClosedGroups();
		});
	}

	get enabled() { return Platform.isDesktop && this.settings.webTabEnabled && !this.disposed; }

	setEnabled(enabled: boolean) {
		this.settings.webTabEnabled = enabled;
		this.renderBadges();
		return this.save();
	}

	setColor(color: string) {
		this.settings.webTabColor = color;
		this.renderBadges();
		return this.save();
	}

	/** 색을 요소에 직접 건다. 팝아웃 창에도 그대로 적용되게 문서 전체가 아니라 요소마다 건다. */
	private applyColor(el: HTMLElement) {
		const color = this.settings.webTabColor;
		if (color) el.style.setProperty(COLOR_VAR, color);
		else el.style.removeProperty(COLOR_VAR);
	}

	/** 접힌 막대에 web tab 표시(아이콘 + 'web tab ·')와 색을 붙이거나 뗀다. 막대 안 그룹 중 하나라도 web tab이면 붙인다. */
	decorateBar(bar: HTMLElement, groups: WorkspaceParent[]) {
		const web = this.enabled && (groups as Group[]).some(group => this.isWebTab(group));
		bar.toggleClass(BAR_CLASS, web);
		let label = bar.querySelector<HTMLElement>(`:scope > .${BAR_LABEL_CLASS}`);
		if (!web) {
			label?.remove();
			bar.style.removeProperty(COLOR_VAR);
			return;
		}
		if (!label) {
			label = bar.ownerDocument.win.createSpan({ cls: BAR_LABEL_CLASS });
			setIcon(label.createSpan({ cls: "vt-fold-web-tab-icon" }), WEB_TAB_ICON);
			label.createSpan({ cls: "vt-fold-web-tab-text", text: "web tab ·" });
			bar.insertBefore(label, bar.querySelector(":scope > .vt-fold-title"));
		}
		this.applyColor(bar);
	}

	isWebTab(group: Group) { return this.settings.webTabGroups.includes(group.id); }

	/** 그룹 메뉴(접힌 막대 우클릭, 탭 줄 ∨)에 'web tab으로 지정' / 'web tab 해제'를 넣는다. 설정이 꺼져 있으면 넣지 않는다. */
	addMenuItem(menu: Menu, groups: WorkspaceParent[], name: (group: WorkspaceParent) => string, section?: string) {
		const main = (groups as Group[]).filter(group => this.isMainGroup(group));
		if (!this.enabled || !main.length) return;
		menu.addItem(item => {
			if (section) item.setSection(section);
			item.setIcon(WEB_TAB_ICON);
			if (main.length === 1) {
				const group = main[0]!;
				item.setTitle(this.isWebTab(group) ? "web tab 해제" : "web tab으로 지정").onClick(() => this.toggle(group));
				return;
			}
			item.setTitle("web tab 지정·해제");
			const sub = (item as MenuItem & { setSubmenu(): Menu }).setSubmenu();
			for (const group of main) sub.addItem(child => child.setTitle(name(group)).setChecked(this.isWebTab(group)).onClick(() => this.toggle(group)));
		});
	}

	/** 본문(가운데 + 팝아웃 창)에 남아 있지 않은 그룹 id를 목록에서 지운다. 팝아웃 창을 닫으면 그 안 그룹도 닫힌 것으로 본다. */
	private pruneNow() {
		if (this.disposed || !this.plugin.app.workspace.layoutReady) return;
		const ids = this.settings.webTabGroups;
		const open = new Set(this.mainGroups().map(group => group.id));
		const kept = ids.filter(id => open.has(id));
		if (kept.length === ids.length) return;
		this.settings.webTabGroups = kept;
		void this.save();
	}

	private toggle(group: Group) {
		const ids = this.settings.webTabGroups;
		this.settings.webTabGroups = ids.includes(group.id) ? ids.filter(id => id !== group.id) : [...ids, group.id];
		this.renderBadges();
		void this.save();
	}

	/** 본문 영역(가운데 + 팝아웃 창)의 탭인지. 양쪽 사이드바와 호버 미리보기는 건드리지 않는다. */
	private isMainLeaf(leaf: WorkspaceLeaf | null | undefined): leaf is WorkspaceLeaf {
		if (!leaf) return false;
		const root = leaf.getRoot();
		return root === this.plugin.app.workspace.rootSplit || root instanceof WorkspaceWindow;
	}

	private isMainGroup(group: Group) {
		const leaf = group.children?.[0];
		return this.isMainLeaf(leaf);
	}

	private mainGroups(): Group[] {
		const groups = new Set<Group>();
		this.plugin.app.workspace.iterateAllLeaves(leaf => {
			if (this.isMainLeaf(leaf) && leaf.parent) groups.add(leaf.parent);
		});
		return [...groups];
	}

	private webTabGroups() { return this.mainGroups().filter(group => this.isWebTab(group)); }

	private rememberDocumentGroup(leaf: WorkspaceLeaf | null) {
		if (this.isMainLeaf(leaf) && leaf.parent && !this.isWebTab(leaf.parent)) this.lastDocumentGroup = leaf.parent;
	}

	private static isDeferred(leaf: WorkspaceLeaf) { return (leaf as WorkspaceLeaf & { isDeferred?: boolean }).isDeferred === true; }

	/** 이 탭에 웹페이지를 열려는 것을 web tab 그룹으로 옮겨야 하는지. */
	/** open 안에서 시작한 화면 열기는 web tab 그룹이나 문서 그룹으로 옮기지 않고 그 탭에 그대로 연다. */
	runPlain(open: () => void) {
		this.plainDepth++;
		try { open(); }
		finally { this.plainDepth--; }
	}

	private shouldRedirect(leaf: WorkspaceLeaf, viewState: ViewState | undefined) {
		if (!this.enabled || viewState?.type !== WEBVIEWER || !this.plugin.app.workspace.layoutReady) return false;
		// 이미 웹페이지를 보여 주는 탭(페이지 안에서 이동)과 아직 불러오지 않은 탭은 그대로 둔다.
		if (!this.isMainLeaf(leaf) || WebTab.isDeferred(leaf) || leaf.view?.getViewType() === WEBVIEWER) return false;
		if (this.isWebTab(leaf.parent)) return false;
		return this.webTabGroups().length > 0;
	}

	/** web tab 그룹의 탭에 파일(md 등)을 열려는 것을 문서 그룹으로 옮겨야 하는지. */
	private shouldMoveToDocument(leaf: WorkspaceLeaf, viewState: ViewState | undefined) {
		if (!this.enabled || !viewState || !this.plugin.app.workspace.layoutReady) return false;
		if (viewState.type === WEBVIEWER || viewState.type === "empty" || typeof (viewState.state as { file?: unknown } | undefined)?.file !== "string") return false;
		if (!this.isMainLeaf(leaf) || WebTab.isDeferred(leaf)) return false;
		return !!leaf.parent && this.isWebTab(leaf.parent);
	}

	private patch() {
		// eslint-disable-next-line @typescript-eslint/no-this-alias -- 원래 함수 안의 this(탭·작업 공간)와 이 기능을 함께 써야 한다.
		const self = this;
		this.plugin.register(around(Workspace.prototype, {
			getLeaf(original) {
				const old = original as (this: Workspace, ...args: unknown[]) => WorkspaceLeaf;
				return function (this: Workspace, ...args: unknown[]) {
					if (!self.enabled || !self.settings.webTabGroups.length) return old.apply(this, args);
					const before = new Set<WorkspaceLeaf>();
					const shown = new Map<Group, WorkspaceLeaf | undefined>();
					this.iterateAllLeaves(leaf => {
						before.add(leaf);
						const group = leaf.parent as Group | null;
						if (group && !shown.has(group)) shown.set(group, WebTab.selectedLeaf(group));
					});
					const leaf = old.apply(this, args);
					if (leaf && !before.has(leaf)) self.freshLeaves.set(leaf, shown.get(leaf.parent));
					return leaf;
				};
			},
		}));
		this.plugin.register(around(WorkspaceLeaf.prototype, {
			setViewState(old) {
				return function (this: WorkspaceLeaf, viewState: ViewState, eState?: unknown) {
					if (viewState?.type !== "empty") self.pendingHome.delete(this);
					if (self.plainDepth > 0) return old.call(this, viewState, eState);
					if (self.shouldRedirect(this, viewState)) return self.redirect(this, viewState, eState);
					if (self.shouldMoveToDocument(this, viewState)) return self.moveToDocument(this, viewState, eState);
					return old.call(this, viewState, eState);
				};
			},
		}));
		// '+' 버튼과 Ctrl+T는 getLeaf를 거치지 않고 빈 탭을 바로 그룹에 끼워 넣으므로, 끼워 넣는 곳에서 새 탭을 알아챈다.
		this.plugin.register(around(WorkspaceTabs.prototype as unknown as TabsPrototype, {
			insertChild(old) {
				return function (this: TabsPrototype, index: number, child: unknown) {
					const result = old.call(this, index, child);
					if (child instanceof WorkspaceLeaf) self.onLeafInserted(this as unknown as Group, child);
					return result;
				};
			},
		}));
	}

	/** 웹페이지를 web tab 그룹에 연다. 이 웹페이지를 열려고 만든 탭은 닫는다. */
	private async redirect(source: WorkspaceLeaf, viewState: ViewState, eState?: unknown) {
		const { fresh, previous } = this.takeFresh(source);
		const groups = this.webTabGroups();
		const target = groups.length === 1 ? groups[0]! : await this.choose(groups);
		// 같은 그룹에 다른 탭이 있는 빈 탭도 닫는다 (빈 그룹 하나만 남은 경우는 둔다).
		const disposable = fresh || (source.view?.getViewType() === "empty" && (source.parent?.children.length ?? 0) > 1);
		if (!target || !target.children.length) {
			// 팝업에서 취소하면 열지 않는다. 열려고 새로 만든 탭만 치운다.
			if (fresh) this.discard(source, previous);
			return;
		}
		const current = WebTab.selectedLeaf(target);
		const dest = current?.view?.getViewType() === "empty" ? current : this.plugin.app.workspace.createLeafInParent(target as unknown as WorkspaceSplit, target.children.length);
		if (disposable && source !== dest) this.discard(source, previous);
		await dest.setViewState(viewState, eState);
	}

	/** 새로 만든 탭인지와 그 탭이 생기기 전에 그 그룹에서 보이던 탭을 꺼내고 표시를 지운다. */
	private takeFresh(source: WorkspaceLeaf) {
		const fresh = this.freshLeaves.has(source);
		const previous = this.freshLeaves.get(source);
		this.freshLeaves.delete(source);
		return { fresh, previous };
	}

	/** 열려고 만든 탭을 닫는다. 그 탭이 보이고 있었으면 옆 탭이 아니라 그 전에 보이던 탭을 다시 보여 준다. */
	private discard(source: WorkspaceLeaf, previous: WorkspaceLeaf | undefined) {
		const group = source.parent as Group | null;
		const reshow = group ? tabToReshow(group.children, group.currentTab ?? 0, source, previous) : undefined;
		source.detach();
		if (reshow && group?.children.includes(reshow)) group.selectTab?.(reshow);
	}

	private onLeafInserted(group: Group, leaf: WorkspaceLeaf) {
		const isNew = !this.seenLeaves.has(leaf);
		this.seenLeaves.add(leaf);
		if (!isNew || !this.enabled || !this.plugin.app.workspace.layoutReady || !this.isWebTab(group)) return;
		this.pendingHome.add(leaf);
		// 파일을 열려고 만든 탭은 끼워 넣은 바로 뒤에 그 화면이 열린다. 그게 없을 때만 기본 페이지를 연다.
		window.setTimeout(() => { void this.openHomepage(leaf); }, 0);
	}

	/** 새 탭에 웹 뷰어 기본 페이지를 연다. 기본 페이지가 없으면 빈 페이지(about:blank). */
	private async openHomepage(leaf: WorkspaceLeaf) {
		if (!this.pendingHome.delete(leaf) || this.freshLeaves.has(leaf) || !this.enabled) return;
		if (!leaf.parent || !this.isWebTab(leaf.parent) || leaf.view?.getViewType() !== "empty" || WebTab.isDeferred(leaf)) return;
		const webviewer = (this.plugin.app as unknown as { internalPlugins?: { plugins?: Record<string, WebViewerPlugin> } }).internalPlugins?.plugins?.[WEBVIEWER];
		// 코어 웹 뷰어가 꺼져 있으면 새 탭 화면 그대로 둔다.
		if (!webviewer?.enabled) return;
		const url = webviewer.instance?.localOptions?.homepage || "about:blank";
		await leaf.setViewState({ type: WEBVIEWER, state: { url, navigate: true } });
	}

	/** 지금 남아 있는 문서 그룹 중 가장 최근에 쓴 것. 없으면 null. */
	private documentGroup(): Group | null {
		const groups = this.mainGroups().filter(group => !this.isWebTab(group));
		if (this.lastDocumentGroup && groups.includes(this.lastDocumentGroup)) return this.lastDocumentGroup;
		const activeTime = (group: Group) => Math.max(0, ...group.children.map(leaf => (leaf as WorkspaceLeaf & { activeTime?: number }).activeTime ?? 0));
		return groups.sort((a, b) => activeTime(b) - activeTime(a))[0] ?? null;
	}

	/** web tab 그룹에서 연 파일을 가장 최근 문서 그룹에 새 탭으로 연다. 문서 그룹이 없으면 오른쪽에 새 그룹을 만든다. */
	private async moveToDocument(source: WorkspaceLeaf, viewState: ViewState, eState?: unknown) {
		const workspace = this.plugin.app.workspace;
		const { fresh, previous } = this.takeFresh(source);
		const disposable = fresh || (source.view?.getViewType() === "empty" && (source.parent?.children.length ?? 0) > 1);
		const target = this.documentGroup();
		const dest = target
			? workspace.createLeafInParent(target as unknown as WorkspaceSplit, target.children.length)
			: workspace.createLeafBySplit(source, "vertical", false);
		// 보고 있던 웹페이지는 그대로 둔다. 파일을 열려고 새로 만든 탭만 닫는다.
		if (disposable) this.discard(source, previous);
		await dest.setViewState(viewState, eState);
		if (viewState.active !== false) workspace.setActiveLeaf(dest, { focus: true });
	}

	/** web tab이 여러 개일 때 어느 그룹에 열지 고른다. 취소하면 null. */
	private choose(groups: Group[]): Promise<Group | null> {
		return new Promise(resolve => new ChooseWebTab(this.plugin.app, activeDocument, groups, group => this.groupName(group) || groupTabDisplay(WebTab.selectedLeaf(group)).title, resolve).open());
	}

	private groupName(group: Group) { return groupNames.get(group.id) ?? ""; }

	private static selectedLeaf(group: Group) {
		return group.children[(group).currentTab ?? 0];
	}

	/** web tab 그룹의 탭 줄 오른쪽에 아이콘과 'web tab · 그룹 이름'을 붙인다. */
	renderBadges() {
		if (this.disposed) return;
		const wanted = new Map<HTMLElement, Group>();
		if (this.enabled) {
			for (const group of this.webTabGroups()) {
				const header = group.tabHeaderContainerEl;
				if (header) wanted.set(header, group);
			}
		}
		for (const badge of this.badges) {
			if (!badge.isConnected || !wanted.has(badge.parentElement!)) { badge.remove(); this.badges.delete(badge); }
		}
		for (const [header, group] of wanted) {
			let badge = header.querySelector<HTMLElement>(`:scope > .${BADGE_CLASS}`);
			if (!badge) {
				badge = header.ownerDocument.win.createDiv({ cls: BADGE_CLASS });
				setIcon(badge.createSpan({ cls: "vt-web-tab-badge-icon" }), WEB_TAB_ICON);
				badge.createSpan({ cls: "vt-web-tab-badge-text" });
				header.insertBefore(badge, header.querySelector(":scope > .workspace-tab-header-tab-list"));
				this.badges.add(badge);
			}
			this.applyColor(badge);
			const name = this.groupName(group);
			const text = name ? `web tab · ${name}` : "web tab";
			const textEl = badge.querySelector(".vt-web-tab-badge-text")!;
			if (textEl.textContent !== text) textEl.textContent = text;
		}
		this.refreshBars?.();
	}

	dispose() {
		this.disposed = true;
		this.pruneClosedGroups.cancel();
		for (const badge of this.badges) badge.remove();
		this.badges.clear();
	}
}

/** '어느 web tab에서 열까요?' 팝업. 취소 버튼과 바깥 클릭으로 닫고, Esc는 쓰지 않는다. */
class ChooseWebTab extends Modal {
	private index = 0;
	private rows: HTMLElement[] = [];
	private picked = false;

	constructor(app: App, private owner: Document, private groups: Group[], private name: (group: Group) => string, private done: (group: Group | null) => void) { super(app); }

	onOpen() {
		this.owner.body.appendChild(this.containerEl);
		this.modalEl.addClass("vt-web-tab-chooser");
		const title = this.titleEl.createSpan({ cls: "vt-web-tab-chooser-title" });
		setIcon(title.createSpan({ cls: "vt-web-tab-chooser-icon" }), WEB_TAB_ICON);
		title.createSpan({ text: "어느 web tab에서 열까요?" });
		this.groups.forEach((group, index) => {
			const row = this.contentEl.createDiv({ cls: "vt-web-tab-choice" });
			row.createSpan({ text: this.name(group) });
			row.createSpan({ cls: "vt-web-tab-choice-count", text: `탭 ${group.children.length}개` });
			row.addEventListener("mouseenter", () => this.select(index));
			row.addEventListener("click", () => this.pick(index));
			this.rows.push(row);
		});
		const footer = this.contentEl.createDiv({ cls: "vt-web-tab-chooser-footer" });
		footer.createSpan({ text: "↑↓ 이동 · Enter 열기" });
		footer.createEl("button", { text: "취소" }).addEventListener("click", () => this.close());
		this.scope.register([], "ArrowDown", () => { this.select(this.index + 1); return false; });
		this.scope.register([], "ArrowUp", () => { this.select(this.index - 1); return false; });
		this.scope.register([], "Enter", () => { this.pick(this.index); return false; });
		this.select(0);
	}

	/** Esc에는 새 동작을 걸지 않는다 (사용자 규칙). 기본 '닫기'도 하지 않는다. */
	onEscapeKey() { /* 아무것도 하지 않는다 */ }

	private select(index: number) {
		this.index = (index + this.rows.length) % this.rows.length;
		this.rows.forEach((row, i) => row.toggleClass("is-selected", i === this.index));
	}

	private pick(index: number) {
		this.picked = true;
		this.done(this.groups[index] ?? null);
		this.close();
	}

	onClose() {
		if (!this.picked) this.done(null);
		this.contentEl.empty();
	}
}
