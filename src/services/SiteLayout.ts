/*
 * 지정 사이트 명령어화에서 쓰는 순수 규칙(옵시디언 없이 시험할 수 있게 따로 둔다).
 */

/**
 * data.json에 저장하는 사이트 하나. favicon은 받아 둔 로고(data: 주소), 못 받았으면 빈 값.
 * landing은 이 기능으로 처음 열었을 때 사이트가 넘겨 준 주소(예: naver.com → www.naver.com). 없으면 빈 값.
 */
export type SiteData = { id: string; name: string; url: string; ribbon: boolean; favicon: string; landing: string };

/** 예전 data.json에는 sites가 없으므로 빈 목록이 기본값이다. 모양이 맞지 않는 항목은 버리고, 빠진 값은 기본값으로 채운다. */
export function parseSites(value: unknown): SiteData[] {
	if (!Array.isArray(value)) return [];
	const sites: SiteData[] = [];
	const ids = new Set<string>();
	for (const item of value as Partial<SiteData>[]) {
		if (!item || typeof item.id !== "string" || !item.id || ids.has(item.id)) continue;
		ids.add(item.id);
		sites.push({
			id: item.id,
			name: typeof item.name === "string" ? item.name : "",
			url: typeof item.url === "string" ? item.url : "",
			ribbon: item.ribbon === true,
			favicon: typeof item.favicon === "string" && item.favicon.startsWith("data:image/") ? item.favicon : "",
			landing: typeof item.landing === "string" ? normalizeUrl(item.landing) ?? "" : "",
		});
	}
	return sites;
}

/** 적은 주소를 열 수 있는 주소로 바꾼다. 'example.com'처럼 앞부분이 없으면 https://를 붙인다. 열 수 없으면 null. */
export function normalizeUrl(raw: string): string | null {
	const text = raw.trim();
	if (!text) return null;
	const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d+([/?#]|$)/.test(text) ? text : `https://${text}`;
	try {
		const url = new URL(withScheme);
		if (url.protocol !== "http:" && url.protocol !== "https:") return null;
		if (!url.hostname) return null;
		return url.href;
	} catch {
		return null;
	}
}

/** 탭의 주소가 등록한 주소와 똑같은지 (사용자 결정: 똑같을 때만 그 탭으로 이동). 'a.com'과 'a.com/'처럼 표기만 다른 것은 같게 본다. */
export function sameUrl(registered: string, current: string | undefined): boolean {
	if (!current) return false;
	const a = normalizeUrl(registered);
	if (!a) return false;
	try {
		return a === new URL(current).href;
	} catch {
		return false;
	}
}

/**
 * 탭이 이 사이트를 보여 주고 있는지: 등록한 주소와 똑같거나, 처음 열 때 사이트가 넘겨 준 주소와 똑같을 때 (사용자 결정 12-16).
 * 탭 안에서 다른 페이지로 옮겨 갔으면 같은 사이트로 보지 않는다.
 */
export function showsSite(site: Pick<SiteData, "url" | "landing">, current: string | undefined): boolean {
	return sameUrl(site.url, current) || (!!site.landing && sameUrl(site.landing, current));
}

/** 이름과 주소가 모두 있어야 명령·리본을 만든다. */
export function isUsable(site: SiteData) {
	return site.name.trim().length > 0 && normalizeUrl(site.url) !== null;
}

/** 로고를 못 받았을 때 보여 줄 첫 글자. 한글·영문 모두 첫 글자 하나, 영문은 대문자. */
export function initialOf(name: string) {
	const first = [...name.trim()][0] ?? "?";
	return first.toUpperCase();
}

/** 첫 글자 동그라미 색. 이름이 같으면 늘 같은 색이 나오게 이름에서 고른다. */
const INITIAL_COLORS = ["#e05c5c", "#e0884a", "#c9a227", "#4caf6a", "#2fa3a3", "#4a7fe0", "#8b6be0", "#d0609a"];
export function initialColor(name: string) {
	let hash = 0;
	for (const ch of name.trim()) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
	return INITIAL_COLORS[hash % INITIAL_COLORS.length]!;
}

/** 페이지 HTML에서 로고 주소 후보를 고른다. <link rel="icon">류가 없으면 사이트 맨 위의 /favicon.ico. */
export function faviconCandidates(html: string, pageUrl: string): string[] {
	const found: { href: string; score: number }[] = [];
	const linkRe = /<link\b[^>]*>/gi;
	for (const tag of html.match(linkRe) ?? []) {
		const rel = /\brel\s*=\s*["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase() ?? "";
		const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
		const value = href?.[1] ?? href?.[2] ?? href?.[3];
		if (!value || !/(^|\s)(icon|shortcut icon|apple-touch-icon)(\s|$)/.test(rel)) continue;
		const sizes = /\bsizes\s*=\s*["']?(\d+)/i.exec(tag)?.[1];
		// 리본 아이콘은 작으므로 32px 가까운 것을 먼저 쓴다. apple-touch-icon은 커서 뒤로 미룬다.
		const size = sizes ? Number(sizes) : 32;
		const score = Math.abs(size - 32) + (rel.includes("apple") ? 1000 : 0);
		found.push({ href: decodeEntities(value), score });
	}
	const result: string[] = [];
	for (const { href } of found.sort((a, b) => a.score - b.score)) {
		try {
			const url = new URL(href, pageUrl);
			if ((url.protocol === "http:" || url.protocol === "https:" || url.protocol === "data:") && !result.includes(url.href)) result.push(url.href);
		} catch { /* 잘못된 주소는 건너뛴다 */ }
	}
	try {
		const fallback = new URL("/favicon.ico", pageUrl).href;
		if (!result.includes(fallback)) result.push(fallback);
	} catch { /* 페이지 주소가 잘못되면 후보 없음 */ }
	return result;
}

function decodeEntities(text: string) {
	return text.replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'");
}

/** 목록에서 from 자리 항목을 to 자리로 옮긴 새 목록. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
	const next = items.slice();
	if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
	const [item] = next.splice(from, 1);
	next.splice(to, 0, item!);
	return next;
}
