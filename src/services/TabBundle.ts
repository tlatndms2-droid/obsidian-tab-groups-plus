import { Menu, MenuItem, Platform, Plugin, WorkspaceLeaf, WorkspaceParent, WorkspaceSplit, WorkspaceTabs, WorkspaceWindow, debounce } from "obsidian";
import { around } from "monkey-around";
import { BUNDLE_COLORS, BundleColor, contiguousOrder, homeGroup, nearestOutside, nextBundleColor } from "./TabBundleLayout";

/*
 * 크롬식 탭 묶음 (기능 4 ①단계): 한 그룹(탭 줄) 안에서 탭 몇 개에 색과 이름을 붙여 묶는다.
 * - 탭 우클릭: '새 묶음에 탭 추가', '묶음에 추가 ▸', '묶음에서 빼기'
 * - 이름표 클릭: 접기/펼치기. 이름표 우클릭: 이름·색 바꾸기, 묶음에 새 탭, 묶음 해제, 묶음 닫기
 * - 묶음 탭은 항상 붙어 있게 한다. 기본 끌기로 떼어 놓으면 다시 모으고, 다른 그룹으로 옮긴 탭은 묶음에서 뺀다.
 * - 탭은 옵시디언이 재시작해도 유지하는 탭 id로 기억한다 (data.json의 tabBundles).
 * 본문 영역(가운데 + 팝아웃 창)만 쓴다. 데스크톱 전용.
 */

export type TabBundleData = { id: string; name: string; color: BundleColor; collapsed: boolean; leaves: string[] };
export type TabBundleSettings = { tabBundles: TabBundleData[] };

type Tabs = WorkspaceParent & {
	children: WorkspaceLeaf[];
	currentTab: number;
	isStacked?: boolean;
	tabsInnerEl?: HTMLElement;
	updateTabDisplay(): void;
	selectTab(leaf: WorkspaceLeaf): void;
};
type TabsPrototype = { updateTabDisplay(): void };
type HeaderMenuLeaf = { onOpenTabHeaderMenu(event: MouseEvent, el: HTMLElement): void };
type MenuWithSections = Menu & { sections: string[] };

export const BUNDLE_COLOR_HEX: Record<BundleColor, string> = {
	grey: "#9a9a9a", blue: "#5aa0e6", red: "#e05c5c", yellow: "#e6c84f", green: "#3fb37f",
	pink: "#e57fb8", purple: "#8b7cf6", cyan: "#4fc1c9", orange: "#e8833a",
};
export const BUNDLE_COLOR_NAME: Record<BundleColor, string> = {
	grey: "회색", blue: "파랑", red: "빨강", yellow: "노랑", green: "초록", pink: "분홍", purple: "보라", cyan: "청록", orange: "주황",
};
/** 이름표 글자 색. 밝은 색 위에는 어두운 글자를 쓴다 (디자인 8쪽: 보라는 흰 글자, 주황은 어두운 글자). */
const DARK_TEXT = new Set<BundleColor>(["grey", "yellow", "green", "cyan", "orange", "pink"]);
const MENU_SECTION = "vt-bundle";
const LABEL_CLASS = "vt-bundle-label";
const TAB_CLASS = "vt-bundle-tab";
const HIDDEN_CLASS = "vt-bundle-hidden";
const COLOR_VAR = "--vt-bundle-color";
const UNNAMED = "이름 없는 묶음";

const leafId = (leaf: WorkspaceLeaf) => (leaf as WorkspaceLeaf & { id?: string }).id ?? "";

export class TabBundle {
	/** 묶음마다 마지막으로 본 첫 탭. 떨어진 탭을 다시 모을 때 이 탭이 있는 덩어리를 기준으로 삼는다. */
	private anchors = new Map<string, string>();
	private editor: BundleEditor | null = null;
	private disposed = false;
	/** 닫힌 탭의 id를 지운다. 배치를 불러오는 동안에는 탭이 잠깐 없어 보일 수 있어서, 배치 변경이 1초 멈췄을 때만 한다. */
	private pruneClosedLeaves = debounce(() => this.pruneNow(), 1000, true);

