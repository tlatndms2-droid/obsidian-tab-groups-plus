/**
 * 열려고 새로 만든 탭(discarded)을 닫기 직전에, 그 그룹에서 다시 보여 줄 탭을 고른다.
 * 옵시디언 getLeaf("tab")은 새 탭을 만들면서 선택해 버린다. 그 탭을 그냥 닫으면 닫힌 자리의 옆 탭이 앞으로 나오므로,
 * 새 탭이 보이고 있었고 그 전에 보이던 탭(previous)이 그룹에 남아 있으면 그 탭을 돌려준다. 아니면 undefined(그대로 둠).
 */
export function tabToReshow<T>(children: readonly T[], current: number, discarded: T, previous: T | undefined): T | undefined {
	if (children[current] !== discarded) return undefined;
	if (previous === undefined || previous === discarded || !children.includes(previous)) return undefined;
	return previous;
}
