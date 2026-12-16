import { App, Menu, Modal, Platform, Plugin, Setting, View, WorkspaceLeaf, WorkspaceParent, setIcon } from "obsidian";
import { DEFAULT_GROUP_TITLE, groupNames } from "./GroupNames";
import { localStorageService } from "src/stores/LocalStorageService";
import { around } from "monkey-around";
import { foldingRoots, foldingWidths } from "./FoldingLayout";
import { BarDirectionKeys, Direction, addNewGroupItem, openEmptyGroup } from "./NewGroup";
import { groupTabDisplay } from "./GroupTabDisplay";
import type { WebTab } from "./WebTab";
import { pauseGroupMedia } from "./PauseHiddenMedia";

type Node = Omit<WorkspaceParent, "children" | "type"> & {
	type: string;
	direction?: string;
	children: Node[];
	dimension?: number;
	insertChild(index: number, child: Node): void;
};
type FoldState = { collapsed: boolean; lastLeaf?: string; manualWidth?: boolean };
type Saved = { enabled: boolean; bundles: Record<string, FoldState> };
type Bundle = {
	node: Node;
	root: Node;
	groups: Node[];
	key: string;
	bar: HTMLButtonElement;
	closeButton: HTMLButtonElement;
	webObserver: MutationObserver;
	webHeaders: HTMLElement[];
	iconName?: string;
	favicon?: string;
};
const STORAGE = "vertical-tabs-custom:folding-v1";

class RenameFoldGroup extends Modal {
	constructor(app: App, private owner: Document, private initial: string, private submit: (name: string) => void) { super(app); }
	onOpen() {
		this.owner.body.appendChild(this.containerEl);
		this.titleEl.setText("이름 변경");
		let name = this.initial;
		const confirm = () => { this.submit(name.trim() || DEFAULT_GROUP_TITLE); this.close(); };
		new Setting(this.contentEl).setName("그룹 이름").addText(text => {
			text.setValue(name).onChange(value => { name = value; });
			text.inputEl.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) confirm(); if (event.key === "Escape") this.close(); });
		});
		new Setting(this.contentEl).addButton(button => button.setButtonText("확인").setCta().onClick(confirm))
			.addButton(button => button.setButtonText("취소").onClick(() => this.close()));
	}
	onClose() { this.contentEl.empty(); }
}

export class FoldingTabGroups {
	enabled = false;
	private animationEnabled = true;
	private states: Record<string, FoldState> = {};
	private bundles: Bundle[] = [];
	private quitting = false;
	private changingFocus = false;
	private timer: number | undefined;
	private disposed = false;
	private cleanup: Array<() => void> = [];
	private documents = new Set<Document>();
	private sizeObservers: ResizeObserver[] = [];
	private focusLayouts = new Map<Node, { target: string; states: Map<string, boolean>; active?: WorkspaceLeaf }>();
	private closingGroup = false;
	private sidebarToggle?: HTMLButtonElement;
	private cancelResize?: () => void;
	private barKeys?: BarDirectionKeys;
	/** web tab 지정 메뉴를 막대 우클릭 메뉴에 넣으려고 main에서 넘겨준다. */
	webTab?: WebTab;
	/** 그룹을 통째로 닫기 직전에 부른다. 탭 묶음이 닫은 묶음 목록에 남기려고 쓴다. */
	beforeCloseGroups?: (leaves: WorkspaceLeaf[]) => void;

