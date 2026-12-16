import { App, Menu, MenuItem, Modal, Notice, Platform, Plugin, Workspace, WorkspaceLeaf, WorkspaceParent, WorkspaceSplit, WorkspaceTabs, debounce, setIcon } from "obsidian";
import { around } from "monkey-around";
import { BUNDLE_COLORS, BundleColor, ClosedBundle, ClosedBundleTab, bundleAfterDrop, contiguousOrder, gatherOrder, homeGroup, moveRunTo, nearestOutside, nextBundleColor, placeAfter, rangeBetween, rememberClosedBundle, renameClosedBundlePaths, selectedCloseTargets } from "./TabBundleLayout";

/*
 * 크롬식 탭 묶음 (기능 4 ①단계, 디자인 8·9쪽): 한 그룹(탭 줄) 안에서 탭 몇 개에 색과 이름을 붙여 묶는다.
 * - Ctrl+클릭은 하나씩, Shift+클릭은 범위로 탭을 고른다. 한 탭 줄 안에서만 고르고, 그냥 클릭하면 풀린다.
 * - 탭 우클릭: '새 묶음에 탭 추가' 또는 '묶음에 탭 추가 ▸ (새 묶음 / 묶음 목록)', 묶인 탭에는 '묶음에서 빼기'.
 * - 여러 탭을 고른 채 우클릭한 '닫기'·'다른 탭들 닫기'는 고른 탭 전체 기준으로 동작한다(고정 탭은 닫지 않음, 디자인 12쪽).
 * - 이름표 클릭: 접기/펼치기. 이름표 우클릭: 이름·색과 버튼이 함께 있는 창 하나.
 * - 묶인 탭에서 링크·파일을 새 탭으로 열면 같은 묶음 안 바로 뒤, 묶인 탭에서 Ctrl+T·'+'는 탭 줄 맨 끝(묶음 없음).
 * - 끌기(②단계): 탭을 묶음 탭 사이에 놓으면 그 묶음에 들어가고, 묶음에서 떨어진 곳에 놓으면 빠진다.
 *   이름표를 끌면 묶음 통째로 옮겨진다(같은 탭 줄, 다른 그룹, 팝아웃 창).
 * - 묶음 탭은 항상 붙어 있게 한다. 그래도 떨어지면 다시 모으고, 묶음 일부만 다른 그룹으로 가면 그 탭을 뺀다.
 * - 탭은 옵시디언이 재시작해도 유지하는 탭 id로 기억한다 (data.json의 tabBundles).
 * - ③단계(디자인 10쪽): '묶음 닫기'·Folding '그룹 닫기'로 통째로 닫은 묶음은 목록(closedTabBundles, 최근 20개)에 남겨
 *   탭 줄 ∨ 메뉴와 명령으로 다시 연다. '묶음 삭제'는 저장하지 않고 닫는다. 접힌 이름표에 마우스를 올리면 탭 목록을 보여 준다.
 * 본문 영역(가운데 + 팝아웃 창)만 쓴다. 설정 스위치 없음(사용자 결정). 데스크톱 전용.
 */

export type TabBundleData = { id: string; name: string; color: BundleColor; collapsed: boolean; leaves: string[] };
export type TabBundleSettings = { tabBundles: TabBundleData[]; closedTabBundles: ClosedBundle[] };

type Tabs = WorkspaceParent & {
	children: WorkspaceLeaf[];
	currentTab: number;
	isStacked?: boolean;
	tabsInnerEl?: HTMLElement;
	tabHeaderContainerEl?: HTMLElement;
	updateTabDisplay(): void;
	selectTab(leaf: WorkspaceLeaf): void;
	selectTabIndex(index: number): void;
	insertChild(index: number, child: WorkspaceLeaf): void;
	removeChild(child: WorkspaceLeaf): void;
	getTabInsertLocation(clientX: number): DropLocation;
};
type DropRect = { x: number; y: number; width: number; height: number };
type DropLocation = { index: number; rect: DropRect };
type TabsPrototype = { updateTabDisplay(): void; insertChild(index: number, child: unknown): void; getTabInsertLocation(clientX: number): DropLocation };
type DragLeafWorkspace = { onDragLeaf(event: DragEvent, leaf: WorkspaceLeaf): void };
type DragOverlay = { showOverlay(doc: Document, rect: unknown): void; hideOverlay(): void; removeOverlay(): void };
type BundleDrag = { bundle: TabBundleData; from: Tabs };
type LeafWithLoad = WorkspaceLeaf & { loadIfDeferred?(): unknown };
type HeaderMenuLeaf = { onOpenTabHeaderMenu(event: MouseEvent, el: HTMLElement): void };
type MenuWithSections = Menu & { sections: string[] };
type TitledMenuItem = MenuItem & { section?: string; titleEl?: HTMLElement };
type Selection = { tabs: Tabs; ids: Set<string>; anchor: string };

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
const SELECTED_CLASS = "vt-bundle-selected";
const COLOR_VAR = "--vt-bundle-color";
const UNNAMED = "이름 없는 묶음";
/** 이름표를 끌 때 dataTransfer에 넣는 형식. 에디터 같은 다른 곳에 글자로 떨어지지 않게 일반 글자 형식은 쓰지 않는다. */
const DRAG_TYPE = "application/x-vt-tab-bundle";

const leafId = (leaf: WorkspaceLeaf) => (leaf as WorkspaceLeaf & { id?: string }).id ?? "";
const isPinned = (leaf: WorkspaceLeaf) => !!(leaf as WorkspaceLeaf & { pinned?: boolean }).pinned;

export class TabBundle {
	/** 묶음마다 마지막으로 본 첫 탭. 떨어진 탭을 다시 모을 때 이 탭이 있는 덩어리를 기준으로 삼는다. */
	private anchors = new Map<string, string>();
	/**
	 * 묶음마다 마지막으로 정리를 마친 때 있던 탭 줄. 탭을 다른 그룹으로 옮겨 수가 같아졌을 때 원래 쪽에 묶음을 남긴다.
	 * 옵시디언이 탭을 옮기면서 양쪽 탭 줄을 다시 그리므로, 그리기가 아니라 정리(tidy)가 끝날 때만 기록한다.
	 */
	private homes = new Map<string, WorkspaceParent>();
	private editor: BundleEditor | null = null;
	private selection: Selection | null = null;
	/** 이미 본 탭. 처음 끼워 넣는 탭(새 탭)과 다른 곳에서 옮겨 온 탭을 가른다. */
	private seenLeaves = new WeakSet<WorkspaceLeaf>();
	/** 링크·파일을 새 탭으로 여는 중(getLeaf 안)일 때, 그때 보던 탭. */
	private openingFrom: WorkspaceLeaf | null = null;
	/** 이 기능이 직접 탭을 끼워 넣는 중. 이때는 새 탭 위치 규칙을 쓰지 않는다. */
	private placing = 0;
	/** 옵시디언 기본 끌기로 지금 끌고 있는 탭. 놓을 때 insertChild에서 묶음을 다시 정한다. */
	private draggingLeaf: WorkspaceLeaf | null = null;
	/** 이름표로 끌고 있는 묶음. */
	private bundleDrag: BundleDrag | null = null;
	/** 탭을 끄는 중 마우스가 묶음 이름표 오른쪽(첫 탭 앞)에 있으면 그 묶음. 놓으면 그 묶음에 넣는다 (크롬과 같음). */
	private dropJoin: { tabs: Tabs; bundle: TabBundleData } | null = null;
	private disposed = false;
	/** 클릭을 듣고 있는 문서(본 창 + 팝아웃 창). 같은 문서에 두 번 붙이지 않고, 이름·색 창의 바깥 클릭도 여기서 듣는다. */
	private docs = new Set<Document>();
	/**
	 * 닫혀서 묶음에서 지운 탭 id → 그 묶음. 닫은 탭 다시 열기(Ctrl+Shift+T)로 같은 id의 탭이 돌아오면 묶음으로 되돌린다.
	 * 옵시디언을 다시 켜면 비워진다. 묶음을 통째로 닫은 것은 closedTabBundles에 따로 남는다.
	 */
	private closedLeaves = new Map<string, Omit<TabBundleData, "leaves" | "collapsed">>();
	/** 닫은 묶음마다 닫기 전 탭 id. 다시 열면 닫은 탭 다시 열기(Ctrl+Shift+T)가 같은 탭을 또 열지 않게 그 기억을 지우는 데 쓴다. */
	private closedBundleLeaves = new WeakMap<ClosedBundle, string[]>();
	/** 이름·색 창에서 바꾼 이름을 창을 닫기 전에도 저장한다 (창을 연 채 옵시디언을 꺼도 남게). */
	private saveSoon = debounce(() => { void this.save(); }, 500, true);
	/** 닫힌 탭의 id를 지운다. 배치를 불러오는 동안에는 탭이 잠깐 없어 보일 수 있어서, 배치 변경이 1초 멈췄을 때만 한다. */
	private pruneClosedLeaves = debounce(() => this.pruneNow(), 1000, true);
	/** 접힌 묶음 이름표의 탭 목록 미리보기. */
	private preview = new BundlePreview();
	/**
	 * 닫은 묶음을 다시 열 때 화면을 여는 통로. web tab이 웹페이지·파일을 다른 그룹으로 보내지 않게 main에서 바꿔 끼운다.
	 * (다시 연 묶음은 닫기 전 모습 그대로 지금 그룹에 열려야 한다.)
	 */
	openPlain: (open: () => void) => void = open => open();