	constructor(private plugin: Plugin, private settings: TabBundleSettings, private save: () => Promise<void>) {
		if (!Platform.isDesktop) return;
		this.patch();
		const workspace = plugin.app.workspace;
		plugin.registerEvent(workspace.on("layout-change", () => { this.tidy(); this.pruneClosedLeaves(); }));
		workspace.onLayoutReady(() => { this.tidy(); this.pruneClosedLeaves(); });
	}

	private get bundles() { return this.settings.tabBundles; }

	private patch() {
		// eslint-disable-next-line @typescript-eslint/no-this-alias -- 원래 함수 안의 this(탭 줄·탭)와 이 기능을 함께 써야 한다.
		const self = this;
		// 옵시디언은 탭 줄을 다시 그릴 때 모르는 요소를 지우므로, 다시 그리기 전에 이름표를 떼고 끝난 뒤 다시 붙인다.
		this.plugin.register(around(WorkspaceTabs.prototype as unknown as TabsPrototype, {
			updateTabDisplay(old) {
				return function (this: TabsPrototype) {
					const tabs = this as unknown as Tabs;
					self.removeLabels(tabs);
					const result = old.call(this);
					self.render(tabs);
					return result;
				};
			},
		}));
		this.plugin.register(around(WorkspaceLeaf.prototype as unknown as HeaderMenuLeaf, {
			onOpenTabHeaderMenu(old) {
				return function (this: HeaderMenuLeaf, event: MouseEvent, el: HTMLElement) {
					const result = old.call(this, event, el);
					// 같은 마우스 이벤트로는 같은 메뉴가 돌아온다. 메뉴는 잠시 뒤에 뜨므로 지금 항목을 넣으면 함께 보인다.
					const menu = (Menu as unknown as { forEvent?(event: MouseEvent): Menu }).forEvent?.(event);
					if (menu) self.addTabMenuItems(menu, this as unknown as WorkspaceLeaf);
					return result;
				};
			},
		}));
	}

	/** 본문 영역(가운데 + 팝아웃 창)의 탭 줄인지. 양쪽 사이드바는 건드리지 않는다. */
	private isMainTabs(parent: WorkspaceParent | null | undefined): parent is Tabs {
		if (!(parent instanceof WorkspaceTabs)) return false;
		const root = parent.getRoot();
		return root === this.plugin.app.workspace.rootSplit || root instanceof WorkspaceWindow;
	}

	private mainTabs(): Tabs[] {
		const groups = new Set<Tabs>();
		this.plugin.app.workspace.iterateAllLeaves(leaf => { if (this.isMainTabs(leaf.parent)) groups.add(leaf.parent); });
		return [...groups];
	}

	private bundleOf(leaf: WorkspaceLeaf) {
		const id = leafId(leaf);
		return this.bundles.find(bundle => bundle.leaves.includes(id));
	}

	/** 이 탭 줄 안에 있는 묶음과 그 탭들 (탭 줄 순서). */
	private bundlesIn(tabs: Tabs) {
		return this.bundles
			.map(bundle => ({ bundle, members: tabs.children.filter(leaf => bundle.leaves.includes(leafId(leaf))) }))
			.filter(entry => entry.members.length > 0);
	}

	// ── 탭 우클릭 메뉴 ──

	private addTabMenuItems(menu: Menu, leaf: WorkspaceLeaf) {
		const tabs = leaf.parent;
		if (this.disposed || !this.isMainTabs(tabs) || tabs.isStacked) return;
		const sections = (menu as MenuWithSections).sections;
		if (Array.isArray(sections) && !sections.includes(MENU_SECTION)) sections.splice(sections.indexOf("close") + 1, 0, MENU_SECTION);
		const own = this.bundleOf(leaf);
		menu.addItem(item => item.setSection(MENU_SECTION).setTitle("새 묶음에 탭 추가").setIcon("plus").onClick(() => this.addToNewBundle(leaf)));
		const others = this.bundlesIn(tabs).map(entry => entry.bundle).filter(bundle => bundle !== own);
		if (others.length) {
			menu.addItem(item => {
				item.setSection(MENU_SECTION).setTitle("묶음에 추가").setIcon("group");
				const sub = (item as MenuItem & { setSubmenu(): Menu }).setSubmenu();
				for (const bundle of others) sub.addItem(child => {
					child.setTitle(bundle.name || UNNAMED).setIcon("circle").onClick(() => this.addToBundle(leaf, bundle));
					(child as MenuItem & { iconEl?: HTMLElement }).iconEl?.style.setProperty("color", BUNDLE_COLOR_HEX[bundle.color]);
				});
			});
		}
		if (own) menu.addItem(item => item.setSection(MENU_SECTION).setTitle("묶음에서 빼기").setIcon("x").onClick(() => this.removeFromBundle(leaf)));
	}

