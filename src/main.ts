import { ColorComponent, ItemView, Platform, Plugin, PluginSettingTab, Setting, WorkspaceLeaf, setIcon } from "obsidian";
import { FoldingTabGroups } from "./services/FoldingTabGroups";
import { registerNativeGroupVisibilityMenu } from "./services/NativeGroupVisibilityMenu";
import { DIRECTION_NAME, Direction, openEmptyGroup } from "./services/NewGroup";
import { localStorageService } from "./stores/LocalStorageService";
import { groupNames } from "./services/GroupNames";
import { AlwaysNewTab } from "./services/AlwaysNewTab";
import { WEB_TAB_ICON, WebTab } from "./services/WebTab";
import { TabBundle, TabBundleData } from "./services/TabBundle";
import { ClosedBundle, isBundleColor, parseClosedBundles } from "./services/TabBundleLayout";
import { registerWebViewFavicon } from "./services/WebViewFavicon";
import { registerPauseHiddenMedia } from "./services/PauseHiddenMedia";
import { SiteCommands } from "./services/SiteCommands";
import { SiteData, parseSites } from "./services/SiteLayout";
import { displaySiteSettings } from "./services/SiteSettings";

interface Settings { foldingAnimation: boolean; zenMode: boolean; showActiveTabsInZenMode: boolean; alwaysOpenInNewTab: boolean; webTabEnabled: boolean; webTabGroups: string[]; webTabColor: string; tabBundles: TabBundleData[]; closedTabBundles: ClosedBundle[]; sites: SiteData[]; }
export default class FoldingZenPlugin extends Plugin {
 settings: Settings = { foldingAnimation: true, zenMode: false, showActiveTabsInZenMode: false, alwaysOpenInNewTab: false, webTabEnabled: false, webTabGroups: [], webTabColor: "", tabBundles: [], closedTabBundles: [], sites: [] };
 alwaysNewTab: AlwaysNewTab | null = null;
 webTab: WebTab | null = null;
 tabBundle: TabBundle | null = null;
 siteCommands: SiteCommands | null = null;
 folding: FoldingTabGroups | null = null;
 private buttons = new Map<WorkspaceLeaf, { view: ItemView; element: HTMLElement }>();
 private lastMainLeaf: WorkspaceLeaf | null = null;
 private marked = new Set<Element>();
 private ribbon?: HTMLElement;
 private disposed = false;
 async onload() {
  const saved = await this.loadData();
  for (const key of Object.keys(this.settings) as (keyof Settings)[]) {
   if (typeof saved?.[key] === "boolean") (this.settings as unknown as Record<string, unknown>)[key] = saved[key];
  }
  // web tab으로 지정한 그룹 id 목록. 예전 data.json에는 없으므로 빈 목록이 기본값이다.
  const savedGroups: unknown = (saved as { webTabGroups?: unknown } | null)?.webTabGroups;
  if (Array.isArray(savedGroups)) this.settings.webTabGroups = savedGroups.filter((id: unknown): id is string => typeof id === "string");
  // web tab 막대 색. 예전 data.json에는 없으므로 빈 값(테마 강조색)이 기본값이다.
  const savedColor: unknown = (saved as { webTabColor?: unknown } | null)?.webTabColor;
  if (typeof savedColor === "string" && /^#[0-9a-f]{6}$/i.test(savedColor)) this.settings.webTabColor = savedColor;
  // 크롬식 탭 묶음. 예전 data.json에는 없으므로 빈 목록이 기본값이다. 모양이 맞지 않는 항목은 버린다.
  this.settings.tabBundles = parseTabBundles((saved as { tabBundles?: unknown } | null)?.tabBundles);
  // 닫은 묶음 목록(다시 열기용, 최근 20개). 예전 data.json에는 없으므로 빈 목록이 기본값이다.
  this.settings.closedTabBundles = parseClosedBundles((saved as { closedTabBundles?: unknown } | null)?.closedTabBundles);
  // 지정 사이트. 예전 data.json에는 없으므로 빈 목록이 기본값이다.
  this.settings.sites = parseSites((saved as { sites?: unknown } | null)?.sites);
  localStorageService.init(this.app); groupNames.load();
  if (Platform.isDesktop) {
   this.folding = new FoldingTabGroups(this);
   this.folding.setAnimationEnabled(this.settings.foldingAnimation);
   this.webTab = new WebTab(this, this.settings, () => this.saveSettings());
   this.folding.webTab = this.webTab;
   const folding = this.folding;
   this.webTab.refreshBars = () => folding.updateBars();
   // 막대는 web tab보다 먼저 만들어지므로, 이어 붙인 뒤 한 번 다시 그린다.
   folding.updateBars();
   this.register(registerNativeGroupVisibilityMenu(this.app, this.folding, this.webTab, () => this.tabBundle));
   // 항상 새 탭으로 열기: 설정값을 매번 읽으므로 켜고 끄면 바로 적용된다.
   this.alwaysNewTab = new AlwaysNewTab(this, () => this.settings.alwaysOpenInNewTab);
   this.tabBundle = new TabBundle(this, this.settings, () => this.saveSettings());
   const tabBundle = this.tabBundle;
   const webTab = this.webTab;
   // 다시 연 묶음은 닫기 전 그룹 모습 그대로 열어야 하므로 web tab의 그룹 옮기기를 건너뛴다.
   tabBundle.openPlain = open => webTab.runPlain(open);
   // Folding 막대의 '그룹 닫기'로 묶음이 통째로 닫혀도 닫은 묶음 목록에 남긴다.
   folding.beforeCloseGroups = leaves => tabBundle.rememberClosingLeaves(leaves);
   // 웹 뷰어는 데스크톱에만 있다. 탭을 고정·이동해도 사이트 로고가 지구본으로 바뀌지 않게 한다.
   registerWebViewFavicon(this);
   // 같은 그룹에서 다른 탭을 골라 웹 뷰어가 가려지면 영상을 일시정지한다. 그룹 접기는 Folding에서 처리한다.
   registerPauseHiddenMedia(this);
   // 지정 사이트 명령어화: 사이트마다 명령·리본 아이콘. 리본·명령은 방향 키를 쓰지 않는다.
   const alwaysNewTab = this.alwaysNewTab;
   this.siteCommands = new SiteCommands(this, this.settings, () => this.saveSettings(), fn => alwaysNewTab.runPlain(fn));
  }
  this.addCommand({ id: "toggle-zen-mode", name: "Toggle zen mode", callback: () => { void this.toggleZen(); } });
  // '오른쪽'은 예전 명령 id(new-group-right)를 그대로 써서, 걸어 둔 단축키가 이어지게 한다.
  for (const direction of ["up", "down", "left", "right"] as Direction[]) {
   this.addCommand({ id: `new-group-${direction}`, name: `새 그룹 만들기: ${DIRECTION_NAME[direction]}`, checkCallback: checking => {
    const leaf = this.app.workspace.getMostRecentLeaf();
    if (!leaf || !Platform.isDesktop || leaf.getRoot() === this.app.workspace.leftSplit || leaf.getRoot() === this.app.workspace.rightSplit) return false;
    if (!checking) void openEmptyGroup(this.app, leaf, direction);
    return true;
   }});
  }
  this.ribbon = this.addRibbonIcon("focus", "Toggle zen mode", () => { void this.toggleZen(); });
  this.addSettingTab(new FocusSettings(this.app, this));
  this.registerEvent(this.app.workspace.on("active-leaf-change", leaf => {
   this.updateZen(leaf); this.updateButtons();
  }));
  this.registerEvent(this.app.workspace.on("layout-change", () => { this.updateZen(); this.updateButtons(); }));
  this.registerEvent(this.app.workspace.on("file-open", () => this.updateButtons()));
  this.app.workspace.onLayoutReady(() => {
   if (this.disposed) return;
   // Remove the retired panel from a saved workspace without opening any files.
   this.app.workspace.getLeavesOfType("vertical-tabs-custom").forEach(leaf => leaf.detach());
   this.updateZen(); this.updateButtons();
  });
 }
 async saveSettings() { await this.saveData(this.settings); }
 async toggleZen() {
  this.settings.zenMode = !this.settings.zenMode;
  this.updateZen(); this.updateButtons(); await this.saveSettings();
 }
 updateZen(activated?: WorkspaceLeaf | null) {
  if (this.disposed) return;
  const workspace = this.app.workspace, root = workspace.rootSplit.containerEl;
  // getMostRecentLeaf는 Zen이 숨긴 그룹의 탭을 건너뛰므로, 방금 활성화된 탭이 있으면 그 탭을 따른다.
  const active = activated?.getRoot() === workspace.rootSplit ? activated : workspace.getMostRecentLeaf();
  if (active?.getRoot() === workspace.rootSplit) this.lastMainLeaf = active;
  if (!this.lastMainLeaf?.containerEl.isConnected) {
   this.lastMainLeaf = null;
   workspace.iterateAllLeaves(leaf => { if (!this.lastMainLeaf && leaf.getRoot() === workspace.rootSplit) this.lastMainLeaf = leaf; });
  }
  const next = new Set<Element>();
  let element: HTMLElement | undefined = this.lastMainLeaf?.parent?.containerEl;
  while (element && element !== root) { next.add(element); element = element.parentElement ?? undefined; }
  let changed = false;
  for (const old of this.marked) if (!next.has(old)) { old.classList.remove("vt-zen-path"); changed = true; }
  for (const el of next) if (!this.marked.has(el)) { el.classList.add("vt-zen-path"); changed = true; }
  this.marked = next;
  const enabled = this.settings.zenMode && !!this.lastMainLeaf;
  if (root.classList.contains("vt-zen-root") !== enabled) { root.classList.toggle("vt-zen-root", enabled); changed = true; }
  root.classList.toggle("vt-zen-hide-tabs", this.settings.showActiveTabsInZenMode);
  if (changed) workspace.requestResize();
 }
 private updateButtons() {
  if (this.disposed) return;
  for (const [leaf, entry] of this.buttons) {
   if (!leaf.containerEl.isConnected || leaf.view !== entry.view || !entry.element.isConnected) { entry.element.remove(); this.buttons.delete(leaf); }
  }
  this.app.workspace.iterateAllLeaves(leaf => {
   if (leaf.getRoot() !== this.app.workspace.rootSplit || !(leaf.view instanceof ItemView) || this.buttons.has(leaf)) return;
   const element = leaf.view.addAction("focus", "Toggle zen mode", () => { this.app.workspace.setActiveLeaf(leaf, { focus: true }); void this.toggleZen(); });
   element.addClass("vt-zen-toggle"); this.buttons.set(leaf, { view: leaf.view, element });
  });
  for (const element of [this.ribbon, ...[...this.buttons.values()].map(entry => entry.element)]) {
   element?.classList.toggle("is-active", this.settings.zenMode);
   if (element?.getAttribute("aria-pressed") !== String(this.settings.zenMode)) element?.setAttribute("aria-pressed", String(this.settings.zenMode));
  }
 }
 onunload() {
  this.disposed = true; this.folding?.dispose(); this.alwaysNewTab?.dispose(); this.webTab?.dispose(); this.tabBundle?.dispose(); this.siteCommands?.dispose();
  for (const {element} of this.buttons.values()) element.remove();
  for (const el of this.marked) el.classList.remove("vt-zen-path");
  this.app.workspace.rootSplit.containerEl.removeClass("vt-zen-root", "vt-zen-hide-tabs");
  this.app.workspace.requestResize();
 }
}
function parseTabBundles(value: unknown): TabBundleData[] {
 if (!Array.isArray(value)) return [];
 const bundles: TabBundleData[] = [];
 for (const item of value as Partial<TabBundleData>[]) {
  if (!item || typeof item.id !== "string" || !Array.isArray(item.leaves)) continue;
  const leaves = item.leaves.filter((id: unknown): id is string => typeof id === "string");
  if (!leaves.length) continue;
  bundles.push({ id: item.id, name: typeof item.name === "string" ? item.name : "", color: isBundleColor(item.color) ? item.color : "blue", collapsed: item.collapsed === true, leaves });
 }
 return bundles;
}
// 색 고르기 칸은 실제 색 값이 필요하다. 테마 강조색을 쓰는 중(빈 값)일 때는 옵시디언 기본 강조색을 보여 준다.
const DEFAULT_PICKER_COLOR = "#7f6df2";
class FocusSettings extends PluginSettingTab {
 declare plugin: FoldingZenPlugin;
 display() {
  this.containerEl.empty();
  new Setting(this.containerEl).setName("Folding · Zen").setHeading();
  new Setting(this.containerEl).setName("Folding Tab Group Mode").setDesc("그룹을 세로 막대로 접거나 펼칩니다. 탭 목록 메뉴에서도 전환할 수 있습니다.").addToggle(toggle => toggle.setValue(this.plugin.folding?.enabled ?? false).setDisabled(!this.plugin.folding).onChange(value => this.plugin.folding?.setEnabled(value)));
  new Setting(this.containerEl).setName("탭 그룹 접기·펼치기 애니메이션").setDesc("끄면 너비가 즉시 바뀝니다. 접힌 내용의 화면 계산 제외는 계속 적용됩니다.").addToggle(toggle => toggle.setValue(this.plugin.settings.foldingAnimation).onChange(async value => { this.plugin.settings.foldingAnimation = value; this.plugin.folding?.setAnimationEnabled(value); await this.plugin.saveSettings(); }));
  new Setting(this.containerEl).setName("Zen 모드").setDesc("현재 문서 그룹만 표시합니다. 끄면 기존 그룹 배치로 돌아갑니다.").addToggle(toggle => toggle.setValue(this.plugin.settings.zenMode).onChange(async value => { if (value !== this.plugin.settings.zenMode) await this.plugin.toggleZen(); }));
  new Setting(this.containerEl).setName("Zen 모드에서 비활성 탭 숨기기").addToggle(toggle => toggle.setValue(this.plugin.settings.showActiveTabsInZenMode).onChange(async value => { this.plugin.settings.showActiveTabsInZenMode = value; this.plugin.updateZen(); await this.plugin.saveSettings(); }));
  new Setting(this.containerEl).setName("탭 열기").setHeading();
  new Setting(this.containerEl).setName("항상 새 탭으로 열기").setDesc(Platform.isDesktop
   ? "파일을 열 때 지금 탭을 바꾸지 않고 새 탭으로 엽니다. 이미 열린 문서는 그 탭으로 이동합니다. Alt+W/A/S/D를 누른 채 클릭하면 그 방향(위/왼쪽/아래/오른쪽)에 새 그룹을 만들어 엽니다."
   : "데스크톱 전용 기능입니다.").addToggle(toggle => toggle.setValue(this.plugin.settings.alwaysOpenInNewTab).setDisabled(!Platform.isDesktop).onChange(async value => { this.plugin.settings.alwaysOpenInNewTab = value; await this.plugin.saveSettings(); }));
  const webTabHeading = new Setting(this.containerEl).setName("web tab").setHeading();
  setIcon(webTabHeading.nameEl.createSpan({ cls: "vt-web-tab-setting-icon" }), WEB_TAB_ICON);
  new Setting(this.containerEl).setName("web tab 사용").setDesc(Platform.isDesktop
   ? "웹페이지를 web tab으로 지정한 그룹에 모읍니다. 그룹 메뉴(접힌 막대 우클릭, 탭 줄 ∨ 메뉴)에서 'web tab으로 지정'을 누르세요. 여러 그룹을 지정하면 열 때 고르는 창이 뜹니다."
   : "데스크톱 전용 기능입니다.").addToggle(toggle => toggle.setValue(this.plugin.settings.webTabEnabled).setDisabled(!this.plugin.webTab).onChange(async value => { await this.plugin.webTab?.setEnabled(value); }));
  let colorPicker: ColorComponent | undefined;
  new Setting(this.containerEl).setName("web tab 막대 색").setDesc(Platform.isDesktop
   ? "web tab 그룹의 접힌 막대와 'web tab' 표시 색입니다. 되돌리기 버튼을 누르면 테마 강조색으로 돌아갑니다."
   : "데스크톱 전용 기능입니다.")
   .addColorPicker(picker => { colorPicker = picker; picker.setValue(this.plugin.settings.webTabColor || DEFAULT_PICKER_COLOR).setDisabled(!this.plugin.webTab).onChange(async value => { await this.plugin.webTab?.setColor(value); }); })
   .addExtraButton(button => button.setIcon("rotate-ccw").setTooltip("테마 강조색으로 되돌리기").setDisabled(!this.plugin.webTab).onClick(async () => {
    // 칸에는 기본 색을 보여 주고, 저장은 빈 값(테마 강조색)으로 한다. setValue가 onChange를 부르더라도 마지막에 빈 값이 남도록 이 순서로 둔다.
    colorPicker?.setValue(DEFAULT_PICKER_COLOR);
    await this.plugin.webTab?.setColor("");
   }));
  displaySiteSettings(this.containerEl, this.plugin.siteCommands);
 }
}