	constructor(private plugin: Plugin, private settings: TabBundleSettings, private save: () => Promise<void>) {
		if (!Platform.isDesktop) return;
		this.patch();
		this.addCommands();
		const workspace = plugin.app.workspace;
		// 팝아웃 창에 초점이 있을 때 켜져도 본 창을 듣도록 activeDocument가 아니라 본 창 문서를 쓴다.
		this.listenForTabClicks(window.document);
		plugin.registerEvent(workspace.on("window-open", (_win, win) => this.listenForTabClicks(win.document)));
		plugin.registerEvent(workspace.on("window-close", (_win, win) => { this.docs.delete(win.document); }));
		plugin.registerEvent(workspace.on("layout-change", () => { this.tidy(); this.pruneClosedLeaves(); }));
		// 닫은 뒤 이름을 바꾸거나 옮긴 파일도 다시 열 수 있게 저장한 경로를 함께 고친다.
		plugin.registerEvent(plugin.app.vault.on("rename", (file, oldPath) => {
			if (renameClosedBundlePaths(this.settings.closedTabBundles, oldPath, file.path)) void this.save();
		}));
		workspace.onLayoutReady(() => {
			workspace.iterateAllLeaves(leaf => { this.seenLeaves.add(leaf); });
			// 플러그인을 켜거나 다시 불러올 때 이미 열려 있던 팝아웃 창도 듣는다.
			for (const tabs of this.mainTabs()) {
				const doc = tabs.tabsInnerEl?.ownerDocument;
				if (doc) this.listenForTabClicks(doc);
			}
			this.tidy();
			this.pruneClosedLeaves();
		});
	}

	private get bundles() { return this.settings.tabBundles; }

