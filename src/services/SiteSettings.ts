import { Setting, setIcon } from "obsidian";
import { SiteCommands, renderLogo } from "./SiteCommands";
import { SiteData, moveItem, normalizeUrl } from "./SiteLayout";

/*
 * 설정 › 사이트 구역 (디자인 12쪽 '사이트' 예시).
 * 줄마다 끌기 손잡이 · 로고 · 이름 · 주소 · 리본 켜기 · 지우기. 손잡이를 끌어 순서를 바꾸면 리본 순서도 바뀐다.
 */
export function displaySiteSettings(parent: HTMLElement, sites: SiteCommands | null) {
	const container = parent.createDiv({ cls: "vt-site-settings" });
	// 줄을 더하거나 지우거나 옮기면 이 구역만 다시 그린다.
	const redisplay = () => { container.empty(); drawSiteSettings(container, sites, redisplay); };
	drawSiteSettings(container, sites, redisplay);
}

function drawSiteSettings(container: HTMLElement, sites: SiteCommands | null, redisplay: () => void) {
	new Setting(container).setName("사이트").setHeading();
	if (!sites) {
		new Setting(container).setDesc("데스크톱 전용 기능입니다.");
		return;
	}
	new Setting(container).setDesc("자주 가는 사이트를 등록하면 명령 '사이트 열기: 이름'이 생기고, 리본을 켜면 왼쪽 리본에 그 사이트 로고가 놓여요. 웹 뷰어로 열리고 web tab 규칙을 따라요. 단축키는 옵시디언 설정 › 단축키에서 걸 수 있어요. 손잡이를 끌어 순서(리본 순서)를 바꿔요. 리본에서 직접 끌어 옮겨도 설정을 바꾸면 이 순서로 돌아가요.");
	const list = container.createDiv({ cls: "vt-site-list" });
	const logos = new Map<SiteData, HTMLElement>();
	sites.onFavicon = site => { const logo = logos.get(site); if (logo?.isConnected) renderLogo(logo, site); };
	let dragFrom = -1;
	sites.sites.forEach((site, index) => {
		const row = new Setting(list).setClass("vt-site-row");
		const handle = row.settingEl.createDiv({ cls: "vt-site-handle", attr: { "aria-label": "끌어서 순서 바꾸기", draggable: "true" } });
		setIcon(handle, "grip-vertical");
		row.settingEl.prepend(handle);
		const logo = row.nameEl.createSpan({ cls: "vt-site-row-logo" });
		renderLogo(logo, site);
		logos.set(site, logo);
		const status = row.descEl;
		const updateStatus = () => {
			status.setText(!site.name.trim() || !site.url.trim() ? "이름과 주소를 적으면 명령이 생겨요."
				: !normalizeUrl(site.url) ? "주소를 확인해 주세요. (http:// 또는 https:// 주소)"
				: `명령: 사이트 열기: ${site.name.trim()}`);
			status.toggleClass("mod-warning", !!site.url.trim() && !normalizeUrl(site.url));
		};
		updateStatus();
		row.addText(text => text.setPlaceholder("이름").setValue(site.name).onChange(value => {
			site.name = value;
			updateStatus();
			// 첫 글자 로고는 이름을 따른다.
			if (!site.favicon) renderLogo(logo, site);
			sites.changed();
		}));
		row.addText(text => {
			text.setPlaceholder("https://example.com").setValue(site.url).onChange(value => {
				sites.setUrl(site, value);
				renderLogo(logo, site);
				updateStatus();
			});
			text.inputEl.addClass("vt-site-url");
		});
		row.addToggle(toggle => toggle.setTooltip("리본 아이콘").setValue(site.ribbon).onChange(value => {
			site.ribbon = value;
			sites.changed(true);
		}));
		row.addExtraButton(button => button.setIcon("trash-2").setTooltip("사이트 지우기").onClick(() => {
			sites.sites.remove(site);
			sites.changed(true);
			redisplay();
		}));
		handle.addEventListener("dragstart", event => {
			dragFrom = index;
			event.dataTransfer?.setData("text/plain", String(index));
			if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
			row.settingEl.addClass("is-dragging");
		});
		handle.addEventListener("dragend", () => { dragFrom = -1; row.settingEl.removeClass("is-dragging"); });
		row.settingEl.addEventListener("dragover", event => {
			if (dragFrom < 0) return;
			event.preventDefault();
			row.settingEl.addClass("is-drop-target");
		});
		row.settingEl.addEventListener("dragleave", () => row.settingEl.removeClass("is-drop-target"));
		row.settingEl.addEventListener("drop", event => {
			row.settingEl.removeClass("is-drop-target");
			if (dragFrom < 0 || dragFrom === index) return;
			event.preventDefault();
			const next = moveItem(sites.sites, dragFrom, index);
			sites.sites.splice(0, sites.sites.length, ...next);
			dragFrom = -1;
			sites.changed(true);
			redisplay();
		});
	});
	new Setting(container).addButton(button => button.setButtonText("+ 사이트 추가").onClick(() => {
		sites.sites.push({ id: newSiteId(sites.sites), name: "", url: "", ribbon: false, favicon: "", landing: "" });
		sites.changed(true);
		redisplay();
	}));
}

/** 사이트 id: 명령 id에 쓰이므로 한 번 정하면 바꾸지 않는다. */
function newSiteId(existing: SiteData[]) {
	let id = "";
	do id = Math.random().toString(36).slice(2, 10);
	while (!id || existing.some(site => site.id === id));
	return id;
}
