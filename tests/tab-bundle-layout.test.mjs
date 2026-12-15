import { test } from "node:test";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/services/TabBundleLayout.ts", import.meta.url), "utf8");
const code = transformSync(source, { loader: "ts", format: "esm" }).code;
const { contiguousOrder, nearestOutside, homeGroup, nextBundleColor } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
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
});
test("새 묶음 색은 안 쓴 첫 색", () => {
  assert.equal(nextBundleColor([]), "grey");
  assert.equal(nextBundleColor(["grey", "blue"]), "red");
});