	private addToNewBundle(leaf: WorkspaceLeaf) {
		// 이미 다른 묶음에 있던 탭은 크롬처럼 그 묶음 바로 뒤로 빼낸 뒤 새 묶음을 만든다.
		if (this.bundleOf(leaf)) this.removeFromBundle(leaf, false);
		const bundle: TabBundleData = {
			id: `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
			name: "",
			color: nextBundleColor(this.bundles.map(other => other.color)),
			collapsed: false,
			leaves: [leafId(leaf)],
		};
		this.bundles.push(bundle);
		this.changed();
		this.openEditor(bundle, leaf.parent as unknown as Tabs);
	}

	/** 탭을 묶음에 넣고, 묶음 마지막 탭 바로 뒤로 옮긴다. */
	private addToBundle(leaf: WorkspaceLeaf, bundle: TabBundleData) {
		const tabs = leaf.parent as unknown as Tabs;
		const last = [...tabs.children].reverse().find(other => bundle.leaves.includes(leafId(other)));
		this.detachFromBundles(leaf);
		bundle.leaves.push(leafId(leaf));
		if (last) this.moveAfter(tabs, leaf, last);
		this.changed();
	}

	/** 탭을 묶음에서 빼고, 묶음 바로 뒤(묶음 밖)로 옮긴다. */
	private removeFromBundle(leaf: WorkspaceLeaf, save = true) {
		const bundle = this.bundleOf(leaf);
		if (!bundle) return;
		const tabs = leaf.parent as unknown as Tabs;
		const last = [...tabs.children].reverse().find(other => other !== leaf && bundle.leaves.includes(leafId(other)));
		this.detachFromBundles(leaf);
		if (last) this.moveAfter(tabs, leaf, last);
		if (save) this.changed();
	}

	/** 탭을 모든 묶음에서 지우고, 빈 묶음은 없앤다. */
	private detachFromBundles(leaf: WorkspaceLeaf) {
		const id = leafId(leaf);
		for (const bundle of this.bundles) bundle.leaves = bundle.leaves.filter(other => other !== id);
		this.settings.tabBundles = this.bundles.filter(bundle => bundle.leaves.length > 0);
	}

	// ── 이름표 ──

	private toggleCollapsed(bundle: TabBundleData, tabs: Tabs) {
		if (bundle.collapsed) { bundle.collapsed = false; this.changed(); return; }
		const current = tabs.children[tabs.currentTab];
		const members = new Set(bundle.leaves);
		if (current && members.has(leafId(current))) {
			// 보고 있는 탭이 묶음 안이면, 묶음 밖의 가장 가까운 탭으로 옮긴다. 없으면 새 탭을 만든다.
			const ids = tabs.children.map(leafId);
			const index = nearestOutside(ids, members, tabs.currentTab);
			let target = tabs.children[index];
			if (!target) {
				target = this.plugin.app.workspace.createLeafInParent(tabs as unknown as WorkspaceSplit, tabs.children.length);
				void target.setViewState({ type: "empty", state: {} });
			}
			bundle.collapsed = true;
			this.select(tabs, current, target);
		} else bundle.collapsed = true;
		this.changed();
	}

	private select(tabs: Tabs, from: WorkspaceLeaf, to: WorkspaceLeaf) {
		// 이 그룹이 지금 쓰는 그룹이면 작업 위치도 옮기고, 아니면 그 그룹에서 보이는 탭만 바꾼다.
		const workspace = this.plugin.app.workspace;
		if (workspace.activeLeaf === from) workspace.setActiveLeaf(to, { focus: true });
		else tabs.selectTab(to);
	}

	private showLabelMenu(event: MouseEvent, bundle: TabBundleData, tabs: Tabs) {
		const menu = new Menu();
		menu.addItem(item => item.setTitle("이름·색 바꾸기").setIcon("pencil").onClick(() => this.openEditor(bundle, tabs)));
		menu.addItem(item => item.setTitle("묶음에 새 탭").setIcon("plus").onClick(() => { void this.newTabInBundle(bundle, tabs); }));
		menu.addSeparator();
		menu.addItem(item => item.setTitle("묶음 해제").setIcon("ungroup").onClick(() => this.ungroup(bundle)));
		menu.addItem(item => item.setTitle("묶음 닫기").setIcon("x").setWarning(true).onClick(() => this.closeBundle(bundle, tabs)));
		menu.showAtMouseEvent(event);
	}

	private async newTabInBundle(bundle: TabBundleData, tabs: Tabs) {
		const members = tabs.children.filter(leaf => bundle.leaves.includes(leafId(leaf)));
		const last = members[members.length - 1];
		const index = last ? tabs.children.indexOf(last) + 1 : tabs.children.length;
		bundle.collapsed = false;
		// 끼워 넣기 전에 id를 알 수 없으므로, 끼워 넣은 뒤 바로 묶음에 넣는다. 모으기는 배치 변경 뒤에 하므로 그 전에 들어간다.
		const leaf = this.plugin.app.workspace.createLeafInParent(tabs as unknown as WorkspaceSplit, index);
		bundle.leaves.push(leafId(leaf));
		this.changed();
		this.plugin.app.workspace.setActiveLeaf(leaf, { focus: true });
	}

	private ungroup(bundle: TabBundleData) {
		this.settings.tabBundles = this.bundles.filter(other => other !== bundle);
		this.changed();
	}

	/** 묶음 탭을 모두 닫는다. 파일은 지우지 않는다. 마지막 탭 처리(Folding)에 걸려도 묶음이 남지 않게 먼저 묶음을 없앤다. */
	private closeBundle(bundle: TabBundleData, tabs: Tabs) {
		const members = tabs.children.filter(leaf => bundle.leaves.includes(leafId(leaf)));
		this.ungroup(bundle);
		for (const leaf of members) leaf.detach();
	}

	private openEditor(bundle: TabBundleData, tabs: Tabs) {
		this.editor?.close();
		const label = tabs.tabsInnerEl?.querySelector<HTMLElement>(`:scope > .${LABEL_CLASS}[data-bundle="${bundle.id}"]`);
		if (!label) return;
		this.editor = new BundleEditor(label, bundle, () => this.renderAll(), () => { this.editor = null; void this.save(); });
	}

	// ── 정리와 그리기 ──

	/** 다른 그룹으로 옮긴 탭을 빼고, 떨어진 묶음 탭을 다시 모은 뒤 그린다. */
	private tidy() {
		if (this.disposed || !this.plugin.app.workspace.layoutReady) return;
		let changed = this.dropMovedLeaves();
		for (const tabs of this.mainTabs()) {
			if (tabs.isStacked) continue;
			for (const { bundle } of this.bundlesIn(tabs)) {
				const order = contiguousOrder(tabs.children.map(leafId), new Set(bundle.leaves), this.anchors.get(bundle.id));
				if (order) { this.applyOrder(tabs, order); changed = true; }
			}
		}
		this.renderAll();
		if (changed) void this.save();
	}

	/** 묶음 탭이 여러 그룹에 흩어졌으면, 묶음 탭이 가장 많은 그룹 밖의 탭을 묶음에서 뺀다. */
	private dropMovedLeaves() {
		const parentOf = new Map<string, WorkspaceParent>();
		this.plugin.app.workspace.iterateAllLeaves(leaf => { if (leaf.parent) parentOf.set(leafId(leaf), leaf.parent); });
		let changed = false;
		for (const bundle of this.bundles) {
			const open = bundle.leaves.filter(id => parentOf.has(id));
			const home = homeGroup(open.map(id => parentOf.get(id)!));
			const kept = bundle.leaves.filter(id => !parentOf.has(id) || (parentOf.get(id) === home && this.isMainTabs(home)));
			if (kept.length !== bundle.leaves.length) { bundle.leaves = kept; changed = true; }
		}
		const before = this.bundles.length;
		this.settings.tabBundles = this.bundles.filter(bundle => bundle.leaves.length > 0);
		return changed || before !== this.bundles.length;
	}

	private pruneNow() {
		if (this.disposed || !this.plugin.app.workspace.layoutReady) return;
		const open = new Set<string>();
		this.plugin.app.workspace.iterateAllLeaves(leaf => { open.add(leafId(leaf)); });
		let changed = false;
		for (const bundle of this.bundles) {
			const kept = bundle.leaves.filter(id => open.has(id));
			if (kept.length !== bundle.leaves.length) { bundle.leaves = kept; changed = true; }
		}
		if (!changed) return;
		this.settings.tabBundles = this.bundles.filter(bundle => bundle.leaves.length > 0);
		void this.save();
		this.renderAll();
	}

	/** 탭 순서를 바꾼다. 탭을 뗐다 붙이면 화면이 다시 불러와지므로, 순서 목록만 바꾸고 보고 있던 탭을 그대로 둔다. */
	private applyOrder(tabs: Tabs, order: string[]) {
		const byId = new Map(tabs.children.map(leaf => [leafId(leaf), leaf]));
		const current = tabs.children[tabs.currentTab];
		const next = order.map(id => byId.get(id)).filter((leaf): leaf is WorkspaceLeaf => !!leaf);
		if (next.length !== tabs.children.length) return;
		tabs.children.splice(0, tabs.children.length, ...next);
		if (current) tabs.currentTab = tabs.children.indexOf(current);
		tabs.updateTabDisplay();
		this.plugin.app.workspace.requestSaveLayout();
	}

	private moveAfter(tabs: Tabs, leaf: WorkspaceLeaf, after: WorkspaceLeaf) {
		const ids = tabs.children.map(leafId).filter(id => id !== leafId(leaf));
		ids.splice(ids.indexOf(leafId(after)) + 1, 0, leafId(leaf));
		this.applyOrder(tabs, ids);
	}

	private changed() {
		this.tidy();
		void this.save();
	}

	private renderAll() {
		for (const tabs of this.mainTabs()) this.render(tabs);
	}

	private removeLabels(tabs: Tabs) {
		tabs.tabsInnerEl?.querySelectorAll(`:scope > .${LABEL_CLASS}`).forEach(label => label.remove());
	}

	/** 묶음 탭에 색 줄을 긋고, 접힌 묶음의 탭을 숨기고, 첫 탭 앞에 이름표를 붙인다. */
	private render(tabs: Tabs) {
		if (this.disposed) return;
		this.removeLabels(tabs);
		for (const leaf of tabs.children) {
			leaf.tabHeaderEl?.removeClass(TAB_CLASS, HIDDEN_CLASS);
			leaf.tabHeaderEl?.style.removeProperty(COLOR_VAR);
		}
		if (!this.isMainTabs(tabs) || tabs.isStacked || !tabs.tabsInnerEl) return;
		this.expandIfCurrentHidden(tabs);
		for (const { bundle, members } of this.bundlesIn(tabs)) {
			const color = BUNDLE_COLOR_HEX[bundle.color];
			for (const leaf of members) {
				leaf.tabHeaderEl.addClass(TAB_CLASS);
				leaf.tabHeaderEl.toggleClass(HIDDEN_CLASS, bundle.collapsed);
				leaf.tabHeaderEl.style.setProperty(COLOR_VAR, color);
			}
			const first = members[0]!;
			this.anchors.set(bundle.id, leafId(first));
			tabs.tabsInnerEl.insertBefore(this.createLabel(bundle, tabs), first.tabHeaderEl);
		}
	}

	/** 접힌 묶음 안의 탭을 보게 되면(다른 곳에서 그 문서를 열거나 탭을 고르면) 크롬처럼 묶음을 펼친다. */
	private expandIfCurrentHidden(tabs: Tabs) {
		const current = tabs.children[tabs.currentTab];
		const bundle = current && this.bundleOf(current);
		if (!bundle?.collapsed) return;
		bundle.collapsed = false;
		void this.save();
	}

	private createLabel(bundle: TabBundleData, tabs: Tabs) {
		const label = tabs.tabsInnerEl!.ownerDocument.win.createDiv({ cls: LABEL_CLASS });
		label.dataset.bundle = bundle.id;
		label.toggleClass("is-collapsed", bundle.collapsed);
		label.toggleClass("is-dark-text", DARK_TEXT.has(bundle.color));
		label.toggleClass("is-unnamed", !bundle.name);
		label.style.setProperty(COLOR_VAR, BUNDLE_COLOR_HEX[bundle.color]);
		label.setAttribute("aria-label", `${bundle.name || UNNAMED} · ${bundle.collapsed ? "펼치기" : "접기"}`);
		label.createSpan({ cls: "vt-bundle-label-text", text: bundle.name });
		// 탭 줄의 끌기·두 번 클릭(새 탭)이 이름표에서 시작되지 않게 막는다.
		label.addEventListener("mousedown", event => event.stopPropagation());
		label.addEventListener("dblclick", event => { event.preventDefault(); event.stopPropagation(); });
		label.addEventListener("click", event => { event.stopPropagation(); this.toggleCollapsed(bundle, tabs); });
		label.addEventListener("contextmenu", event => { event.preventDefault(); event.stopPropagation(); this.showLabelMenu(event, bundle, tabs); });
		return label;
	}

	dispose() {
		this.disposed = true;
		this.pruneClosedLeaves.cancel();
		this.editor?.close();
		for (const tabs of this.mainTabs()) {
			this.removeLabels(tabs);
			for (const leaf of tabs.children) {
				leaf.tabHeaderEl?.removeClass(TAB_CLASS, HIDDEN_CLASS);
				leaf.tabHeaderEl?.style.removeProperty(COLOR_VAR);
			}
		}
	}
}

/**
 * 이름과 색을 정하는 작은 창 (디자인 8쪽 ③). 바꾸는 즉시 탭 줄에 보인다.
 * 바깥을 클릭하거나 Enter를 누르면 닫힌다. Esc에는 동작을 걸지 않는다 (사용자 규칙).
 */
class BundleEditor {
	private el: HTMLElement;
	private controller = new AbortController();

	constructor(anchor: HTMLElement, private bundle: TabBundleData, private onChange: () => void, private onClose: () => void) {
		const doc = anchor.ownerDocument;
		const rect = anchor.getBoundingClientRect();
		this.el = doc.body.createDiv({ cls: "vt-bundle-editor" });
		this.el.style.left = `${Math.max(8, Math.min(rect.left, doc.documentElement.clientWidth - 260))}px`;
		this.el.style.top = `${rect.bottom + 6}px`;
		this.el.createDiv({ cls: "vt-bundle-editor-title", text: "묶음 이름" });
		const input = this.el.createEl("input", { type: "text", cls: "vt-bundle-editor-input", value: bundle.name });
		input.placeholder = "이름 없음";
		input.addEventListener("input", () => { bundle.name = input.value; this.onChange(); });
		input.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) this.close(); });
		const colors = this.el.createDiv({ cls: "vt-bundle-editor-colors" });
		for (const color of BUNDLE_COLORS) {
			const dot = colors.createEl("button", { cls: "vt-bundle-color-dot", attr: { "aria-label": BUNDLE_COLOR_NAME[color], "data-color": color } });
			dot.style.setProperty(COLOR_VAR, BUNDLE_COLOR_HEX[color]);
			dot.toggleClass("is-selected", color === bundle.color);
			dot.addEventListener("click", () => this.pick(color, colors));
		}
		this.el.style.setProperty("--vt-bundle-focus", BUNDLE_COLOR_HEX[bundle.color]);
		// 창을 연 클릭이 바로 바깥 클릭으로 잡히지 않게 다음 차례부터 듣는다.
		window.setTimeout(() => {
			doc.addEventListener("mousedown", event => { if (!this.el.contains(event.target as Node)) this.close(); }, { capture: true, signal: this.controller.signal });
		}, 0);
		input.focus();
		input.select();
	}

	private pick(color: BundleColor, colors: HTMLElement) {
		this.bundle.color = color;
		colors.querySelectorAll<HTMLElement>(".vt-bundle-color-dot").forEach(dot => dot.toggleClass("is-selected", dot.dataset.color === color));
		this.el.style.setProperty("--vt-bundle-focus", BUNDLE_COLOR_HEX[color]);
		this.onChange();
	}

	close() {
		if (this.controller.signal.aborted) return;
		this.controller.abort();
		this.el.remove();
		this.onClose();
	}
}