	private patch() {
		// eslint-disable-next-line @typescript-eslint/no-this-alias -- 원래 함수 안의 this(탭 줄·탭)와 이 기능을 함께 써야 한다.
		const self = this;
		this.plugin.register(around(WorkspaceTabs.prototype as unknown as TabsPrototype, {
			// 옵시디언은 탭 줄을 다시 그릴 때 모르는 요소를 지우므로, 다시 그리기 전에 이름표를 떼고 끝난 뒤 다시 붙인다.
			updateTabDisplay(old) {
				return function (this: TabsPrototype) {
					const tabs = this as unknown as Tabs;
					self.removeLabels(tabs);
					const result = old.call(this);
					self.render(tabs);
					return result;
				};
			},
			// '+' 버튼과 Ctrl+T는 getLeaf를 거치지 않고 빈 탭을 바로 끼워 넣으므로, 끼워 넣는 곳에서 새 탭 위치를 정한다.
			insertChild(old) {
				return function (this: TabsPrototype, index: number, child: unknown) {
					const result = old.call(this, index, child);
					if (child instanceof WorkspaceLeaf && child === self.draggingLeaf && !self.placing) self.onLeafDropped(this as unknown as Tabs, child);
					else if (child instanceof WorkspaceLeaf) self.onLeafInserted(this as unknown as Tabs, child);
					return result;
				};
			},
			// 옵시디언의 '놓을 자리' 계산은 숨긴 탭(접힌 묶음) 위치를 0으로 읽고 이름표를 모르므로 표시 위치만 고친다. 자리 번호는 그대로.
			getTabInsertLocation(old) {
				return function (this: TabsPrototype, clientX: number) {
					const result = old.call(this, clientX);
					const tabs = this as unknown as Tabs;
					if (!self.disposed && self.isMainTabs(tabs) && !tabs.isStacked) result.rect = self.dropLineRect(tabs, result.index, clientX, result.rect);
					return result;
				};
			},
		}));
		this.plugin.register(around(Workspace.prototype, {
			getLeaf(original) {
				const old = original as (this: Workspace, ...args: unknown[]) => WorkspaceLeaf;
				return function (this: Workspace, ...args: unknown[]) {
					const previous = self.openingFrom;
					self.openingFrom = this.getMostRecentLeaf();
					try { return old.apply(this, args); }
					finally { self.openingFrom = previous; }
				};
			},
		}));
		// 탭 끌기가 시작되면 그 탭을 기억해 둔다. 놓는 순간 옵시디언이 insertChild로 그 탭을 끼워 넣는다.
		this.plugin.register(around(Workspace.prototype as unknown as DragLeafWorkspace, {
			onDragLeaf(old) {
				return function (this: DragLeafWorkspace, event: DragEvent, leaf: WorkspaceLeaf) {
					self.draggingLeaf = leaf;
					event.target?.addEventListener("dragend", () => { if (self.draggingLeaf === leaf) self.draggingLeaf = null; }, { once: true });
					return old.call(this, event, leaf);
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

	/** 지금 보고 있는 본문 탭과 그 탭 줄. 사이드바·쌓아 보기면 null. */
	private currentTab(): { leaf: WorkspaceLeaf; tabs: Tabs } | null {
		const leaf = this.plugin.app.workspace.getMostRecentLeaf();
		const tabs = leaf?.parent;
		if (this.disposed || !leaf || !this.isMainTabs(tabs) || tabs.isStacked) return null;
		return { leaf, tabs };
	}

	/** 명령이 다룰 탭: 보고 있는 탭이 고른 탭 중 하나면 고른 탭 전부, 아니면 보고 있는 탭 하나 (우클릭 메뉴와 같은 규칙). */
	private commandTargets(leaf: WorkspaceLeaf, tabs: Tabs): WorkspaceLeaf[] {
		const selection = this.selection;
		if (selection && selection.tabs === tabs && selection.ids.has(leafId(leaf)) && selection.ids.size > 1) {
			return tabs.children.filter(child => selection.ids.has(leafId(child)));
		}
		return [leaf];
	}

	/** 단축키용 명령. 기본 키는 두지 않는다 (사용자 결정). */
	private addCommands() {
		const activeBundle = () => {
			const found = this.currentTab();
			const bundle = found && this.bundleOf(found.leaf);
			return found && bundle ? { bundle, tabs: found.tabs } : null;
		};
		this.plugin.addCommand({
			id: "tab-bundle-new-tab", name: "묶음에 새 탭 추가",
			checkCallback: checking => {
				const found = activeBundle();
				if (found && !checking) this.newTabInBundle(found.bundle, found.tabs);
				return !!found;
			},
		});
		this.plugin.addCommand({
			id: "tab-bundle-close", name: "묶음 닫기",
			checkCallback: checking => {
				const found = activeBundle();
				if (found && !checking) this.closeBundle(found.bundle, found.tabs, true);
				return !!found;
			},
		});
		// ③단계 명령 6개 (디자인 10쪽). 모두 기본 키 없음.
		this.plugin.addCommand({
			id: "tab-bundle-reopen-closed", name: "닫은 묶음 다시 열기",
			checkCallback: checking => {
				const found = this.currentTab();
				const ok = !!found && this.settings.closedTabBundles.length > 0;
				if (ok && !checking) this.chooseClosedBundle(found.tabs);
				return ok;
			},
		});
		this.plugin.addCommand({
			id: "tab-bundle-collapse-current", name: "지금 묶음 접기",
			checkCallback: checking => {
				const found = activeBundle();
				if (found && !checking) this.toggleCollapsed(found.bundle, found.tabs);
				return !!found;
			},
		});
		this.plugin.addCommand({
			id: "tab-bundle-toggle-collapse", name: "묶음 접기/펼치기…",
			checkCallback: checking => {
				const found = this.currentTab();
				const ok = !!found && this.bundlesIn(found.tabs).length > 0;
				if (ok && !checking) this.chooseBundleToToggle(found.tabs);
				return ok;
			},
		});
		this.plugin.addCommand({
			id: "tab-bundle-add-to-new", name: "새 묶음에 탭 추가",
			checkCallback: checking => {
				const found = this.currentTab();
				if (found && !checking) this.addToNewBundle(this.commandTargets(found.leaf, found.tabs), found.tabs);
				return !!found;
			},
		});
		this.plugin.addCommand({
			id: "tab-bundle-remove-tab", name: "묶음에서 빼기",
			checkCallback: checking => {
				const found = this.currentTab();
				const targets = found ? this.commandTargets(found.leaf, found.tabs) : [];
				const ok = !!found && targets.some(target => this.bundleOf(target));
				if (ok && !checking) this.removeFromBundle(targets, found.tabs);
				return ok;
			},
		});
		this.plugin.addCommand({
			id: "tab-bundle-edit", name: "이름·색 창 열기",
			checkCallback: checking => {
				const found = activeBundle();
				if (found && !checking) this.openEditor(found.bundle, found.tabs);
				return !!found;
			},
		});
	}

	/** 본문 영역(가운데 + 팝아웃 창)의 탭 줄인지. 양쪽 사이드바는 건드리지 않는다. */
	private isMainTabs(parent: WorkspaceParent | null | undefined): parent is Tabs {
		if (!(parent instanceof WorkspaceTabs)) return false;
		const root = parent.getRoot();
		// 팝아웃 창의 탭 줄은 getRoot()가 WorkspaceWindow가 아니라 그 위의 floatingSplit을 돌려준다.
		return root === this.plugin.app.workspace.rootSplit || root === this.plugin.app.workspace.floatingSplit;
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

	// ── 새 탭 위치 ──

	private onLeafInserted(tabs: Tabs, leaf: WorkspaceLeaf) {
		const isNew = !this.seenLeaves.has(leaf);
		this.seenLeaves.add(leaf);
		if (!isNew || this.placing || this.disposed || !this.plugin.app.workspace.layoutReady) return;
		if (!this.isMainTabs(tabs) || tabs.isStacked) return;
		// Ctrl+T·'+'는 getLeaf를 거치지 않고, 옵시디언이 원래 탭 줄 맨 끝에 넣으므로(크롬과 같음) 그대로 둔다.
		// 끌어 놓은 파일·링크처럼 자리를 정해 넣은 탭도 그 자리 그대로 둔다.
		const source = this.openingFrom;
		// 다른 그룹에 연 새 탭(Alt+W/A/S/D, 새 그룹 만들기)은 묶음과 상관없다.
		if (!source || source === leaf || (source.parent as unknown) !== tabs) return;
		const bundle = this.bundleOf(source);
		// 묶음 밖 탭에서 연 새 탭은 옵시디언 기본 그대로 둔다 (사용자 결정).
		if (!bundle) return;
		// 링크·파일: 같은 묶음 안, 보던 탭 바로 뒤.
		bundle.leaves.push(leafId(leaf));
		this.applyOrder(tabs, placeAfter(tabs.children.map(leafId), [leafId(leaf)], leafId(source)));
		void this.save();
	}

	// ── 끌기 ──

	/** 옵시디언 기본 끌기로 탭 하나를 놓았을 때: 양옆을 보고 묶음에 넣거나 뺀다 (디자인 9쪽 ②). */
	private onLeafDropped(tabs: Tabs, leaf: WorkspaceLeaf) {
		this.draggingLeaf = null;
		this.seenLeaves.add(leaf);
		const join = this.dropJoin;
		this.dropJoin = null;
		if (this.disposed || !this.plugin.app.workspace.layoutReady) return;
		// 가장자리에 놓아 새 분할을 만들면 옵시디언은 화면에 붙이기 전의 새 탭 줄에 탭을 넣는다. 붙은 뒤에 판단한다.
		if (!tabs.parent) {
			window.setTimeout(() => { if (leaf.parent instanceof WorkspaceTabs) this.assignDropped(leaf.parent as unknown as Tabs, leaf, null); }, 0);
			return;
		}
		this.assignDropped(tabs, leaf, join);
	}

	private assignDropped(tabs: Tabs, leaf: WorkspaceLeaf, join: { tabs: Tabs; bundle: TabBundleData } | null) {
		if (this.disposed) return;
		const id = leafId(leaf);
		const own = this.bundleOf(leaf);
		const usable = this.isMainTabs(tabs) && !tabs.isStacked;
		const ids = tabs.children.map(leafId);
		const index = ids.indexOf(id);
		const groupOf = (other: string) => (other === id ? undefined : this.bundles.find(bundle => bundle.leaves.includes(other))?.id);
		// 이름표 바로 오른쪽(묶음 첫 탭 앞)에 놓았으면 그 묶음에 넣는다. 표시선도 그 자리(묶음 안)에 그렸다.
		const joined = usable && join?.tabs === tabs && index >= 0 && join.bundle.leaves.includes(ids[index + 1] ?? "") ? join.bundle.id : undefined;
		const targetId = joined ?? (usable ? bundleAfterDrop(ids, index, groupOf, own?.id, own?.leaves.length ?? 0) : undefined);
		if (targetId === own?.id) return;
		this.detachFromBundles(leaf);
		const target = this.bundles.find(bundle => bundle.id === targetId);
		if (target) target.leaves.push(id);
		this.selection = null;
		this.changed();
	}

	private startBundleDrag(event: DragEvent, bundle: TabBundleData, tabs: Tabs) {
		if (!event.dataTransfer) return;
		this.selection = null;
		this.editor?.close();
		event.dataTransfer.effectAllowed = "move";
		event.dataTransfer.setData(DRAG_TYPE, bundle.id);
		this.bundleDrag = { bundle, from: tabs };
	}

	private endBundleDrag() {
		this.bundleDrag = null;
		this.overlay().removeOverlay();
	}

	private overlay() {
		return (this.plugin.app as unknown as { dragManager: DragOverlay }).dragManager;
	}

	/** 이름표를 끄는 중에 마우스 아래 있는 본문 탭 줄. 탭 제목 줄 위일 때만 놓을 수 있다. */
	private dropTabs(event: DragEvent): Tabs | null {
		const target = event.target as Node | null;
		if (!target) return null;
		return this.mainTabs().find(tabs => !tabs.isStacked && tabs.tabHeaderContainerEl?.contains(target)) ?? null;
	}

	/** 끌기 중 이름표가 다시 그려지면 dragend가 오지 않을 수 있다. 끄는 데이터에 묶음 형식이 없으면 남은 기억을 지운다. */
	private isBundleDragEvent(event: DragEvent) {
		if (!this.bundleDrag) return false;
		if (event.dataTransfer?.types.includes(DRAG_TYPE)) return true;
		this.bundleDrag = null;
		return false;
	}

	/** 탭을 끄는 중: 마우스가 묶음 이름표 오른쪽(첫 탭 앞)이면 놓을 때 그 묶음에 넣으려고 기억해 둔다. */
	private trackLeafDrag(event: DragEvent) {
		if (!this.draggingLeaf) return;
		this.dropJoin = null;
		const tabs = this.dropTabs(event);
		if (!tabs) return;
		const { index } = tabs.getTabInsertLocation(event.clientX);
		const next = tabs.children[index];
		const label = next && this.labelBefore(next);
		const bundle = next && this.bundleOf(next);
		if (label && bundle && !bundle.collapsed && event.clientX >= label.getBoundingClientRect().right) this.dropJoin = { tabs, bundle };
	}

	/** 묶음 첫 탭 바로 앞의 이름표. */
	private labelBefore(leaf: WorkspaceLeaf): HTMLElement | null {
		const previous = leaf.tabHeaderEl?.previousElementSibling;
		return previous?.instanceOf(HTMLElement) && previous.hasClass(LABEL_CLASS) ? previous : null;
	}

	/**
	 * '놓을 자리' 세로 줄 위치. 숨긴 탭은 건너뛰고, 묶음 첫 탭 앞이면 이름표를 본다.
	 * 이름표 위(또는 이름표를 끄는 중)는 묶음 밖이라 이름표 왼쪽에, 이름표 오른쪽은 묶음 안이라 첫 탭 왼쪽에 긋는다.
	 */
	private dropLineRect(tabs: Tabs, index: number, clientX: number, rect: DropRect): DropRect {
		// 팝아웃 창의 요소도 맞게 보도록 instanceOf를 쓴다.
		const visible = (el: Element) => el.instanceOf(HTMLElement) && el.offsetParent !== null;
		let x: number | null = null;
		const leaf = tabs.children[index];
		if (leaf) {
			const label = this.labelBefore(leaf);
			const labelRect = label?.getBoundingClientRect();
			if (labelRect && (this.bundleDrag || !visible(leaf.tabHeaderEl) || clientX < labelRect.right)) x = labelRect.left;
			else if (visible(leaf.tabHeaderEl)) x = leaf.tabHeaderEl.getBoundingClientRect().left;
		} else {
			const items = Array.from(tabs.tabsInnerEl?.children ?? []).filter(visible);
			const last = items[items.length - 1];
			if (last) x = last.getBoundingClientRect().right;
		}
		const fixed = this.withVisibleHeight(tabs, rect, visible);
		return x === null ? fixed : { ...fixed, x: x - fixed.width / 2 };
	}

	/** 옵시디언은 숨긴 탭(접힌 묶음)의 크기 0을 그대로 써서 세로 줄 높이가 0이 된다. 보이는 탭의 높이를 빌린다. */
	private withVisibleHeight(tabs: Tabs, rect: DropRect, visible: (el: Element) => boolean): DropRect {
		if (rect.height > 0) return rect;
		const shown = tabs.children.find(child => visible(child.tabHeaderEl));
		const source = shown?.tabHeaderEl ?? tabs.tabsInnerEl;
		if (!source) return rect;
		const box = source.getBoundingClientRect();
		return { ...rect, y: box.y, height: box.height };
	}

	private onBundleDragOver(event: DragEvent) {
		this.trackLeafDrag(event);
		if (!this.isBundleDragEvent(event)) return;
		const tabs = this.dropTabs(event);
		if (!tabs) { this.overlay().hideOverlay(); return; }
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
		// 옵시디언이 탭을 끌 때 쓰는 것과 같은 '놓을 자리' 표시를 쓴다.
		this.overlay().showOverlay((event.target as Node).ownerDocument!, tabs.getTabInsertLocation(event.clientX).rect);
	}

	private onBundleDrop(event: DragEvent) {
		if (!this.isBundleDragEvent(event)) return;
		const drag = this.bundleDrag;
		if (!drag) return;
		const tabs = this.dropTabs(event);
		this.endBundleDrag();
		if (!tabs) return;
		this.swallow(event);
		this.moveBundle(drag.bundle, drag.from, tabs, tabs.getTabInsertLocation(event.clientX).index);
	}

	/** 묶음 탭 전체를 to 탭 줄의 index 자리로 옮긴다. 다른 그룹이면 탭을 떼어 옮기고, 접힘 상태는 그대로 둔다. */
	private moveBundle(bundle: TabBundleData, from: Tabs, to: Tabs, index: number) {
		const members = from.children.filter(leaf => bundle.leaves.includes(leafId(leaf)));
		if (!members.length) return;
		const moving = members.map(leafId);
		const groupOf = (id: string) => this.bundles.find(other => other !== bundle && other.leaves.includes(id))?.id;
		const order = moveRunTo(to.children.map(leafId), moving, index, groupOf);
		if (from === to) { this.applyOrder(to, order); this.changed(); return; }
		const shown = from.children[from.currentTab];
		// 옵시디언 기본 끌기처럼 아직 안 불러온 탭을 먼저 불러온 뒤 옮긴다.
		for (const leaf of members) void (leaf as LeafWithLoad).loadIfDeferred?.();
		this.placing++;
		try {
			for (const leaf of members) {
				from.removeChild(leaf);
				leaf.setDimension(null);
				to.insertChild(to.children.length, leaf);
			}
		} finally { this.placing--; }
		this.homes.set(bundle.id, to);
		this.applyOrder(to, order);
		if (!bundle.collapsed) to.selectTabIndex(to.children.indexOf(shown && members.includes(shown) ? shown : members[0]!));
		this.plugin.app.workspace.requestSaveLayout();
		(this.plugin.app.workspace as unknown as { requestResize(): void }).requestResize();
		this.changed();
	}

	// ── 여러 탭 고르기 ──

	private listenForTabClicks(doc: Document) {
		if (this.docs.has(doc)) return;
		this.docs.add(doc);
		// 옵시디언이 탭을 고르기 전에 받아야 해서 문서 전체에서 먼저(capture) 듣는다.
		this.plugin.registerDomEvent(doc, "mousedown", event => this.onTabMouseDown(event), { capture: true });
		this.plugin.registerDomEvent(doc, "click", event => { if (this.isMultiSelectClick(event) && this.findTab(event)) this.swallow(event); }, { capture: true });
		this.plugin.registerDomEvent(doc, "dragover", event => this.onBundleDragOver(event), { capture: true });
		this.plugin.registerDomEvent(doc, "drop", event => this.onBundleDrop(event), { capture: true });
	}

	private isMultiSelectClick(event: MouseEvent) {
		return event.button === 0 && !event.altKey && (event.ctrlKey || event.metaKey || event.shiftKey);
	}

	private swallow(event: Event) {
		event.preventDefault();
		event.stopImmediatePropagation();
	}

	/** 마우스 이벤트가 본문 탭 줄의 어느 탭 위에서 일어났는지. */
	private findTab(event: MouseEvent): { tabs: Tabs; leaf: WorkspaceLeaf } | null {
		if (this.disposed) return null;
		const target = event.target as HTMLElement | null;
		// 탭의 X 버튼(과 고정 표시)은 옵시디언 기본 동작 그대로 둔다.
		if (target?.closest?.(".workspace-tab-header-inner-close-button, .workspace-tab-header-status-container")) return null;
		const header = target?.closest?.(".workspace-tab-header");
		if (!header) return null;
		for (const tabs of this.mainTabs()) {
			if (tabs.isStacked) continue;
			const leaf = tabs.children.find(child => child.tabHeaderEl === header);
			if (leaf) return { tabs, leaf };
		}
		return null;
	}

	private onTabMouseDown(event: MouseEvent) {
		if (event.button !== 0) return;
		const found = this.findTab(event);
		if (!found) return;
		if (!this.isMultiSelectClick(event)) {
			// 그냥 클릭하면 고르기가 풀린다.
			if (this.selection) { this.selection = null; this.renderAll(); }
			return;
		}
		this.swallow(event);
		this.extendSelection(found.tabs, found.leaf, event.shiftKey, event.ctrlKey || event.metaKey);
	}

	/** Ctrl+클릭 = 하나씩 넣고 빼기, Shift+클릭 = 기준 탭부터 범위, Ctrl+Shift+클릭 = 범위를 더하기. 크롬처럼 보고 있는 탭도 고른 탭에 든다. */
	private extendSelection(tabs: Tabs, leaf: WorkspaceLeaf, range: boolean, add: boolean) {
		const id = leafId(leaf);
		let selection = this.selection;
		// 다른 탭 줄의 탭을 고르면 앞서 고른 것은 풀고 새로 고른다 (사용자 결정).
		if (!selection || selection.tabs !== tabs) {
			const current = tabs.children[tabs.currentTab];
			const start = current ? leafId(current) : id;
			selection = { tabs, ids: new Set([start]), anchor: start };
		}
		if (range) {
			const visible = tabs.children.filter(child => !child.tabHeaderEl?.hasClass(HIDDEN_CLASS)).map(leafId);
			const ids = rangeBetween(visible, selection.anchor, id);
			selection.ids = new Set(add ? [...selection.ids, ...ids] : ids);
		} else {
			if (selection.ids.has(id)) selection.ids.delete(id);
			else selection.ids.add(id);
			selection.anchor = id;
		}
		const previous = this.selection?.tabs;
		this.selection = selection;
		// 앞서 다른 탭 줄에서 고른 표시도 지워야 하므로 그 줄도 다시 그린다.
		if (previous && previous !== tabs) this.render(previous);
		this.render(tabs);
	}

	/** 우클릭한 탭이 고른 탭 중 하나면 고른 탭 전부(탭 줄 순서), 아니면 그 탭 하나. */
	private menuTargets(leaf: WorkspaceLeaf, tabs: Tabs): WorkspaceLeaf[] {
		const selection = this.selection;
		if (selection && selection.tabs === tabs && selection.ids.has(leafId(leaf)) && selection.ids.size > 1) {
			return tabs.children.filter(child => selection.ids.has(leafId(child)));
		}
		if (selection) { this.selection = null; this.render(selection.tabs); }
		return [leaf];
	}

	// ── 탭 우클릭 메뉴 ──

	private addTabMenuItems(menu: Menu, leaf: WorkspaceLeaf) {
		const tabs = leaf.parent;
		if (this.disposed || !this.isMainTabs(tabs) || tabs.isStacked) return;
		const targets = this.menuTargets(leaf, tabs);
		const sections = (menu as MenuWithSections).sections;
		if (Array.isArray(sections) && !sections.includes(MENU_SECTION)) sections.splice(sections.indexOf("close") + 1, 0, MENU_SECTION);
		// 고른 탭이 모두 한 묶음에 있으면 그 묶음은 목록에서 뺀다.
		const owners = new Set(targets.map(target => this.bundleOf(target)));
		const sole = owners.size === 1 ? [...owners][0] : undefined;
		const others = this.bundlesIn(tabs).map(entry => entry.bundle).filter(bundle => bundle !== sole);
		if (!others.length) {
			menu.addItem(item => item.setSection(MENU_SECTION).setTitle("새 묶음에 탭 추가").setIcon("plus").onClick(() => this.addToNewBundle(targets, tabs)));
		} else {
			menu.addItem(item => {
				item.setSection(MENU_SECTION).setTitle("묶음에 탭 추가").setIcon("group");
				const sub = (item as MenuItem & { setSubmenu(): Menu }).setSubmenu();
				sub.addItem(child => child.setTitle("새 묶음").setIcon("plus").onClick(() => this.addToNewBundle(targets, tabs)));
				sub.addSeparator();
				for (const bundle of others) sub.addItem(child => {
					child.setTitle(bundle.name || UNNAMED).setIcon("circle").onClick(() => this.addToBundle(targets, bundle, tabs));
					(child as MenuItem & { iconEl?: HTMLElement }).iconEl?.style.setProperty("color", BUNDLE_COLOR_HEX[bundle.color]);
				});
			});
		}
		if (targets.some(target => this.bundleOf(target))) {
			menu.addItem(item => item.setSection(MENU_SECTION).setTitle("묶음에서 빼기").setIcon("x").onClick(() => this.removeFromBundle(targets, tabs)));
		}
		if (targets.length > 1) this.retargetCloseItems(menu, targets, tabs);
	}

	/**
	 * 여러 탭을 고른 채 연 메뉴의 '닫기'·'다른 탭들 닫기'를 고른 탭 전체 기준으로 바꾼다 (디자인 12쪽, 크롬과 같음).
	 * 옵시디언이 넣은 항목을 글자로 찾아 누를 때 할 일만 바꾸고, 다른 메뉴는 그대로 둔다. 고정 탭은 닫지 않는다.
	 */
	private retargetCloseItems(menu: Menu, targets: WorkspaceLeaf[], tabs: Tabs) {
		const i18n = (window as unknown as { i18next?: { t(key: string): string } }).i18next;
		if (!i18n) return;
		const items = (menu as unknown as { items?: TitledMenuItem[] }).items ?? [];
		const find = (key: string) => {
			const title = i18n.t(key);
			return items.find(item => item.section === "close" && item.titleEl?.textContent === title);
		};
		const { close, others } = selectedCloseTargets(tabs.children, new Set(targets), isPinned);
		const closeItem = find("interface.menu.close");
		if (!closeItem) {
			// 옵시디언이 메뉴 글자나 구조를 바꾸면 여기로 온다. 그때 '닫기'는 우클릭한 탭 하나만 닫으므로 알 수 있게 남긴다.
			console.warn("[Tab Groups Plus] 탭 메뉴의 '닫기' 항목을 찾지 못해, 고른 탭 전체 닫기를 쓸 수 없어요.");
		} else if (close.length) closeItem.onClick(() => this.closeLeaves(close, tabs));
		else closeItem.setDisabled(true);
		const othersItem = find("interface.menu.close-others");
		if (othersItem) {
			if (others.length) othersItem.onClick(() => this.closeLeaves(others, tabs));
			else othersItem.setDisabled(true);
		}
	}

	/** 탭 여러 개를 차례로 닫는다. 앞 탭을 닫다가 그룹이 통째로 닫히면(마지막 새 탭 닫기) 남은 탭은 이미 닫혔으므로 건너뛴다. */
	private closeLeaves(leaves: WorkspaceLeaf[], tabs: Tabs) {
		if (this.selection) { this.selection = null; this.render(tabs); }
		for (const leaf of leaves) if (tabs.children.includes(leaf)) leaf.detach();
	}

	/** 고른 탭을 새 묶음으로 묶는다. 떨어진 탭은 고른 탭 중 맨 앞 탭 자리로 모은다 (사용자 결정). */
	private addToNewBundle(targets: WorkspaceLeaf[], tabs: Tabs) {
		this.selection = null;
		const ids = targets.map(leafId);
		for (const target of targets) this.detachFromBundles(target);
		const bundle: TabBundleData = {
			id: newBundleId(),
			name: "",
			color: nextBundleColor(this.bundles.map(other => other.color)),
			collapsed: false,
			leaves: ids,
		};
		this.bundles.push(bundle);
		this.applyOrder(tabs, gatherOrder(tabs.children.map(leafId), new Set(ids)));
		this.anchors.set(bundle.id, ids[0]!);
		this.changed();
		this.openEditor(bundle, tabs);
	}

	/** 고른 탭을 묶음에 넣고, 묶음 마지막 탭 바로 뒤로 옮긴다. */
	private addToBundle(targets: WorkspaceLeaf[], bundle: TabBundleData, tabs: Tabs) {
		this.selection = null;
		const ids = targets.map(leafId);
		const last = [...tabs.children].reverse().find(other => bundle.leaves.includes(leafId(other)) && !ids.includes(leafId(other)));
		for (const target of targets) this.detachFromBundles(target);
		bundle.collapsed = false;
		bundle.leaves.push(...ids);
		if (!this.bundles.includes(bundle)) this.bundles.push(bundle);
		// 묶음의 탭을 모두 골랐으면 남는 묶음 탭이 없으므로, 맨 끝이 아니라 고른 탭 중 맨 앞 탭 자리에 모은다.
		const ordered = tabs.children.map(leafId);
		this.applyOrder(tabs, last ? placeAfter(ordered, ids, leafId(last)) : gatherOrder(ordered, new Set(ids)));
		this.changed();
	}

	/** 고른 탭을 묶음에서 빼고, 각자 있던 묶음 바로 뒤(묶음 밖)로 옮긴다. */
	private removeFromBundle(targets: WorkspaceLeaf[], tabs: Tabs) {
		this.selection = null;
		const ids = new Set(targets.map(leafId));
		for (const bundle of new Set(targets.map(target => this.bundleOf(target)))) {
			if (!bundle) continue;
			const moving = bundle.leaves.filter(id => ids.has(id));
			const last = [...tabs.children].reverse().find(other => bundle.leaves.includes(leafId(other)) && !ids.has(leafId(other)));
			bundle.leaves = bundle.leaves.filter(id => !ids.has(id));
			const order = tabs.children.map(leafId).filter(id => moving.includes(id));
			if (last) this.applyOrder(tabs, placeAfter(tabs.children.map(leafId), order, leafId(last)));
		}
		this.settings.tabBundles = this.bundles.filter(bundle => bundle.leaves.length > 0);
		this.changed();
	}

	/** 탭을 모든 묶음에서 지우고, 빈 묶음은 없앤다. */
	private detachFromBundles(leaf: WorkspaceLeaf) {
		const id = leafId(leaf);
		for (const bundle of this.bundles) bundle.leaves = bundle.leaves.filter(other => other !== id);
		this.settings.tabBundles = this.bundles.filter(bundle => bundle.leaves.length > 0);
	}

	// ── 이름표 ──

	private toggleCollapsed(bundle: TabBundleData, tabs: Tabs) {
		this.selection = null;
		this.preview.hide();
		if (bundle.collapsed) { bundle.collapsed = false; this.changed(); return; }
		const current = tabs.children[tabs.currentTab];
		const members = new Set(bundle.leaves);
		if (current && members.has(leafId(current))) {
			// 보고 있는 탭이 묶음 안이면 묶음 뒤 탭 → 없으면 앞 탭으로 옮긴다. 다른 접힌 묶음의 탭은 건너뛴다. 없으면 새 탭을 만든다.
			const hidden = new Set(this.bundles.filter(other => other !== bundle && other.collapsed).flatMap(other => other.leaves));
			const index = nearestOutside(tabs.children.map(leafId), members, tabs.currentTab, hidden);
			let target = tabs.children[index];
			if (!target) {
				this.placing++;
				try { target = this.plugin.app.workspace.createLeafInParent(tabs as unknown as WorkspaceSplit, tabs.children.length); }
				finally { this.placing--; }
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
		if (workspace.getMostRecentLeaf() === from) workspace.setActiveLeaf(to, { focus: true });
		else tabs.selectTab(to);
	}

	/** 묶음 맨 끝에 새 탭을 만들고 묶음을 펼친다. web tab 그룹이면 web tab 기능이 이 탭을 기본 페이지로 연다. */
	private newTabInBundle(bundle: TabBundleData, tabs: Tabs) {
		const members = tabs.children.filter(leaf => bundle.leaves.includes(leafId(leaf)));
		const last = members[members.length - 1];
		const index = last ? tabs.children.indexOf(last) + 1 : tabs.children.length;
		bundle.collapsed = false;
		let leaf: WorkspaceLeaf;
		this.placing++;
		try { leaf = this.plugin.app.workspace.createLeafInParent(tabs as unknown as WorkspaceSplit, index); }
		finally { this.placing--; }
		bundle.leaves.push(leafId(leaf));
		this.changed();
		this.plugin.app.workspace.setActiveLeaf(leaf, { focus: true });
	}

	private ungroup(bundle: TabBundleData) {
		this.settings.tabBundles = this.bundles.filter(other => other !== bundle);
		this.changed();
	}

	/**
	 * 묶음 탭을 모두 닫는다. 파일은 지우지 않는다. 마지막 탭 처리(Folding)에 걸려도 묶음이 남지 않게 먼저 묶음을 없앤다.
	 * keep이면 '묶음 닫기'라서 닫은 묶음 목록에 남기고, 아니면 '묶음 삭제'라서 남기지 않는다 (디자인 10쪽).
	 */
	private closeBundle(bundle: TabBundleData, tabs: Tabs, keep: boolean) {
		const members = tabs.children.filter(leaf => bundle.leaves.includes(leafId(leaf)));
		if (keep) this.rememberBundle(bundle, members);
		this.ungroup(bundle);
		for (const leaf of members) leaf.detach();
	}

	/** 닫기 직전 묶음의 이름·색과 탭마다 연 화면(파일 경로·웹 주소 등)을 닫은 묶음 목록 맨 앞에 남긴다. */
	private rememberBundle(bundle: TabBundleData, members: WorkspaceLeaf[]) {
		if (!members.length) return;
		const tabs: ClosedBundleTab[] = members.map(leaf => {
			const viewState = leaf.getViewState();
			return { type: viewState.type, state: (viewState.state ?? {}) };
		});
		const entry: ClosedBundle = { id: bundle.id, name: bundle.name, color: bundle.color, closedAt: Date.now(), tabs };
		this.closedBundleLeaves.set(entry, members.map(leafId));
		this.settings.closedTabBundles = rememberClosedBundle(this.settings.closedTabBundles, entry);
		void this.save();
	}

	/**
	 * Folding 막대의 '그룹 닫기'로 그룹을 통째로 닫기 직전에 부른다. 묶음 탭이 모두 닫히는 묶음은 '묶음 닫기'처럼 목록에 남긴다.
	 * 묶음 일부만 닫히면(다른 그룹에 탭이 남으면) 남기지 않는다.
	 */
	rememberClosingLeaves(leaves: WorkspaceLeaf[]) {
		if (this.disposed) return;
		const closing = new Set(leaves.map(leafId));
		const open: WorkspaceLeaf[] = [];
		for (const tabs of this.mainTabs()) open.push(...tabs.children);
		for (const bundle of this.bundles) {
			const members = open.filter(leaf => bundle.leaves.includes(leafId(leaf)));
			if (members.length && members.every(leaf => closing.has(leafId(leaf)))) this.rememberBundle(bundle, members);
		}
	}

	// ── 닫은 묶음 다시 열기 ──

	/** 지운 문서의 탭은 다시 열지 않는다. 파일 경로가 없는 화면(새 탭, 웹 뷰어 등)은 연다. */
	private canReopen(tab: ClosedBundleTab) {
		const file = tab.state.file;
		return typeof file !== "string" || !!this.plugin.app.vault.getAbstractFileByPath(file);
	}

	private forgetClosed(entry: ClosedBundle) {
		this.settings.closedTabBundles = this.settings.closedTabBundles.filter(other => other !== entry);
		void this.save();
	}

	/** 닫은 묶음을 tabs 탭 줄 맨 끝에 같은 이름·색 묶음으로 다시 열고 목록에서 뺀다. */
	private reopenClosed(entry: ClosedBundle, tabs: Tabs) {
		if (this.disposed || !tabs.parent) return;
		this.forgetClosed(entry);
		this.forgetUndoOf(entry);
		const usable = entry.tabs.filter(tab => this.canReopen(tab));
		if (!usable.length) {
			new Notice("다시 열 탭이 없어요. 묶음의 문서가 모두 지워졌거나 옮겨졌어요.");
			return;
		}
		const workspace = this.plugin.app.workspace;
		const leaves: WorkspaceLeaf[] = [];
		this.placing++;
		try {
			for (const tab of usable) {
				const leaf = workspace.createLeafInParent(tabs as unknown as WorkspaceSplit, tabs.children.length);
				leaves.push(leaf);
				this.openPlain(() => { void leaf.setViewState({ type: tab.type, state: tab.state, active: false }); });
			}
		} finally { this.placing--; }
		// 같은 id의 묶음이 이미 있으면(닫은 탭 다시 열기로 되살아난 경우) 새 id를 쓴다.
		const id = this.bundles.some(bundle => bundle.id === entry.id) ? newBundleId() : entry.id;
		this.bundles.push({ id, name: entry.name, color: entry.color, collapsed: false, leaves: leaves.map(leafId) });
		this.anchors.set(id, leafId(leaves[0]!));
		this.changed();
		workspace.setActiveLeaf(leaves[0]!, { focus: true });
	}

	/**
	 * 다시 연 묶음의 옛 탭을 닫은 탭 다시 열기(Ctrl+Shift+T)가 또 열지 않게, 옵시디언의 닫은 탭 기억과 묶음 복원 기억에서 뺀다.
	 * 그대로 두면 같은 문서 탭이 둘이 된다. 옵시디언 내부 목록(undoHistory)이라 없으면 건너뛴다.
	 */
	private forgetUndoOf(entry: ClosedBundle) {
		const ids = new Set(this.closedBundleLeaves.get(entry) ?? []);
		this.closedBundleLeaves.delete(entry);
		if (!ids.size) return;
		for (const id of ids) this.closedLeaves.delete(id);
		const workspace = this.plugin.app.workspace as unknown as { undoHistory?: { leafId?: string }[] };
		const history = workspace.undoHistory;
		if (!Array.isArray(history)) return;
		for (let i = history.length - 1; i >= 0; i--) if (ids.has(history[i]?.leafId ?? "")) history.splice(i, 1);
	}

	/** 탭 줄 ∨ 메뉴에 '닫은 묶음 ▸' 하위 메뉴를 넣는다. 닫은 묶음이 없으면 넣지 않는다. 줄마다 '지우기' 버튼이 있다. */
	addClosedBundlesMenu(menu: Menu, group: WorkspaceParent, section: string) {
		const tabs = group;
		const list = this.settings.closedTabBundles;
		if (this.disposed || !list.length || !this.isMainTabs(tabs) || tabs.isStacked) return;
		menu.addItem(item => {
			item.setSection(section).setTitle("닫은 묶음").setIcon("history");
			const sub = (item as MenuItem & { setSubmenu(): Menu }).setSubmenu();
			let shown = list.length;
			for (const entry of list) sub.addItem(child => {
				child.setTitle(`${entry.name || UNNAMED} · 탭 ${entry.tabs.length}`).setIcon("circle").onClick(() => this.reopenClosed(entry, tabs));
				const parts = child as MenuItem & { iconEl?: HTMLElement; dom?: HTMLElement };
				parts.iconEl?.style.setProperty("color", BUNDLE_COLOR_HEX[entry.color]);
				const dom = parts.dom;
				if (!dom) return;
				const remove = dom.createSpan({ cls: "vt-bundle-closed-remove", attr: { "aria-label": "목록에서 지우기" } });
				remove.createSpan({ text: "지우기" });
				// 줄의 '다시 열기'가 함께 눌리지 않게 여기서 멈춘다.
				remove.addEventListener("mousedown", event => event.stopPropagation());
				remove.addEventListener("click", event => {
					event.preventDefault();
					event.stopPropagation();
					this.forgetClosed(entry);
					child.setDisabled(true);
					dom.remove();
					// 마지막 줄까지 지우면 빈 하위 메뉴를 닫고 '닫은 묶음' 줄도 감춘다 (닫은 묶음이 없을 때처럼).
					if (--shown > 0) return;
					sub.hide();
					item.setDisabled(true);
					(item as MenuItem & { dom?: HTMLElement }).dom?.hide();
				});
			});
		});
	}

	/** 명령 '닫은 묶음 다시 열기'의 목록 창. */
	private chooseClosedBundle(tabs: Tabs) {
		const choices = this.settings.closedTabBundles.map(entry => ({
			color: BUNDLE_COLOR_HEX[entry.color],
			title: entry.name || UNNAMED,
			note: `탭 ${entry.tabs.length}`,
			run: () => this.reopenClosed(entry, tabs),
			remove: () => this.forgetClosed(entry),
		}));
		new ChooseBundle(this.plugin.app, activeDocument, "닫은 묶음 다시 열기", choices).open();
	}

	/** 명령 '묶음 접기/펼치기…'의 목록 창. 접힌 묶음은 보고 있을 수 없어서, 펼치기는 이렇게 고른다. */
	private chooseBundleToToggle(tabs: Tabs) {
		const choices = this.bundlesIn(tabs).map(({ bundle, members }) => ({
			color: BUNDLE_COLOR_HEX[bundle.color],
			title: bundle.name || UNNAMED,
			note: `${bundle.collapsed ? "접힘" : "펼침"} · 탭 ${members.length}`,
			run: () => { if (this.bundles.includes(bundle)) this.toggleCollapsed(bundle, tabs); },
		}));
		new ChooseBundle(this.plugin.app, activeDocument, "접거나 펼칠 묶음", choices).open();
	}

	/** 미리보기에서 탭을 누르면: 묶음을 펼치고 그 탭으로 간다. */
	private openFromPreview(bundle: TabBundleData, leaf: WorkspaceLeaf) {
		if (this.disposed || !this.bundles.includes(bundle)) return;
		bundle.collapsed = false;
		this.changed();
		this.plugin.app.workspace.setActiveLeaf(leaf, { focus: true });
	}

	private openEditor(bundle: TabBundleData, tabs: Tabs) {
		this.editor?.close();
		const label = tabs.tabsInnerEl?.querySelector<HTMLElement>(`:scope > .${LABEL_CLASS}[data-bundle="${bundle.id}"]`);
		if (!label) return;
		this.editor = new BundleEditor(label, bundle, [...this.docs], {
			onChange: () => { this.renderAll(); this.saveSoon(); },
			onNewTab: () => this.newTabInBundle(bundle, tabs),
			onCloseBundle: () => this.closeBundle(bundle, tabs, true),
			onUngroup: () => this.ungroup(bundle),
			onDelete: () => this.closeBundle(bundle, tabs, false),
			onClose: () => { this.editor = null; void this.save(); },
		});
	}

	// ── 정리와 그리기 ──

	/** 다른 그룹으로 옮긴 탭을 빼고, 떨어진 묶음 탭을 다시 모은 뒤 그린다. */
	private tidy() {
		if (this.disposed || !this.plugin.app.workspace.layoutReady) return;
		let changed = this.restoreReopenedLeaves();
		changed = this.dropMovedLeaves() || changed;
		for (const tabs of this.mainTabs()) {
			if (tabs.isStacked) continue;
			for (const { bundle } of this.bundlesIn(tabs)) {
				const order = contiguousOrder(tabs.children.map(leafId), new Set(bundle.leaves), this.anchors.get(bundle.id));
				if (order) { this.applyOrder(tabs, order); changed = true; }
			}
		}
		this.homes.clear();
		for (const tabs of this.mainTabs()) for (const { bundle } of this.bundlesIn(tabs)) this.homes.set(bundle.id, tabs);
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
			// 수가 같으면 원래 있던 탭 줄에 남긴다. 그래야 옮긴 탭 쪽이 묶음에서 빠진다.
			const home = homeGroup(open.map(id => parentOf.get(id)!), this.homes.get(bundle.id));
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
			if (kept.length === bundle.leaves.length) continue;
			for (const id of bundle.leaves) if (!open.has(id)) this.rememberClosed(id, bundle);
			bundle.leaves = kept;
			changed = true;
		}
		if (!changed) return;
		this.settings.tabBundles = this.bundles.filter(bundle => bundle.leaves.length > 0);
		void this.save();
		this.renderAll();
	}

	private rememberClosed(id: string, bundle: TabBundleData) {
		this.closedLeaves.delete(id);
		this.closedLeaves.set(id, { id: bundle.id, name: bundle.name, color: bundle.color });
		// 오래된 것부터 지워 너무 많이 쌓이지 않게 한다.
		while (this.closedLeaves.size > 100) this.closedLeaves.delete(this.closedLeaves.keys().next().value!);
	}

	/** 닫았던 탭이 다시 열렸으면(닫은 탭 다시 열기) 원래 묶음으로 되돌린다. 묶음이 없어졌으면 같은 이름·색으로 다시 만든다. */
	private restoreReopenedLeaves() {
		if (!this.closedLeaves.size) return false;
		let changed = false;
		for (const tabs of this.mainTabs()) {
			for (const leaf of tabs.children) {
				const id = leafId(leaf);
				const memory = this.closedLeaves.get(id);
				if (!memory) continue;
				this.closedLeaves.delete(id);
				if (this.bundleOf(leaf)) continue;
				let bundle = this.bundles.find(other => other.id === memory.id);
				if (!bundle) {
					bundle = { ...memory, collapsed: false, leaves: [] };
					this.bundles.push(bundle);
				}
				bundle.leaves.push(id);
				changed = true;
			}
		}
		return changed;
	}

	/** 탭 순서를 바꾼다. 탭을 뗐다 붙이면 화면이 다시 불러와지므로, 순서 목록만 바꾸고 보고 있던 탭을 그대로 둔다. */
	private applyOrder(tabs: Tabs, order: string[]) {
		const byId = new Map(tabs.children.map(leaf => [leafId(leaf), leaf]));
		const current = tabs.children[tabs.currentTab];
		const next = order.map(id => byId.get(id)).filter((leaf): leaf is WorkspaceLeaf => !!leaf);
		if (next.length !== tabs.children.length) return;
		if (next.every((leaf, index) => tabs.children[index] === leaf)) return;
		tabs.children.splice(0, tabs.children.length, ...next);
		if (current) tabs.currentTab = tabs.children.indexOf(current);
		tabs.updateTabDisplay();
		this.plugin.app.workspace.requestSaveLayout();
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

	/** 묶음 탭에 색 줄을 긋고, 접힌 묶음의 탭을 숨기고, 첫 탭 앞에 이름표를 붙이고, 고른 탭을 강조한다. */
	private render(tabs: Tabs) {
		if (this.disposed) return;
		this.removeLabels(tabs);
		for (const leaf of tabs.children) {
			leaf.tabHeaderEl?.removeClass(TAB_CLASS, HIDDEN_CLASS, SELECTED_CLASS);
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
		this.renderSelection(tabs);
	}

	private renderSelection(tabs: Tabs) {
		const selection = this.selection;
		if (!selection || selection.tabs !== tabs) return;
		// 닫히거나 숨은 탭은 고른 탭에서 뺀다.
		const visible = new Set(tabs.children.filter(leaf => !leaf.tabHeaderEl?.hasClass(HIDDEN_CLASS)).map(leafId));
		for (const id of selection.ids) if (!visible.has(id)) selection.ids.delete(id);
		for (const leaf of tabs.children) if (selection.ids.has(leafId(leaf))) leaf.tabHeaderEl?.addClass(SELECTED_CLASS);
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
		// 탭 줄의 끌기·두 번 클릭(새 탭)이 이름표에서 시작되지 않게 막는다. 이름표 자체는 끌어서 묶음을 통째로 옮긴다.
		label.draggable = true;
		label.addEventListener("dragstart", event => { event.stopPropagation(); this.preview.hide(); this.startBundleDrag(event, bundle, tabs); });
		label.addEventListener("dragend", () => this.endBundleDrag());
		label.addEventListener("mousedown", event => { event.stopPropagation(); this.preview.hide(); });
		// 접힌 묶음만 미리보기를 띄운다. 펼친 묶음은 탭이 이미 보인다 (사용자 결정).
		if (bundle.collapsed) {
			label.addEventListener("mouseenter", () => this.preview.schedule(label, bundle, () => tabs.children.filter(leaf => bundle.leaves.includes(leafId(leaf))), leaf => this.openFromPreview(bundle, leaf)));
			label.addEventListener("mouseleave", () => this.preview.leaveSoon());
		}
		label.addEventListener("dblclick", event => { event.preventDefault(); event.stopPropagation(); });
		label.addEventListener("click", event => { event.stopPropagation(); this.toggleCollapsed(bundle, tabs); });
		label.addEventListener("contextmenu", event => { event.preventDefault(); event.stopPropagation(); this.preview.hide(); this.openEditor(bundle, tabs); });
		return label;
	}

	dispose() {
		this.disposed = true;
		this.pruneClosedLeaves.cancel();
		this.saveSoon.run();
		this.editor?.close();
		this.preview.hide();
		for (const tabs of this.mainTabs()) {
			this.removeLabels(tabs);
			for (const leaf of tabs.children) {
				leaf.tabHeaderEl?.removeClass(TAB_CLASS, HIDDEN_CLASS, SELECTED_CLASS);
				leaf.tabHeaderEl?.style.removeProperty(COLOR_VAR);
			}
		}
	}
}

type EditorActions = { onChange(): void; onNewTab(): void; onCloseBundle(): void; onUngroup(): void; onDelete(): void; onClose(): void };

const newBundleId = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * 이름·색과 버튼이 함께 있는 창 하나 (디자인 8쪽 ④, 크롬의 편집 창). 이름과 색은 바꾸는 즉시 탭 줄에 보인다.
 * 바깥을 클릭하거나 Enter를 누르면 닫힌다. Esc에는 동작을 걸지 않는다 (사용자 규칙).
 */
class BundleEditor {
	private el: HTMLElement;
	private controller = new AbortController();

	constructor(anchor: HTMLElement, private bundle: TabBundleData, docs: Document[], private actions: EditorActions) {
		const doc = anchor.ownerDocument;
		const rect = anchor.getBoundingClientRect();
		this.el = doc.body.createDiv({ cls: "vt-bundle-editor" });
		this.el.style.left = `${Math.max(8, Math.min(rect.left, doc.documentElement.clientWidth - 260))}px`;
		this.el.style.top = `${rect.bottom + 6}px`;
		const input = this.el.createEl("input", { type: "text", cls: "vt-bundle-editor-input", value: bundle.name });
		input.placeholder = "묶음 이름 지정";
		input.addEventListener("input", () => { bundle.name = input.value; this.actions.onChange(); });
		input.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) this.close(); });
		const colors = this.el.createDiv({ cls: "vt-bundle-editor-colors" });
		for (const color of BUNDLE_COLORS) {
			const dot = colors.createEl("button", { cls: "vt-bundle-color-dot", attr: { "aria-label": BUNDLE_COLOR_NAME[color], "data-color": color } });
			dot.style.setProperty(COLOR_VAR, BUNDLE_COLOR_HEX[color]);
			dot.toggleClass("is-selected", color === bundle.color);
			dot.addEventListener("click", () => this.pick(color, colors));
		}
		this.el.style.setProperty("--vt-bundle-focus", BUNDLE_COLOR_HEX[bundle.color]);
		this.el.createDiv({ cls: "vt-bundle-editor-separator" });
		this.addButton("plus", "묶음에 새 탭 추가", () => this.actions.onNewTab());
		this.addButton("x", "묶음 닫기", () => this.actions.onCloseBundle());
		this.addButton("ungroup", "묶음 해제", () => this.actions.onUngroup());
		// 탭을 닫고 닫은 묶음 목록에 남기지 않는다. 문서 파일은 지우지 않으므로 확인 창은 두지 않는다 (사용자 결정).
		this.addButton("trash-2", "묶음 삭제", () => this.actions.onDelete());
		// 창을 연 클릭이 바로 바깥 클릭으로 잡히지 않게 다음 차례부터 듣는다. 다른 창(본 창↔팝아웃)을 눌러도 닫는다.
		window.setTimeout(() => {
			if (this.controller.signal.aborted) return;
			for (const other of new Set([doc, ...docs])) {
				other.addEventListener("mousedown", event => { if (!this.el.contains(event.target as Node)) this.close(); }, { capture: true, signal: this.controller.signal });
			}
		}, 0);
		input.focus();
		input.select();
	}

	/** 창 아래쪽 버튼. 누르면 창을 닫고 그 일을 한다. */
	private addButton(icon: string, text: string, run: () => void) {
		const button = this.el.createDiv({ cls: "vt-bundle-editor-action", attr: { role: "button", tabindex: "0" } });
		setIcon(button.createSpan({ cls: "vt-bundle-editor-action-icon" }), icon);
		button.createSpan({ text });
		button.addEventListener("click", () => { this.close(); run(); });
	}

	private pick(color: BundleColor, colors: HTMLElement) {
		this.bundle.color = color;
		colors.querySelectorAll<HTMLElement>(".vt-bundle-color-dot").forEach(dot => dot.toggleClass("is-selected", dot.dataset.color === color));
		this.el.style.setProperty("--vt-bundle-focus", BUNDLE_COLOR_HEX[color]);
		this.actions.onChange();
	}

	close() {
		if (this.controller.signal.aborted) return;
		this.controller.abort();
		this.el.remove();
		this.actions.onClose();
	}
}

/**
 * 접힌 묶음 이름표에 마우스를 올리면 0.5초 뒤 탭 목록을 띄운다 (디자인 10쪽).
 * 목록 위로 마우스를 옮겨도 닫히지 않게 떠날 때는 조금 기다린다.
 */
class BundlePreview {
	private el: HTMLElement | null = null;
	private showTimer = 0;
	private hideTimer = 0;
	/** 타이머를 건 창. 팝아웃 창의 타이머 번호는 그 창에서만 지울 수 있다. */
	private win: Window = window;

	schedule(label: HTMLElement, bundle: TabBundleData, members: () => WorkspaceLeaf[], open: (leaf: WorkspaceLeaf) => void) {
		this.hide();
		const win = label.win;
		this.win = win;
		this.showTimer = win.setTimeout(() => { if (label.isConnected) this.show(label, bundle, members(), open); }, 500);
	}

	leaveSoon() {
		this.win.clearTimeout(this.showTimer);
		if (!this.el) return;
		this.hideTimer = this.win.setTimeout(() => this.hide(), 150);
	}

	hide() {
		this.win.clearTimeout(this.showTimer);
		this.win.clearTimeout(this.hideTimer);
		this.el?.remove();
		this.el = null;
	}

	private show(label: HTMLElement, bundle: TabBundleData, members: WorkspaceLeaf[], open: (leaf: WorkspaceLeaf) => void) {
		this.el?.remove();
		if (!members.length) return;
		const doc = label.ownerDocument;
		const rect = label.getBoundingClientRect();
		const el = doc.body.createDiv({ cls: "vt-bundle-preview" });
		el.style.setProperty(COLOR_VAR, BUNDLE_COLOR_HEX[bundle.color]);
		el.style.left = `${Math.max(8, Math.min(rect.left, doc.documentElement.clientWidth - 268))}px`;
		el.style.top = `${rect.bottom + 6}px`;
		const head = el.createDiv({ cls: "vt-bundle-preview-head" });
		head.createSpan({ cls: "vt-bundle-preview-dot" });
		head.createSpan({ text: `${bundle.name || UNNAMED} · 탭 ${members.length}` });
		for (const leaf of members) {
			const row = el.createDiv({ cls: "vt-bundle-preview-row" });
			setIcon(row.createSpan({ cls: "vt-bundle-preview-icon" }), leaf.getIcon());
			row.createSpan({ cls: "vt-bundle-preview-title", text: leaf.getDisplayText() });
			row.addEventListener("click", () => { this.hide(); open(leaf); });
		}
		el.addEventListener("mouseenter", () => this.win.clearTimeout(this.hideTimer));
		el.addEventListener("mouseleave", () => this.leaveSoon());
		this.el = el;
	}
}

type BundleChoice = { color: string; title: string; note: string; run(): void; remove?(): void };

/**
 * 명령에서 묶음을 고르는 창. ↑↓·Enter와 클릭으로 고른다.
 * 닫기는 '취소' 버튼과 바깥 클릭으로만 하고, Esc에는 아무 동작도 걸지 않는다 (사용자 규칙).
 */
class ChooseBundle extends Modal {
	private index = 0;
	private rows: HTMLElement[] = [];

	constructor(app: App, private owner: Document, private heading: string, private choices: BundleChoice[]) { super(app); }

	onOpen() {
		this.owner.body.appendChild(this.containerEl);
		this.modalEl.addClass("vt-bundle-chooser");
		this.titleEl.setText(this.heading);
		this.choices.forEach((choice, index) => {
			const row = this.contentEl.createDiv({ cls: "vt-bundle-choice" });
			row.style.setProperty(COLOR_VAR, choice.color);
			row.createSpan({ cls: "vt-bundle-choice-dot" });
			row.createSpan({ cls: "vt-bundle-choice-title", text: choice.title });
			row.createSpan({ cls: "vt-bundle-choice-note", text: choice.note });
			if (choice.remove) {
				const remove = row.createEl("button", { cls: "vt-bundle-choice-remove", text: "지우기", attr: { "aria-label": "목록에서 지우기" } });
				remove.addEventListener("click", event => { event.stopPropagation(); this.remove(index); });
			}
			row.addEventListener("mouseenter", () => this.select(index));
			// Tab으로 줄의 '지우기'에 초점이 가면 선택 표시도 그 줄로 옮겨, Enter가 지우는 줄이 눈에 보이게 한다.
			row.addEventListener("focusin", () => this.select(index));
			row.addEventListener("click", () => this.pick(index));
			this.rows.push(row);
		});
		const footer = this.contentEl.createDiv({ cls: "vt-bundle-chooser-footer" });
		footer.createSpan({ text: "↑↓ 이동 · Enter 고르기" });
		footer.createEl("button", { text: "취소" }).addEventListener("click", () => this.close());
		this.scope.register([], "ArrowDown", () => { this.select(this.index + 1); this.reveal(); return false; });
		this.scope.register([], "ArrowUp", () => { this.select(this.index - 1, -1); this.reveal(); return false; });
		// '취소'·'지우기' 버튼에 초점이 있으면 Enter는 그 버튼을 누른다(브라우저 기본 동작). 그 밖에는 고른 줄을 연다.
		this.scope.register([], "Enter", () => {
			if (this.owner.activeElement?.tagName === "BUTTON" && this.modalEl.contains(this.owner.activeElement)) return true;
			this.pick(this.index);
			return false;
		});
		this.select(0);
	}

	/** 옵시디언은 창을 열면 첫 버튼(첫 줄의 '지우기' 등)에 초점을 준다. 그대로 두면 Enter가 그 버튼을 누르므로 초점을 푼다. */
	open() {
		super.open();
		this.blurOutside(null);
	}

	/** 창 안의 버튼에 있는 초점을 푼다. keep 안의 초점은 둔다. 사용자가 Tab으로 옮긴 버튼에서만 Enter가 버튼을 누르게 하려는 것. */
	private blurOutside(keep: HTMLElement | null) {
		const focused = this.owner.activeElement as HTMLElement | null;
		if (focused && focused !== this.owner.body && this.modalEl.contains(focused) && !keep?.contains(focused)) focused.blur();
	}

	/** Esc에는 새 동작을 걸지 않는다 (사용자 규칙). 기본 '닫기'도 하지 않는다. */
	onEscapeKey() { /* 아무것도 하지 않는다 */ }

	/** index부터 step 방향으로 가며 지우지 않은 첫 줄을 고른다. 끝에서는 반대쪽 끝으로 돈다. */
	private select(index: number, step = 1) {
		const count = this.rows.length;
		for (let k = 0; k < count; k++) {
			const i = (((index + step * k) % count) + count) % count;
			if (this.rows[i]!.isConnected) { this.index = i; break; }
		}
		this.rows.forEach((row, i) => row.toggleClass("is-selected", i === this.index));
		// 다른 줄을 고르면 그 전 줄 버튼에 남은 초점을 풀어, Enter가 고른 줄이 아닌 다른 줄을 지우지 않게 한다.
		this.blurOutside(this.rows[this.index] ?? null);
	}

	/** 키로 옮긴 줄이 창 밖에 있으면 보이도록 스크롤한다 (목록이 길어 창이 화면보다 길 때). 마우스로 고를 때는 움직이지 않는다. */
	private reveal() {
		this.rows[this.index]?.scrollIntoView({ block: "nearest" });
	}

	private pick(index: number) {
		const choice = this.choices[index];
		if (!choice || !this.rows[index]?.isConnected) return;
		this.close();
		choice.run();
	}

	private remove(index: number) {
		this.choices[index]?.remove?.();
		this.rows[index]?.remove();
		if (!this.rows.some(row => row.isConnected)) { this.close(); return; }
		this.select(index);
	}

	onClose() { this.contentEl.empty(); }
}
