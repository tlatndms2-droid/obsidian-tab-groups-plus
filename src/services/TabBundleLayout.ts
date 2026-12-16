/*
 * 크롬식 탭 묶음의 순서 계산. 옵시디언 객체 없이 탭 id 목록만 다뤄서 테스트할 수 있게 따로 둔다.
 */

/** 크롬과 같은 9가지 색. 순서는 크롬의 색 고르기 창 순서이자 새 묶음 색을 고르는 순서다 (Chromium GetColorOrdering). */
export const BUNDLE_COLORS = ["blue", "purple", "pink", "red", "orange", "yellow", "green", "cyan", "grey"] as const;
export type BundleColor = typeof BUNDLE_COLORS[number];

export function isBundleColor(value: unknown): value is BundleColor {
	return typeof value === "string" && (BUNDLE_COLORS as readonly string[]).includes(value);
}

/** 새 묶음 색: 위 순서에서 가장 적게 쓴 색 중 첫 색 (Chromium GetNextColor). 처음은 파랑. */
export function nextBundleColor(used: readonly string[]): BundleColor {
	const count = (color: BundleColor) => used.filter(other => other === color).length;
	const fewest = Math.min(...BUNDLE_COLORS.map(count));
	return BUNDLE_COLORS.find(color => count(color) === fewest)!;
}

/**
 * 묶음 탭이 떨어져 있으면 한 덩어리로 모은 순서를 돌려준다. 이미 붙어 있으면 null.
 * 기준 덩어리(anchor가 들어 있는 덩어리, 없으면 가장 긴 덩어리)의 자리에, 묶음 탭을 지금 보이는 순서대로 모은다.
 * 그래서 묶음 밖으로 끌어낸 탭은 묶음으로 돌아오고, 묶음 안에서 바꾼 순서는 그대로 남는다.
 */
export function contiguousOrder(ids: readonly string[], members: ReadonlySet<string>, anchor?: string): string[] | null {
	const runs: { start: number; end: number }[] = [];
	ids.forEach((id, index) => {
		if (!members.has(id)) return;
		const last = runs[runs.length - 1];
		if (last && last.end === index - 1) last.end = index;
		else runs.push({ start: index, end: index });
	});
	if (runs.length <= 1) return null;
	const anchorIndex = anchor === undefined ? -1 : ids.indexOf(anchor);
	const base = runs.find(run => run.start <= anchorIndex && anchorIndex <= run.end)
		?? runs.reduce((best, run) => run.end - run.start > best.end - best.start ? run : best);
	const inside = ids.filter(id => members.has(id));
	const outside = ids.filter(id => !members.has(id));
	const before = ids.slice(0, base.start).filter(id => !members.has(id)).length;
	return [...outside.slice(0, before), ...inside, ...outside.slice(before)];
}

/** 고른 탭들을 그중 맨 앞 탭 자리에 탭 줄 순서대로 모은 순서 (여러 탭을 한 번에 묶을 때). */
export function gatherOrder(ids: readonly string[], targets: ReadonlySet<string>): string[] {
	const first = ids.findIndex(id => targets.has(id));
	if (first < 0) return [...ids];
	const rest = ids.filter(id => !targets.has(id));
	const before = ids.slice(0, first).filter(id => !targets.has(id)).length;
	return [...rest.slice(0, before), ...ids.filter(id => targets.has(id)), ...rest.slice(before)];
}

/** moving 탭들을 빼서 after 탭 바로 뒤에 순서대로 넣은 순서. after가 없으면 맨 끝에 넣는다. */
export function placeAfter(ids: readonly string[], moving: readonly string[], after?: string): string[] {
	const set = new Set(moving);
	const rest = ids.filter(id => !set.has(id));
	const index = after === undefined ? -1 : rest.indexOf(after);
	const at = index < 0 ? rest.length : index + 1;
	return [...rest.slice(0, at), ...moving.filter(id => ids.includes(id)), ...rest.slice(at)];
}

