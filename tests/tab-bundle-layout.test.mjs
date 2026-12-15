import { test } from "node:test";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/services/TabBundleLayout.ts", import.meta.url), "utf8");
const code = transformSync(source, { loader: "ts", format: "esm" }).code;
const { contiguousOrder, nearestOutside, homeGroup, nextBundleColor, gatherOrder, placeAfter, rangeBetween } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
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
