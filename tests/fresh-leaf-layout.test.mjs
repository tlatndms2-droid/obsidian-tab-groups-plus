import { test } from "node:test";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/services/FreshLeafLayout.ts", import.meta.url), "utf8");
const code = transformSync(source, { loader: "ts", format: "esm" }).code;
const { tabToReshow } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
// 캔버스 링크 버그: [캔버스, 새 탭, 노트]에서 새 탭이 선택된 채 닫히면 노트가 아니라 캔버스를 다시 보여야 한다.
test("discarding the selected fresh tab reshows the tab shown before it", () => {
  assert.equal(tabToReshow(["canvas", "fresh", "note"], 1, "fresh", "canvas"), "canvas");
});
test("fresh tab that is not shown leaves selection alone", () => {
  assert.equal(tabToReshow(["canvas", "fresh", "note"], 0, "fresh", "canvas"), undefined);
});
test("no previous tab (new group) leaves selection alone", () => {
  assert.equal(tabToReshow(["fresh"], 0, "fresh", undefined), undefined);
});
test("previous tab already closed leaves selection alone", () => {
  assert.equal(tabToReshow(["fresh", "note"], 0, "fresh", "canvas"), undefined);
});
test("previous equal to the discarded tab is ignored", () => {
  assert.equal(tabToReshow(["a", "fresh"], 1, "fresh", "fresh"), undefined);
});