/** Shift+클릭 범위: 기준 탭부터 클릭한 탭까지 (둘 다 포함). 기준 탭이 없으면 클릭한 탭만. */
export function rangeBetween(ids: readonly string[], anchor: string, to: string): string[] {
	const a = ids.indexOf(anchor);
	const b = ids.indexOf(to);
	if (b < 0) return [];
	if (a < 0) return [to];
	return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/**
 * 묶음을 접을 때 옮겨 갈 탭: 크롬처럼 묶음 뒤의 첫 탭, 없으면 묶음 앞의 가장 가까운 탭. 없으면 -1.
 * skip에 든 탭(다른 접힌 묶음의 숨은 탭)은 건너뛴다.
 */
export function nearestOutside(ids: readonly string[], members: ReadonlySet<string>, from: number, skip: ReadonlySet<string> = new Set()): number {
	const usable = (id: string) => !members.has(id) && !skip.has(id);
	for (let index = from + 1; index < ids.length; index++) if (usable(ids[index]!)) return index;
	for (let index = from - 1; index >= 0; index--) if (usable(ids[index]!)) return index;
	return -1;
}

/**
 * 묶음 탭들이 여러 그룹에 흩어졌을 때 묶음이 남을 그룹: 묶음 탭이 가장 많은 그룹.
 * 같으면 preferred(묶음의 기준 탭이 있는 그룹), 그것도 아니면 먼저 나온 그룹.
 */
export function homeGroup<T>(parents: readonly T[], preferred?: T): T | undefined {
	const counts = new Map<T, number>();
	for (const parent of parents) counts.set(parent, (counts.get(parent) ?? 0) + 1);
	const most = Math.max(0, ...counts.values());
	if (preferred !== undefined && counts.get(preferred) === most) return preferred;
	let home: T | undefined;
	for (const [parent, count] of counts) if (home === undefined || count > counts.get(home)!) home = parent;
	return home;
}

/**
 * 탭 하나를 끌어 index 자리에 놓은 뒤 그 탭이 속할 묶음 (크롬 GetGroupToAssign 요약).
 * - 양옆 탭이 같은 묶음이면 그 묶음에 들어간다 (끌어 넣기).
 * - 아니면 원래 묶음 탭 바로 옆에 있을 때만 원래 묶음에 남는다. 떨어진 곳에 놓으면 빠진다 (끌어 빼기).
 * - 탭 하나뿐인 묶음은 탭을 따라 함께 옮겨 간다.
 * groupOf는 탭 id의 묶음 id(없으면 undefined), own은 원래 묶음, ownCount는 원래 묶음의 탭 수.
 */
export function bundleAfterDrop(ids: readonly string[], index: number, groupOf: (id: string) => string | undefined, own?: string, ownCount = 0): string | undefined {
	const side = (at: number) => (at >= 0 && at < ids.length ? groupOf(ids[at]!) : undefined);
	const left = side(index - 1);
	const right = side(index + 1);
	if (left !== undefined && left === right) return left;
	if (own === undefined) return undefined;
	if (left === own || right === own) return own;
	return ownCount <= 1 ? own : undefined;
}

/**
 * 묶음 탭 전체(moving)를 탭 줄의 index 자리(옮기기 전 순서 기준)로 옮긴 순서. moving에 없는 탭 id도 받는다(다른 그룹에서 오는 탭).
 * 놓을 자리가 다른 묶음 한가운데면 그 묶음 바로 뒤로 민다 (묶음끼리 섞이지 않게).
 */
export function moveRunTo(ids: readonly string[], moving: readonly string[], index: number, groupOf: (id: string) => string | undefined): string[] {
	const set = new Set(moving);
	const rest = ids.filter(id => !set.has(id));
	let at = ids.slice(0, Math.max(0, index)).filter(id => !set.has(id)).length;
	const inside = at > 0 && at < rest.length ? groupOf(rest[at - 1]!) : undefined;
	if (inside !== undefined && groupOf(rest[at]!) === inside) {
		while (at < rest.length && groupOf(rest[at]!) === inside) at++;
	}
	return [...rest.slice(0, at), ...moving, ...rest.slice(at)];
}

/**
 * 여러 탭을 고른 채 '닫기'·'다른 탭들 닫기'를 눌렀을 때 닫을 탭 (디자인 12쪽). 고정 탭은 어느 쪽에서도 닫지 않는다.
 * close = 고른 탭(탭 줄 순서), others = 같은 탭 줄에서 고르지 않은 탭.
 */
export function selectedCloseTargets<T>(row: readonly T[], selected: ReadonlySet<T>, isPinned: (item: T) => boolean): { close: T[]; others: T[] } {
	return {
		close: row.filter(item => selected.has(item) && !isPinned(item)),
		others: row.filter(item => !selected.has(item) && !isPinned(item)),
	};
}

/** 닫은 묶음에 남기는 탭 하나: 옵시디언 화면 종류와 그 상태(파일 경로·웹 주소 등). */
export type ClosedBundleTab = { type: string; state: Record<string, unknown> };
/** '묶음 닫기'로 닫은 묶음 (디자인 10쪽). 다시 열면 같은 이름·색으로 탭을 연다. */
export type ClosedBundle = { id: string; name: string; color: BundleColor; closedAt: number; tabs: ClosedBundleTab[] };
/** 닫은 묶음 목록에 남기는 최대 수 (사용자 결정, 12-16). */
export const MAX_CLOSED_BUNDLES = 20;

/** 방금 닫은 묶음을 목록 맨 앞에 넣는다. 같은 id가 있으면 그것을 빼고, 최대 수를 넘는 오래된 것은 버린다. */
export function rememberClosedBundle(list: readonly ClosedBundle[], entry: ClosedBundle, max = MAX_CLOSED_BUNDLES): ClosedBundle[] {
	return [entry, ...list.filter(other => other.id !== entry.id)].slice(0, max);
}

/**
 * 파일·폴더 이름이 바뀌면 닫은 묶음에 남긴 탭의 파일 경로도 새 경로로 바꾼다. 그래야 다시 열 때 지운 파일로 보고 빼지 않는다.
 * 목록의 항목을 그 자리에서 고친다(열려 있는 메뉴·창이 같은 항목을 가리키므로). 바꾼 것이 있으면 true.
 */
export function renameClosedBundlePaths(list: readonly ClosedBundle[], oldPath: string, newPath: string): boolean {
	let changed = false;
	for (const entry of list) {
		for (const tab of entry.tabs) {
			const file = tab.state.file;
			if (typeof file !== "string") continue;
			if (file !== oldPath && !file.startsWith(`${oldPath}/`)) continue;
			tab.state = { ...tab.state, file: newPath + file.slice(oldPath.length) };
			changed = true;
		}
	}
	return changed;
}

/** data.json의 닫은 묶음 목록을 읽는다. 예전 data.json에는 없으므로 빈 목록이 기본값이고, 모양이 맞지 않는 항목은 버린다. */
export function parseClosedBundles(value: unknown): ClosedBundle[] {
	if (!Array.isArray(value)) return [];
	const list: ClosedBundle[] = [];
	for (const item of value as Partial<ClosedBundle>[]) {
		if (!item || typeof item.id !== "string" || !Array.isArray(item.tabs)) continue;
		const tabs = (item.tabs as unknown[]).filter((tab): tab is ClosedBundleTab => {
			const t = tab as Partial<ClosedBundleTab> | null;
			return !!t && typeof t.type === "string" && !!t.state && typeof t.state === "object" && !Array.isArray(t.state);
		});
		if (!tabs.length) continue;
		list.push({
			id: item.id,
			name: typeof item.name === "string" ? item.name : "",
			color: isBundleColor(item.color) ? item.color : "blue",
			closedAt: typeof item.closedAt === "number" ? item.closedAt : 0,
			tabs,
		});
	}
	return list.slice(0, MAX_CLOSED_BUNDLES);
}
