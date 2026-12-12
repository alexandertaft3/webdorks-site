// Page-content checks on the built dist/index.html (regex / string checks only).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(ROOT, "dist", "index.html"), "utf8");
const config = readFileSync(path.join(ROOT, "src", "site.config.ts"), "utf8");
const EMAIL = config.match(/email:\s*"([^"]+)"/)?.[1];
// Visible markup only, so text inside scripts does not count.
const markup = html.replace(/<script\b[\s\S]*?<\/script\s*>/gi, "").replace(/<style\b[\s\S]*?<\/style\s*>/gi, "");

test("site.config.ts exposes an email address", () => {
  assert.match(EMAIL ?? "", /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i);
});

test("document has lang and a title", () => {
  assert.match(html, /<html[^>]*\blang="[a-z-]+"/i);
  assert.match(html, /<title>[^<]+<\/title>/i);
});

test("exactly one h1", () => {
  assert.equal((markup.match(/<h1\b/gi) ?? []).length, 1);
});

test("skip link to #main exists and target id exists once", () => {
  assert.match(markup, /<a\b[^>]*\bhref="#main"/i);
  assert.equal((markup.match(/\bid="main"/g) ?? []).length, 1);
});

test("#motion-pause checkbox exists once, inside a label, with accessible text 'Pause animations'", () => {
  assert.equal((markup.match(/\bid="motion-pause"/g) ?? []).length, 1);
  assert.match(markup, /<input\b[^>]*\bid="motion-pause"[^>]*\btype="checkbox"|<input\b[^>]*\btype="checkbox"[^>]*\bid="motion-pause"/);
  const label = markup.match(/<label\b[^>]*>(?:(?!<\/label>)[\s\S])*\bid="motion-pause"[\s\S]*?<\/label>/i);
  assert.ok(label, "checkbox must be wrapped in a <label>");
  const text = label[0].replace(/<svg[\s\S]*?<\/svg>/gi, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  assert.equal(text, "Pause animations");
});

test("mobile <details class=\"menu\"> exists", () => {
  assert.match(markup, /<details\b[^>]*\bclass="[^"]*\bmenu\b[^"]*"/i);
});

test("mailto links exist and all use the configured address", () => {
  const links = [...markup.matchAll(/href="(mailto:[^"]*)"/gi)].map((m) => m[1]);
  assert.ok(links.length > 0, "expected at least one mailto link");
  for (const l of links) {
    const addr = decodeURIComponent(l.slice("mailto:".length).split("?")[0]);
    assert.equal(addr, EMAIL, `unexpected mailto target: ${l}`);
  }
});

test("no other email addresses appear in visible markup", () => {
  const found = new Set((markup.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []).map((s) => s.toLowerCase()));
  for (const e of found) assert.equal(e, EMAIL.toLowerCase());
});

test("mailto links do not allow header injection (no extra to/cc/bcc params)", () => {
  for (const m of markup.matchAll(/href="mailto:[^"]*"/gi)) {
    assert.doesNotMatch(m[0], /[?&](?:cc|bcc|to)=/i);
    assert.doesNotMatch(m[0], /%0[aAdD]/);
  }
});

test("target=_blank links carry rel noopener", () => {
  for (const [tag] of markup.matchAll(/<a\b[^>]*\btarget="_blank"[^>]*>/gi)) assert.match(tag, /rel="[^"]*noopener/i, tag.slice(0, 100));
});
