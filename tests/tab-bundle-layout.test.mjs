import { test } from "node:test";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/services/TabBundleLayout.ts", import.meta.url), "utf8");
const code = transformSync(source, { loader: "ts", format: "esm" }).code;
const { contiguousOrder, nearestOutside, homeGroup, nextBundleColor, gatherOrder, placeAfter, rangeBetween, bundleAfterDrop, moveRunTo } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
const set = (...ids) => new Set(ids);
test("붙어 있는 묶음은 순서를 바꾸지 않는다", () => {
  assert.equal(contiguousOrder(["x", "a", "b", "y"], set("a", "b")), null);
});
test("묶음 밖으로 끌어낸 탭은 묶음 끝으로 돌아온다", () => {
  assert.deepEqual(contiguousOrder(["a", "c", "x", "b"], set("a", "b", "c"), "a"), ["a", "c", "b", "x"]);
});
test("묶음 사이에 들어온 다른 탭은 묶음 뒤로 밀린다", () => {
  assert.deepEqual(contiguousOrder(["a", "x", "b", "y"], set("a", "b"), "a"), ["a", "b", "x", "y"]);
});
test("기준 탭이 없으면 가장 긴 덩어리 자리에 모은다", () => {
  assert.deepEqual(contiguousOrder(["a", "x", "y", "b", "c"], set("a", "b", "c")), ["x", "y", "a", "b", "c"]);
});
test("접을 때는 묶음 뒤 첫 탭, 없으면 앞 탭", () => {
  assert.equal(nearestOutside(["x", "a", "b", "y"], set("a", "b"), 1), 3);
  assert.equal(nearestOutside(["x", "a", "b"], set("a", "b"), 2), 0);
  assert.equal(nearestOutside(["a", "b"], set("a", "b"), 0), -1);
});
test("흩어진 묶음은 탭이 가장 많은 그룹에 남는다", () => {
  assert.equal(homeGroup(["G1", "G2", "G2"]), "G2");
  assert.equal(homeGroup(["G1", "G2"]), "G1");
  assert.equal(homeGroup([]), undefined);
  // 수가 같으면 기준 탭의 그룹(preferred)에 남는다. 더 많은 쪽이 있으면 그쪽.
  assert.equal(homeGroup(["G1", "G2"], "G2"), "G2");
  assert.equal(homeGroup(["G1", "G1", "G2"], "G2"), "G1");
});
test("새 묶음 색: 크롬 순서(파랑부터)에서 가장 적게 쓴 첫 색", () => {
  assert.equal(nextBundleColor([]), "blue");
  assert.equal(nextBundleColor(["blue", "purple"]), "pink");
  assert.equal(nextBundleColor(["purple"]), "blue");
  const all = ["blue", "purple", "pink", "red", "orange", "yellow", "green", "cyan", "grey"];
  assert.equal(nextBundleColor([...all, "blue", "pink"]), "purple");
});
test("접을 때 다른 접힌 묶음의 탭은 건너뛴다", () => {
  assert.equal(nearestOutside(["a", "b", "h1", "h2", "y"], set("a", "b"), 1, set("h1", "h2")), 4);
  assert.equal(nearestOutside(["x", "h1", "a"], set("a"), 2, set("h1")), 0);
  assert.equal(nearestOutside(["h1", "a"], set("a"), 1, set("h1")), -1);
});
test("떨어진 탭을 묶으면 고른 탭 중 맨 앞 탭 자리로 모은다", () => {
  assert.deepEqual(gatherOrder(["x", "a", "y", "b", "z", "c"], set("a", "b", "c")), ["x", "a", "b", "c", "y", "z"]);
  assert.deepEqual(gatherOrder(["a", "b"], set("a", "b")), ["a", "b"]);
});
test("탭을 다른 탭 바로 뒤로, 기준이 없으면 맨 끝으로 옮긴다", () => {
  assert.deepEqual(placeAfter(["a", "b", "c", "n"], ["n"], "a"), ["a", "n", "b", "c"]);
  assert.deepEqual(placeAfter(["a", "n", "b"], ["n"]), ["a", "b", "n"]);
  assert.deepEqual(placeAfter(["x", "a", "y", "b"], ["x", "y"], "b"), ["a", "b", "x", "y"]);
});
test("Shift+클릭 범위는 기준 탭부터 클릭한 탭까지", () => {
  assert.deepEqual(rangeBetween(["a", "b", "c", "d"], "b", "d"), ["b", "c", "d"]);
  assert.deepEqual(rangeBetween(["a", "b", "c", "d"], "c", "a"), ["a", "b", "c"]);
  assert.deepEqual(rangeBetween(["a", "b"], "z", "b"), ["b"]);
});
const groups = { a1: "A", a2: "A", a3: "A", b1: "B", b2: "B" };
const groupOf = id => groups[id];
test("끌어 놓은 탭: 양옆이 같은 묶음이면 그 묶음에 들어간다", () => {
	assert.equal(bundleAfterDrop(["a1", "x", "a2", "a3"], 1, groupOf), "A");
	assert.equal(bundleAfterDrop(["x", "a1", "a2"], 0, groupOf), undefined);
	assert.equal(bundleAfterDrop(["a1", "a2", "x"], 2, groupOf), undefined);
});
test("끌어 놓은 묶음 탭: 묶음 옆이면 남고 떨어지면 빠진다", () => {
	assert.equal(bundleAfterDrop(["a2", "a1", "a3", "y"], 0, groupOf, "A", 3), "A");
	assert.equal(bundleAfterDrop(["a2", "a3", "a1", "y"], 2, groupOf, "A", 3), "A");
	assert.equal(bundleAfterDrop(["a2", "a3", "y", "a1"], 3, groupOf, "A", 3), undefined);
	assert.equal(bundleAfterDrop(["b1", "a1", "b2"], 1, groupOf, "A", 3), "B");
});
test("탭 하나뿐인 묶음은 탭을 따라간다", () => {
	assert.equal(bundleAfterDrop(["y", "a1", "z"], 1, groupOf, "A", 1), "A");
});
test("묶음 통째로 옮기기: 놓은 자리에 순서대로 들어간다", () => {
	assert.deepEqual(moveRunTo(["a1", "a2", "x", "y"], ["a1", "a2"], 4, groupOf), ["x", "y", "a1", "a2"]);
	assert.deepEqual(moveRunTo(["x", "y", "a1", "a2"], ["a1", "a2"], 0, groupOf), ["a1", "a2", "x", "y"]);
	assert.deepEqual(moveRunTo(["x", "a1", "a2", "y"], ["a1", "a2"], 2, groupOf), ["x", "a1", "a2", "y"]);
});
test("묶음 통째로 옮기기: 다른 묶음 한가운데면 그 묶음 뒤로", () => {
	assert.deepEqual(moveRunTo(["a1", "a2", "b1", "b2", "x"], ["a1", "a2"], 3, groupOf), ["b1", "b2", "a1", "a2", "x"]);
	assert.deepEqual(moveRunTo(["x", "b1", "b2"], ["a1", "a2"], 2, groupOf), ["x", "b1", "b2", "a1", "a2"]);
});
test("고른 탭 닫기: 고른 탭만 닫고, 다른 탭들 닫기는 고르지 않은 탭만 닫는다. 고정 탭은 둘 다 건너뛴다", async () => {
  const { selectedCloseTargets } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  const pinned = set("p1", "p2");
  const row = ["p1", "a", "p2", "b", "c", "d"];
  assert.deepEqual(selectedCloseTargets(row, set("a", "p2", "c"), id => pinned.has(id)), { close: ["a", "c"], others: ["b", "d"] });
  assert.deepEqual(selectedCloseTargets(["p1", "p2"], set("p1", "p2"), id => pinned.has(id)), { close: [], others: [] });
});
test("닫은 묶음 목록: 새 것이 맨 앞, 같은 묶음은 한 번만, 최대 개수까지", async () => {
  const { rememberClosedBundle } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  const entry = (id, closedAt = 0) => ({ id, name: id, color: "blue", closedAt, tabs: [{ type: "markdown", state: { file: `${id}.md` } }] });
  assert.deepEqual(rememberClosedBundle([entry("a"), entry("b")], entry("c")).map(o => o.id), ["c", "a", "b"]);
  assert.deepEqual(rememberClosedBundle([entry("a"), entry("b")], entry("b", 5)).map(o => o.id), ["b", "a"]);
  assert.deepEqual(rememberClosedBundle([entry("a"), entry("b"), entry("c")], entry("d"), 3).map(o => o.id), ["d", "a", "b"]);
});
test("닫은 묶음 목록 읽기: 모양이 틀린 항목은 버리고 빠진 값은 기본값으로", async () => {
  const { parseClosedBundles, MAX_CLOSED_BUNDLES } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  assert.deepEqual(parseClosedBundles(undefined), []);
  assert.deepEqual(parseClosedBundles("x"), []);
  const parsed = parseClosedBundles([
    { id: "a", name: "자료", color: "red", closedAt: 3, tabs: [{ type: "markdown", state: { file: "a.md" } }] },
    { id: "b", color: "보라", tabs: [{ type: "empty", state: {} }, { type: "x" }] },
    { id: 1, tabs: [{ type: "empty" }] },
    { id: "c", tabs: [] },
    { id: "d", tabs: [{ state: {} }] },
  ]);
  assert.deepEqual(parsed, [
    { id: "a", name: "자료", color: "red", closedAt: 3, tabs: [{ type: "markdown", state: { file: "a.md" } }] },
    { id: "b", name: "", color: "blue", closedAt: 0, tabs: [{ type: "empty", state: {} }] },
  ]);
  const many = Array.from({ length: MAX_CLOSED_BUNDLES + 5 }, (_, i) => ({ id: `x${i}`, tabs: [{ type: "empty", state: {} }] }));
  assert.equal(parseClosedBundles(many).length, MAX_CLOSED_BUNDLES);
});
test("닫은 묶음 경로 고치기: 이름 바꾼 파일과 옮긴 폴더 안의 파일 경로를 새 경로로 바꾼다", async () => {
  const { renameClosedBundlePaths } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  const list = [
    { id: "a", name: "", color: "blue", closedAt: 0, tabs: [
      { type: "markdown", state: { file: "노트/b.md", mode: "source" } },
      { type: "markdown", state: { file: "노트/bb.md" } },
      { type: "webviewer", state: { url: "https://example.com" } },
    ] },
    { id: "c", name: "", color: "red", closedAt: 0, tabs: [{ type: "pdf", state: { file: "노트/b.md.pdf" } }, { type: "markdown", state: { file: "노트2/x.md" } }] },
  ];
  assert.equal(renameClosedBundlePaths(list, "노트/b.md", "노트/새이름.md"), true);
  assert.deepEqual(list[0].tabs[0].state, { file: "노트/새이름.md", mode: "source" });
  assert.equal(list[0].tabs[1].state.file, "노트/bb.md");
  assert.equal(list[1].tabs[0].state.file, "노트/b.md.pdf");
  // 폴더 이름을 바꾸면 그 안의 파일만 바뀌고, 이름이 비슷한 다른 폴더는 그대로다.
  assert.equal(renameClosedBundlePaths(list, "노트", "보관"), true);
  assert.deepEqual(list.flatMap(e => e.tabs.map(t => t.state.file ?? t.state.url)), ["보관/새이름.md", "보관/bb.md", "https://example.com", "보관/b.md.pdf", "노트2/x.md"]);
  assert.equal(renameClosedBundlePaths(list, "없는.md", "다른.md"), false);
});
