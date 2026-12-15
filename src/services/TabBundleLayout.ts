/*
 * 크롬식 탭 묶음의 순서 계산. 옵시디언 객체 없이 탭 id 목록만 다뤄서 테스트할 수 있게 따로 둔다.
 */

/** 크롬과 같은 9가지 색. 순서는 크롬의 색 고르기 순서다. */
export const BUNDLE_COLORS = ["grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"] as const;
export type BundleColor = typeof BUNDLE_COLORS[number];

export function isBundleColor(value: unknown): value is BundleColor {
	return typeof value === "string" && (BUNDLE_COLORS as readonly string[]).includes(value);
}

/** 새 묶음 색: 아직 안 쓴 첫 색. 모두 쓰고 있으면 묶음 수에 맞춰 돌아가며 고른다. */
export function nextBundleColor(used: readonly string[]): BundleColor {
	return BUNDLE_COLORS.find(color => !used.includes(color)) ?? BUNDLE_COLORS[used.length % BUNDLE_COLORS.length]!;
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

/** 묶음을 접을 때 옮겨 갈 탭: 크롬처럼 묶음 뒤의 첫 탭, 없으면 묶음 앞의 가장 가까운 탭. 없으면 -1. */
export function nearestOutside(ids: readonly string[], members: ReadonlySet<string>, from: number): number {
	for (let index = from + 1; index < ids.length; index++) if (!members.has(ids[index]!)) return index;
	for (let index = from - 1; index >= 0; index--) if (!members.has(ids[index]!)) return index;
	return -1;
}

/** 묶음 탭들이 여러 그룹에 흩어졌을 때 묶음이 남을 그룹: 묶음 탭이 가장 많은 그룹, 같으면 먼저 나온 그룹. */
export function homeGroup<T>(parents: readonly T[]): T | undefined {
	const counts = new Map<T, number>();
	for (const parent of parents) counts.set(parent, (counts.get(parent) ?? 0) + 1);
	let home: T | undefined;
	for (const [parent, count] of counts) if (home === undefined || count > counts.get(home)!) home = parent;
	return home;
}