	constructor(private plugin: Plugin) {
		if (Platform.isMobile) return;
		const saved = localStorageService.load<Saved>(STORAGE);
		if (saved && typeof saved.enabled === "boolean" && saved.bundles && typeof saved.bundles === "object") {
			this.enabled = saved.enabled;
			for (const [key, value] of Object.entries(saved.bundles)) {
				if (value && typeof value.collapsed === "boolean") this.states[key] = value;
			}
		}
		const barKeys = this.barKeys = new BarDirectionKeys(plugin);
		this.cleanup.push(() => barKeys.dispose());
		const workspace = plugin.app.workspace;
		const keepLastLeaf = (leaf: WorkspaceLeaf) => this.enabled && !this.disposed && !this.quitting && !this.closingGroup &&
			leaf.parent?.children.length === 1 && this.bundles.some(bundle => bundle.groups.some(group => group.id === leaf.parent.id));
		const refreshNameAfterDetach = () => { if (this.enabled) this.schedule(); };
		const closeGroupWithLastNewTab = (leaf: WorkspaceLeaf) => this.closeGroupWithLastNewTab(leaf);
		this.cleanup.push(around(WorkspaceLeaf.prototype, {
			detach(old) {
				return function (this: WorkspaceLeaf) {
					if (keepLastLeaf(this)) {
						if (closeGroupWithLastNewTab(this)) return;
						// Reuse the last native leaf so the group's identity, name and position survive.
						if (this.view.getViewType() !== "empty") void this.setViewState({ type: "empty", state: {} }).then(refreshNameAfterDetach);
						return;
					}
					const result = old.call(this);
					refreshNameAfterDetach();
					return result;
				};
			},
		}));
		const activate = (leaf: WorkspaceLeaf) => this.activate(leaf);
		this.cleanup.push(around(workspace, {
			setActiveLeaf(old) {
				return function (leaf: WorkspaceLeaf, params?: boolean | { focus?: boolean }, focus?: boolean) {
					if (typeof params === "boolean") old.call(workspace, leaf, params, !!focus);
					else old.bind(workspace)(leaf, params);
					activate(leaf);
				};
			},
		}));
		plugin.registerEvent(workspace.on("layout-change", () => this.schedule()));
		plugin.registerEvent(workspace.on("file-open", () => { if (this.enabled) this.schedule(); }));
		plugin.registerEvent(plugin.app.vault.on("rename", () => {
			if (this.enabled) this.schedule();
		}));
		plugin.registerEvent(workspace.on("active-leaf-change", leaf => this.activate(leaf)));
		plugin.registerEvent(workspace.on("window-open", () => this.schedule()));
		plugin.registerEvent(workspace.on("window-close", () => this.schedule()));
		plugin.registerEvent(workspace.on("quit", () => { this.quitting = true; this.save(); }));
		workspace.onLayoutReady(() => { if (!this.disposed) this.refresh(); });
	}
	setAnimationEnabled(enabled: boolean) {
		this.animationEnabled = enabled;
		for (const bundle of this.bundles) {
			bundle.node.containerEl.classList.toggle("vt-fold-no-animation", !enabled);
		}
	}
	setEnabled(enabled: boolean) {
		this.cancelResize?.();
		this.focusLayouts.clear();
		this.enabled = enabled;
		this.refresh();
		this.save();
	}
	private save() { localStorageService.save(STORAGE, { enabled: this.enabled, bundles: this.states }); }
	private schedule() {
		if (this.disposed || this.timer !== undefined) return;
		this.timer = window.setTimeout(() => { this.timer = undefined; this.refresh(); }, 40);
	}
	private groups(node: Node): Node[] {
		return node.type === "tabs" ? [node] : node.children.flatMap(child => this.groups(child));
	}
	private selectedLeaf(group: Node) {
		return (group.children[group.currentTab] ?? group.children[0]) as unknown as WorkspaceLeaf | undefined;
	}
	private name(group: Node) {
		return groupNames.get(group.id) || groupTabDisplay(this.selectedLeaf(group)).title;
	}
	private weight(node: Node) {
		// Native dimensions include the Bar; flex distributes only the space after it.
		const parentWidth = this.contentWidth(node.containerEl.parentElement);
		return parentWidth && node.dimension ? Math.max(0, parentWidth * node.dimension / 100 - 38) : 100;
	}
	private contentWidth(element: HTMLElement | null) {
		if (!element) return 0;
		const style = element.ownerDocument.defaultView!.getComputedStyle(element);
		return element.clientWidth - parseFloat(style.paddingLeft || "0") - parseFloat(style.paddingRight || "0");
	}
	private updateBar(bundle: Bundle) {
		const leaves = bundle.groups.map(group => this.selectedLeaf(group));
		const displays = leaves.map(groupTabDisplay);
		const name = bundle.groups.map((group, index) => groupNames.get(group.id) || displays[index]!.title).join(" + ");
		const title = bundle.bar.querySelector(".vt-fold-title")!;
		if (title.textContent !== name) title.textContent = name;
		if (bundle.bar.getAttribute("aria-label") !== name) bundle.bar.setAttribute("aria-label", name);
		const selectedIndex = leaves.findIndex(leaf => leaf?.id === this.state(bundle).lastLeaf);
		const display = displays[Math.max(0, selectedIndex)]!;
		if (bundle.iconName !== display.icon || bundle.favicon !== display.favicon) {
			bundle.iconName = display.icon;
			bundle.favicon = display.favicon;
			const icon = bundle.bar.querySelector<HTMLElement>(".vt-fold-icon")!;
			setIcon(icon, display.icon);
			if (display.favicon) {
				const img = icon.createEl("img", { attr: { alt: "" } });
				img.addEventListener("load", () => {
					if (img.parentElement === icon) icon.querySelector("svg")?.remove();
				}, { once: true });
				img.addEventListener("error", () => img.remove(), { once: true });
				img.src = display.favicon;
			}
		}

		const headers = leaves.flatMap(leaf => leaf?.view.getViewType() === "webviewer"
			? [leaf.tabHeaderInnerTitleEl, leaf.tabHeaderInnerIconEl].filter(Boolean) : []);
		if (headers.length !== bundle.webHeaders.length || headers.some((header, index) => header !== bundle.webHeaders[index])) {
			bundle.webObserver.disconnect();
			bundle.webHeaders = headers;
			for (const header of headers) {
				bundle.webObserver.observe(header, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src"] });
			}
		}
		this.webTab?.decorateBar(bundle.bar, bundle.groups as unknown as WorkspaceParent[]);
	}
	/** web tab 지정·색이 바뀌었을 때 막대 표시만 다시 그린다. */
	updateBars() { for (const bundle of this.bundles) this.updateBar(bundle); }
	private state(bundle: Bundle): FoldState { return this.states[bundle.key] ??= { collapsed: false }; }
	private clearUI() {
		this.cancelResize?.();
		this.sidebarToggle?.remove();
		this.sidebarToggle = undefined;
		this.plugin.app.workspace.rootSplit.containerEl.removeClass("vt-fold-sidebar-host");
		for (const observer of this.sizeObservers) observer.disconnect();
		this.sizeObservers = [];
		for (const bundle of this.bundles) {
			bundle.webObserver.disconnect();
			bundle.bar.remove();
			bundle.closeButton.remove();
			bundle.node.containerEl.removeClass("vt-fold-node", "vt-fold-collapsed", "vt-fold-no-animation", "vt-fold-drop-before", "vt-fold-drop-after");
			bundle.node.containerEl.style.removeProperty("--vt-fold-weight");
		}
		this.bundles = [];
	}
	private refresh() {
		if (this.disposed) return;
		if (this.cancelResize) return;
		const workspace = this.plugin.app.workspace;
		if (!workspace.layoutReady) return;
		if (!this.enabled) {
			if (this.bundles.length || this.sidebarToggle) { this.clearUI(); workspace.requestResize(); }
			return;
		}
		const roots = new Set<Node>([workspace.rootSplit as unknown as Node]);
		for (const root of workspace.floatingSplit?.children ?? []) roots.add(root as unknown as Node);
		const nodes = [...roots].flatMap(root => foldingRoots(root));
		if (nodes.length === this.bundles.length && nodes.every((node, index) => {
			const bundle = this.bundles[index]!;
			return node === bundle.node && this.groups(node).map(group => group.id).sort().join(",") === bundle.groups.map(group => group.id).sort().join(",");
		})) {
			for (const bundle of this.bundles) {
				bundle.groups = this.groups(bundle.node);
				this.updateBar(bundle);
				if (bundle.bar.ownerDocument.body.hasClass("vt-fold-resizing")) bundle.node.containerEl.style.setProperty("--vt-fold-weight", String(this.weight(bundle.node)));
			}
			this.apply(); return;
		}
		this.clearUI();
		this.focusLayouts.clear();
		for (const root of roots) {
			const doc = root.containerEl.ownerDocument;
			this.bindDocument(doc);
			let lastWidth = root.containerEl.clientWidth;
			const observer = new ResizeObserver(() => {
				const width = root.containerEl.clientWidth;
				if (width !== lastWidth) { lastWidth = width; this.schedule(); }
			});
			observer.observe(root.containerEl);
			this.sizeObservers.push(observer);
			for (const node of foldingRoots(root)) {
				const groups = this.groups(node);
				if (!groups.length) continue;
				const key = root.id + ":" + groups.map(group => group.id).sort().join(",");
				const bar = doc.win.createEl("button");
				bar.className = "vt-fold-bar";
				bar.type = "button";
				const icon = bar.createSpan({ cls: "vt-fold-icon" });
				icon.setAttribute("aria-hidden", "true");
				bar.createSpan({ cls: "vt-fold-title" });
				const closeButton = doc.win.createEl("button", {
					cls: "vt-fold-close",
					attr: { type: "button", "aria-label": "그룹 닫기", title: "그룹 닫기" },
				});
				setIcon(closeButton, "x");
				const webObserver = new MutationObserver(() => this.updateBar(bundle));
				const bundle: Bundle = { root, node, groups, key, bar, closeButton, webObserver, webHeaders: [] };
				this.bundles.push(bundle);
				// Screen order is the workspace tree's top-to-bottom / left-to-right order.
				this.updateBar(bundle);
				bar.addEventListener("click", event => {
					// Alt+W/A/S/D를 누른 채 클릭하면 접기·펼치기 대신 그 방향에 새 그룹을 만든다.
					const direction = this.barKeys?.direction();
					if (direction) this.newGroup(bundle, direction);
					else if (event.ctrlKey) this.focusBundle(bundle);
					else this.toggle(bundle);
				});
				bar.addEventListener("contextmenu", event => { event.preventDefault(); this.renameMenu(bundle, event); });
				bar.addEventListener("pointerdown", event => this.drag(bundle, event));
				closeButton.addEventListener("click", () => this.closeGroups(bundle.groups));
				node.containerEl.addClass("vt-fold-node");
				node.containerEl.classList.toggle("vt-fold-no-animation", !this.animationEnabled);
				node.containerEl.append(bar, closeButton);
				this.state(bundle);
			}
			const siblings = this.bundles.filter(bundle => bundle.root === root);
			if (siblings.length && siblings.every(bundle => this.state(bundle).collapsed)) this.state(siblings[0]!).collapsed = false;
		}
		this.createSidebarToggle();
		this.apply();
		this.save();
	}
	private apply() {
		// Closing the active group can briefly leave the active leaf detached.
		const activeGroup = this.plugin.app.workspace.getActiveViewOfType(View)?.leaf.parent?.id;
		let geometryChanged = false;
		for (const root of new Set(this.bundles.map(bundle => bundle.root))) {
			const siblings = this.bundles.filter(bundle => bundle.root === root);
			if (root.containerEl.ownerDocument.body.hasClass("vt-fold-resizing")) continue;
			const width = this.contentWidth(siblings[0]?.node.containerEl.parentElement ?? root.containerEl);
			const widths = foldingWidths(width, siblings.map(bundle => ({ dimension: bundle.node.dimension, collapsed: this.state(bundle).collapsed, manualWidth: this.state(bundle).manualWidth })));
			for (let i = 0; i < siblings.length; i++) {
				const style = siblings[i]!.node.containerEl.style;
				const weight = String(Math.max(0, widths[i]! - 38));
				if (style.getPropertyValue("--vt-fold-weight") !== weight) {
					style.setProperty("--vt-fold-weight", weight);
					geometryChanged = true;
				}
			}
		}
		for (const bundle of this.bundles) {
			const collapsed = this.state(bundle).collapsed;
			if (bundle.node.containerEl.hasClass("vt-fold-collapsed") !== collapsed) {
				bundle.node.containerEl.toggleClass("vt-fold-collapsed", collapsed);
				geometryChanged = true;
				// 접혀서 웹 뷰어 화면이 안 보이게 되면 영상을 일시정지한다(보이지 않으면 재생 멈추기).
				if (collapsed) for (const group of bundle.groups) pauseGroupMedia(group);
			}
			if (bundle.bar.getAttribute("aria-expanded") !== String(!collapsed)) bundle.bar.setAttribute("aria-expanded", String(!collapsed));
			// Obsidian's toggleClass uses add/remove even for unchanged values.
			// Avoid waking workspace-wide mutation observers on a no-op refresh.
			bundle.bar.classList.toggle("is-active", !!activeGroup && bundle.groups.some(group => group.id === activeGroup));
		}
		if (this.sidebarToggle) {
			const collapsed = this.plugin.app.workspace.rightSplit.collapsed;
			const label = collapsed ? "오른쪽 사이드바 열기" : "오른쪽 사이드바 닫기";
			if (this.sidebarToggle.getAttribute("aria-label") !== label) this.sidebarToggle.setAttribute("aria-label", label);
			if (this.sidebarToggle.getAttribute("aria-expanded") !== String(!collapsed)) this.sidebarToggle.setAttribute("aria-expanded", String(!collapsed));
		}
		if (geometryChanged) this.plugin.app.workspace.requestResize();
	}
	private createSidebarToggle() {
		const workspace = this.plugin.app.workspace, root = workspace.rootSplit.containerEl;
		root.addClass("vt-fold-sidebar-host");
		const button = root.ownerDocument.win.createEl("button");
		button.type = "button";
		button.className = "vt-fold-sidebar-toggle clickable-icon";
		setIcon(button, "panel-right");
		button.addEventListener("click", () => { workspace.rightSplit.toggle(); this.schedule(); });
		root.appendChild(button);
		this.sidebarToggle = button;
	}
	private focusBundle(bundle: Bundle) {
		const workspace = this.plugin.app.workspace;
		const siblings = this.bundles.filter(item => item.root === bundle.root);
		const saved = this.focusLayouts.get(bundle.root);
		if (saved?.target === bundle.key) {
			for (const item of siblings) this.state(item).collapsed = saved.states.get(item.key) ?? false;
			this.focusLayouts.delete(bundle.root);
			this.changingFocus = true;
			try { if (saved.active?.containerEl.isConnected) workspace.setActiveLeaf(saved.active, { focus: true }); }
			finally { this.changingFocus = false; }
		} else {
			if (saved) saved.target = bundle.key;
			else this.focusLayouts.set(bundle.root, { target: bundle.key, states: new Map(siblings.map(item => [item.key, this.state(item).collapsed])), active: workspace.getActiveViewOfType(View)?.leaf });
			for (const item of siblings) this.state(item).collapsed = item !== bundle;
			const target = this.leaf(bundle);
			if (target) {
				this.state(bundle).lastLeaf = target.id;
				this.changingFocus = true;
				try { workspace.setActiveLeaf(target, { focus: true }); }
				finally { this.changingFocus = false; }
			}
		}
		this.apply(); this.save();
	}
	private leaf(bundle: Bundle): WorkspaceLeaf | undefined {
		const state = this.state(bundle);
		const leaves = bundle.groups.flatMap(group => group.children as unknown as WorkspaceLeaf[]);
		return leaves.find(leaf => leaf.id === state.lastLeaf) ?? leaves[0];
	}
	private toggle(bundle: Bundle) {
		this.focusLayouts.delete(bundle.root);
		const state = this.state(bundle), workspace = this.plugin.app.workspace;
		if (!state.collapsed) {
			const others = this.bundles.filter(other => other.root === bundle.root && other !== bundle && !this.state(other).collapsed);
			if (!others.length) return;
			const active = workspace.getActiveViewOfType(View)?.leaf;
			if (active && bundle.groups.some(group => group.id === active.parent.id)) {
				state.lastLeaf = active.id;
				this.changingFocus = true;
				try { const next = others.map(other => this.leaf(other)).find(Boolean); if (next) workspace.setActiveLeaf(next, { focus: true }); }
				finally { this.changingFocus = false; }
			}
			state.collapsed = true;
		} else {
			state.collapsed = false;
			this.apply();
			const target = this.leaf(bundle);
			if (target) {
				state.lastLeaf = target.id;
				this.changingFocus = true;
				try { workspace.setActiveLeaf(target, { focus: true }); }
				finally { this.changingFocus = false; }
			}
		}
		this.apply(); this.save();
	}
	private activate(leaf: WorkspaceLeaf | null) {
		if (!this.enabled || !leaf?.parent || this.changingFocus) return;
		const bundle = this.bundles.find(item => item.groups.some(group => group.id === leaf.parent.id));
		if (!bundle) { this.schedule(); return; }
		const state = this.state(bundle);
		// Tab activation changes the rail immediately without rebuilding the layout.
		const changedTab = state.lastLeaf !== leaf.id;
		// setActiveLeaf and active-leaf-change can report the same activation.
		if (!state.collapsed && state.lastLeaf === leaf.id && bundle.bar.classList.contains("is-active")) return;
		state.collapsed = false;
		state.lastLeaf = leaf.id;
		if (changedTab) this.updateBar(bundle);
		this.apply(); this.save();
	}
	private renameMenu(bundle: Bundle, event: MouseEvent) {
		const edit = (group: Node) => new RenameFoldGroup(this.plugin.app, bundle.bar.ownerDocument, this.name(group), name => {
			groupNames.set(group.id, name);
			this.refresh();
		}).open();
		const menu = new Menu();
		addNewGroupItem(menu, bundle.bar.ownerDocument, direction => this.newGroup(bundle, direction));
		menu.addItem(item => {
			item.setTitle("이름 변경");
			if (bundle.groups.length === 1) item.onClick(() => edit(bundle.groups[0]!));
			else { const sub = item.setSubmenu(); for (const group of bundle.groups) sub.addItem(child => child.setTitle(this.name(group)).onClick(() => edit(group))); }
		});
		menu.addSeparator();
		menu.addItem(item => {
			item.setTitle("그룹 닫기").setIcon("x");
			if (bundle.groups.length === 1) item.onClick(() => this.closeGroups(bundle.groups));
			else {
				const sub = item.setSubmenu();
				bundle.groups.forEach((group, index) => {
					const leaf = group.children[group.currentTab] as unknown as WorkspaceLeaf | undefined;
					const tabTitle = leaf?.view.getDisplayText();
					const title = `${index + 1}. ${this.name(group)}${tabTitle ? ` — ${tabTitle}` : ""}`;
					sub.addItem(child => child.setTitle(title).setIcon("x").onClick(() => this.closeGroups([group])));
				});
				sub.addSeparator();
				sub.addItem(child => child.setTitle("전체 그룹").setIcon("x").onClick(() => this.closeGroups(bundle.groups)));
			}
		});
		if (this.webTab?.enabled) {
			menu.addSeparator();
			this.webTab.addMenuItem(menu, bundle.groups as unknown as WorkspaceParent[], group => this.name(group as unknown as Node));
		}
		menu.showAtMouseEvent(event);
	}
	/** 이 막대 묶음에서 지금(또는 마지막으로) 쓰는 탭을 기준으로 새 그룹이나 빈 탭을 만든다. */
	private newGroup(bundle: Bundle, direction: Direction | null) {
		const active = this.plugin.app.workspace.activeLeaf;
		const source = active && bundle.groups.some(group => group.id === active.parent?.id)
			? active : this.leaf(bundle) ?? bundle.groups[0]?.children[0] as unknown as WorkspaceLeaf | undefined;
		if (source) void openEmptyGroup(this.plugin.app, source, direction);
	}
	/**
	 * 그룹에 남은 마지막 '새 탭'을 닫으면 막대 우클릭 '그룹 닫기'처럼 그룹째 닫는다.
	 * 같은 창에 그룹이 하나뿐이면 옵시디언 기본처럼 빈 그룹을 남기려고 닫지 않는다.
	 */
	private closeGroupWithLastNewTab(leaf: WorkspaceLeaf): boolean {
		if (leaf.view.getViewType() !== "empty") return false;
		const group = this.bundles.flatMap(bundle => bundle.groups).find(item => item.id === leaf.parent?.id);
		const root = this.bundles.find(bundle => bundle.groups.includes(group as Node))?.root;
		if (!group || !root) return false;
		const groupsInWindow = this.bundles.filter(bundle => bundle.root === root).flatMap(bundle => bundle.groups);
		if (groupsInWindow.length < 2) return false;
		this.closeGroups([group], false);
		return true;
	}
	/** saveBundles: 사용자가 '그룹 닫기'로 닫을 때만 그 안의 탭 묶음을 닫은 묶음 목록에 남긴다 (마지막 빈 탭 정리는 제외). */
	private closeGroups(groups: Node[], saveBundles = true) {
		this.closingGroup = true;
		try {
			const leaves = groups.flatMap(group => [...group.children] as unknown as WorkspaceLeaf[]);
			if (saveBundles) this.beforeCloseGroups?.(leaves);
			for (const leaf of leaves) leaf.detach();
		}
		finally { this.closingGroup = false; }
		this.refresh();
	}
	private bindDocument(doc: Document) {
		if (this.documents.has(doc)) return;
		this.documents.add(doc);
		this.barKeys?.bind(doc);
		let resizeFrame: number | undefined;
		const finishResize = () => {
			if (!doc.body.hasClass("vt-fold-resizing")) return;
			if (resizeFrame !== undefined) doc.defaultView?.cancelAnimationFrame(resizeFrame);
			resizeFrame = doc.defaultView?.requestAnimationFrame(() => {
				resizeFrame = undefined;
				this.refresh();
				// Commit native mouseup dimensions while transitions are still disabled.
				void doc.body.offsetWidth;
				doc.body.removeClass("vt-fold-resizing");
			});
		};
		const startResize = (event: PointerEvent) => {
			if (!this.enabled || event.button !== 0) return;
			const target = event.target as HTMLElement;
			const handle = target.closest(".workspace-leaf-resize-handle");
			const bundle = this.bundles.find(item => item.node.containerEl === handle?.parentElement);
			if (bundle && bundle.node !== bundle.root) {
				event.preventDefault();
				event.stopImmediatePropagation();
				this.resizeBundles(bundle, event);
				return;
			}
			if (target.closest?.(".workspace-leaf-resize-handle") && target.closest(".workspace")) doc.body.addClass("vt-fold-resizing");
		};
		doc.addEventListener("pointerdown", startResize, true);
		doc.addEventListener("pointerup", finishResize);
		doc.addEventListener("pointercancel", finishResize);
		doc.defaultView?.addEventListener("blur", finishResize);
		this.cleanup.push(() => {
			doc.removeEventListener("pointerdown", startResize, true);
			doc.removeEventListener("pointerup", finishResize);
			doc.removeEventListener("pointercancel", finishResize);
			doc.defaultView?.removeEventListener("blur", finishResize);
			if (resizeFrame !== undefined) doc.defaultView?.cancelAnimationFrame(resizeFrame);
			doc.body.removeClass("vt-fold-resizing");
		});
		const resized = (event: TransitionEvent) => {
			if (event.propertyName === "flex-grow" && (event.target as HTMLElement)?.classList?.contains("vt-fold-node")) this.plugin.app.workspace.requestResize();
		};
		doc.addEventListener("transitionend", resized);
		this.cleanup.push(() => doc.removeEventListener("transitionend", resized));
		// Only the main window closing signifies application shutdown.
		if (doc === this.plugin.app.workspace.containerEl.ownerDocument) {
			const closing = () => { this.quitting = true; this.save(); };
			doc.defaultView?.addEventListener("beforeunload", closing);
			this.cleanup.push(() => doc.defaultView?.removeEventListener("beforeunload", closing));
		}
	}
	/** Resize the visible pair, not the native (possibly collapsed) next sibling. */
	private resizeBundles(bundle: Bundle, event: PointerEvent) {
		this.cancelResize?.();
		const siblings = this.bundles.filter(item => item.node.parent === bundle.node.parent);
		const index = siblings.indexOf(bundle);
		const left = siblings.slice(0, index + 1).reverse().find(item => !this.state(item).collapsed);
		const right = siblings.slice(index + 1).find(item => !this.state(item).collapsed);
		if (!left || !right) return;
		const doc = bundle.bar.ownerDocument, win = doc.defaultView!;
		const widths = siblings.map(item => item.node.containerEl.getBoundingClientRect().width);
		const original = [...widths], a = siblings.indexOf(left), b = siblings.indexOf(right);
		const total = widths.reduce((sum, width) => sum + width, 0);
		const pair = widths[a]! + widths[b]!;
		const minimum = Math.min(200, pair / 2);
		// Guest web contents do not bubble pointer events to this document.
		// Keep the whole gesture in the host until release or cancellation.
		const shield = doc.win.createDiv();
		shield.className = "vt-fold-resize-shield";
		shield.setAttribute("aria-hidden", "true");
		let frame: number | undefined;
		const paint = () => {
			frame = undefined;
			siblings.forEach((item, i) => item.node.containerEl.style.setProperty("--vt-fold-weight", String(Math.max(0, widths[i]! - 38))));
			this.plugin.app.workspace.requestResize();
		};
		const move = (current: PointerEvent) => {
			if (current.pointerId !== event.pointerId) return;
			widths[a] = Math.max(minimum, Math.min(pair - minimum, original[a]! + current.clientX - event.clientX));
			widths[b] = pair - widths[a];
			if (frame === undefined) frame = win.requestAnimationFrame(paint);
		};
		const finish = (commit: boolean) => {
			if (!this.cancelResize) return;
			if (frame !== undefined) win.cancelAnimationFrame(frame);
			if (!commit) widths.splice(0, widths.length, ...original);
			paint();
			if (commit && total > 0) {
				siblings.forEach((item, i) => {
					item.node.dimension = widths[i]! / total * 100;
					if (!this.state(item).collapsed) this.state(item).manualWidth = true;
				});
				this.save();
				this.plugin.app.workspace.requestSaveLayout();
			}
			doc.removeEventListener("pointermove", move, true);
			doc.removeEventListener("pointerup", up, true);
			doc.removeEventListener("pointercancel", cancel, true);
			doc.removeEventListener("keydown", key, true);
			win.removeEventListener("blur", cancel);
			shield.remove();
			doc.body.removeClass("vt-fold-webview-resizing");
			void doc.body.offsetWidth;
			doc.body.removeClass("vt-fold-resizing");
			this.cancelResize = undefined;
		};
		const up = (current: PointerEvent) => { if (current.pointerId === event.pointerId) { move(current); finish(true); } };
		const cancel = () => finish(false);
		const key = (current: KeyboardEvent) => { if (current.key === "Escape") cancel(); };
		this.cancelResize = cancel;
		doc.body.addClass("vt-fold-resizing");
		doc.body.addClass("vt-fold-webview-resizing");
		doc.body.appendChild(shield);
		doc.addEventListener("pointermove", move, true);
		doc.addEventListener("pointerup", up, true);
		doc.addEventListener("pointercancel", cancel, true);
		doc.addEventListener("keydown", key, true);
		win.addEventListener("blur", cancel);
	}
	private drag(bundle: Bundle, event: PointerEvent) {
		if (event.button !== 0 || bundle.node === bundle.root) return;
		const doc = bundle.bar.ownerDocument;
		let moving = false;
		let target: Bundle | undefined;
		let after = false;
		const clear = () => { for (const item of this.bundles) item.node.containerEl.removeClass("vt-fold-drop-before", "vt-fold-drop-after"); };
		const move = (current: PointerEvent) => {
			if (Math.hypot(current.clientX - event.clientX, current.clientY - event.clientY) < 6 && !moving) return;
			moving = true; clear();
			target = this.bundles.find(item => {
				if (item.root !== bundle.root || item === bundle || item.node.parent !== bundle.node.parent) return false;
				const box = item.node.containerEl.getBoundingClientRect();
				return current.clientX >= box.left && current.clientX <= box.right && current.clientY >= box.top && current.clientY <= box.bottom;
			});
			if (target) { const box = target.node.containerEl.getBoundingClientRect(); after = current.clientX > box.left + box.width / 2; target.node.containerEl.addClass(after ? "vt-fold-drop-after" : "vt-fold-drop-before"); }
		};
		const detach = () => { doc.removeEventListener("pointermove", move); doc.removeEventListener("pointerup", up); doc.removeEventListener("pointercancel", cancel); doc.removeEventListener("keydown", key); this.cleanup = this.cleanup.filter(callback => callback !== detach); clear(); };
		const cancel = () => { detach(); };
		const key = (current: KeyboardEvent) => { if (current.key === "Escape") cancel(); };
		const up = () => {
			detach();
			if (!moving) return;
			const stopClick = (click: MouseEvent) => { click.preventDefault(); click.stopImmediatePropagation(); };
			doc.addEventListener("click", stopClick, { capture: true, once: true });
			window.setTimeout(() => doc.removeEventListener("click", stopClick, true), 0);
			if (!target) return;
			const parent = bundle.node.parent as unknown as Node;
			const children = parent.children;
			// Reorder existing objects in one transaction: removeChild would collapse split ancestors.
			children.splice(children.indexOf(bundle.node), 1);
			const index = children.indexOf(target.node) + (after ? 1 : 0);
			parent.insertChild(index, bundle.node);
			this.plugin.app.workspace.requestSaveLayout();
			this.refresh();
		};
		doc.addEventListener("pointermove", move); doc.addEventListener("pointerup", up); doc.addEventListener("pointercancel", cancel); doc.addEventListener("keydown", key);
		this.cleanup.push(detach);
	}
	dispose() {
		this.disposed = true;
		if (this.timer !== undefined) window.clearTimeout(this.timer);
		this.save();
		this.clearUI();
		for (const cleanup of this.cleanup) cleanup();
		this.plugin.app.workspace.requestResize();
	}
}
