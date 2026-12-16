import { test } from "node:test";
import assert from "node:assert/strict";
import { transformSync } from "esbuild";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../src/services/SiteLayout.ts", import.meta.url), "utf8");
const code = transformSync(source, { loader: "ts", format: "esm" }).code;
const { parseSites, normalizeUrl, sameUrl, showsSite, isUsable, initialOf, initialColor, faviconCandidates, moveItem } = await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);

test("예전 data.json(사이트 없음)은 빈 목록", () => {
  assert.deepEqual(parseSites(undefined), []);
  assert.deepEqual(parseSites("x"), []);
});
test("빠진 값은 기본값으로 채우고 이상한 항목·겹친 id는 버린다", () => {
  assert.deepEqual(parseSites([{ id: "a", name: "A" }, { name: "no id" }, null, { id: "a", name: "dup" }, { id: "b", url: "https://b.com", ribbon: true, favicon: "javascript:x" }]), [
    { id: "a", name: "A", url: "", ribbon: false, favicon: "", landing: "" },
    { id: "b", name: "", url: "https://b.com", ribbon: true, favicon: "", landing: "" },
  ]);
});
test("주소 앞부분이 없으면 https://를 붙인다", () => {
  assert.equal(normalizeUrl("example.com"), "https://example.com/");
  assert.equal(normalizeUrl(" https://a.com/x?y=1 "), "https://a.com/x?y=1");
  assert.equal(normalizeUrl("localhost:3000"), "https://localhost:3000/");
  assert.equal(normalizeUrl("http://a.com"), "http://a.com/");
  assert.equal(normalizeUrl("localhost:3000?a=1"), "https://localhost:3000/?a=1");
  assert.equal(normalizeUrl("example.com:8080#x"), "https://example.com:8080/#x");
});
test("열 수 없는 주소는 null", () => {
  assert.equal(normalizeUrl(""), null);
  assert.equal(normalizeUrl("javascript:alert(1)"), null);
  assert.equal(normalizeUrl("file:///c:/x"), null);
  assert.equal(normalizeUrl("https://"), null);
});
test("주소가 똑같을 때만 같은 탭으로 본다", () => {
  assert.equal(sameUrl("chatgpt.com", "https://chatgpt.com/"), true);
  assert.equal(sameUrl("https://chatgpt.com", "https://chatgpt.com/c/123"), false);
  assert.equal(sameUrl("https://a.com", undefined), false);
  assert.equal(sameUrl("https://a.com", "about:blank"), false);
});
test("사이트가 넘겨 준 주소도 같은 사이트로 본다", () => {
  const site = { url: "naver.com", landing: "https://www.naver.com/" };
  assert.equal(showsSite(site, "https://www.naver.com/"), true);
  assert.equal(showsSite(site, "https://naver.com/"), true);
  assert.equal(showsSite(site, "https://www.naver.com/news"), false);
  assert.equal(showsSite({ url: "naver.com", landing: "" }, "https://www.naver.com/"), false);
});
test("저장된 넘어간 주소는 열 수 있는 주소만 읽는다", () => {
  assert.equal(parseSites([{ id: "a", landing: "www.naver.com" }])[0].landing, "https://www.naver.com/");
  assert.equal(parseSites([{ id: "a", landing: "javascript:x" }])[0].landing, "");
});
test("이름과 주소가 다 있어야 명령을 만든다", () => {
  assert.equal(isUsable({ name: "A", url: "a.com" }), true);
  assert.equal(isUsable({ name: " ", url: "a.com" }), false);
  assert.equal(isUsable({ name: "A", url: "javascript:x" }), false);
});
test("첫 글자와 색", () => {
  assert.equal(initialOf("chatGPT"), "C");
  assert.equal(initialOf("  네이버"), "네");
  assert.equal(initialOf(""), "?");
  assert.equal(initialColor("네이버"), initialColor("네이버"));
});
test("로고 후보: 32px 가까운 아이콘 먼저, 마지막에 /favicon.ico", () => {
  const html = `<link rel="apple-touch-icon" href="/apple.png"><link rel="icon" sizes="192x192" href="/big.png"><link href='/s.png?v=1&amp;x=2' rel="icon" sizes="32x32">`;
  assert.deepEqual(faviconCandidates(html, "https://a.com/page"), ["https://a.com/s.png?v=1&x=2", "https://a.com/big.png", "https://a.com/apple.png", "https://a.com/favicon.ico"]);
  assert.deepEqual(faviconCandidates("", "https://a.com/"), ["https://a.com/favicon.ico"]);
  assert.deepEqual(faviconCandidates(`<link rel="stylesheet" href="/x.css">`, "https://a.com/"), ["https://a.com/favicon.ico"]);
});
test("끌어서 순서 바꾸기", () => {
  assert.deepEqual(moveItem(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);
  assert.deepEqual(moveItem(["a", "b"], 0, 5), ["a", "b"]);
});
