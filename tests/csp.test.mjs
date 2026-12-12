import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CSP_SCRIPT = path.join(ROOT, "scripts", "csp.mjs");
const { analyse } = await import(pathToFileURL(CSP_SCRIPT).href);

const h = (s) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;
const CSP_LINE =
  "  Content-Security-Policy: default-src 'self'; script-src 'self' __SCRIPT_HASHES__; style-src 'self' __STYLE_HASHES__; object-src 'none'";
const GOOD_HEADERS = `# comment mentioning __SCRIPT_HASHES__ and __STYLE_HASHES__\n/*\n${CSP_LINE}\n  X-Content-Type-Options: nosniff\n`;

function fixture(html, headers = GOOD_HEADERS, name = "dist") {
  const base = mkdtempSync(path.join(tmpdir(), "csp-test-"));
  const dist = path.join(base, name);
  mkdirSync(dist, { recursive: true });
  for (const [f, body] of Object.entries(typeof html === "string" ? { "index.html": html } : html)) {
    mkdirSync(path.dirname(path.join(dist, f)), { recursive: true });
    writeFileSync(path.join(dist, f), body);
  }
  if (headers !== null) writeFileSync(path.join(dist, "_headers"), headers);
  return { base, dist };
}
const run = (dist) => spawnSync(process.execPath, [CSP_SCRIPT, dist], { encoding: "utf8" });

test("analyse hashes inline scripts and styles (sha256, base64)", async () => {
  const { dist, base } = fixture(`<html><script>var a=1;</script><style>p{color:red}</style></html>`);
  const r = await analyse(dist);
  assert.deepEqual(r.scripts, [h("var a=1;")]);
  assert.deepEqual(r.styles, [h("p{color:red}")]);
  assert.deepEqual(r.problems, []);
  rmSync(base, { recursive: true });
});

test("analyse skips src= scripts and JSON data blocks", async () => {
  const html = `<script src="/a.js"></script><script type="module" src='/b.js'></script>
<script type="application/ld+json">{"a":1}</script><script type="application/json">{"b":2}</script><script>ok()</script>`;
  const { dist, base } = fixture(html);
  const r = await analyse(dist);
  assert.deepEqual(r.scripts, [h("ok()")]);
  rmSync(base, { recursive: true });
});

test("analyse dedupes identical inline bodies and recurses into subdirectories", async () => {
  const { dist, base } = fixture({ "index.html": "<script>x()</script>", "a/b/page.html": "<script>x()</script><script>y()</script>" });
  const r = await analyse(dist);
  assert.deepEqual(r.scripts, [h("x()"), h("y()")].sort());
  rmSync(base, { recursive: true });
});

test("analyse flags inline event handlers and style attributes", async () => {
  const { dist, base } = fixture(`<button onclick="x()">a</button><div style="color:red">b</div><p ONMOUSEOVER = "y()">c</p>`);
  const r = await analyse(dist);
  assert.equal(r.problems.filter((p) => /inline event handler/.test(p)).length, 2);
  assert.ok(r.problems.some((p) => /onclick/.test(p)));
  assert.ok(r.problems.some((p) => /style=""/.test(p)));
  rmSync(base, { recursive: true });
});

test("analyse does not flag handler/style text inside script or style bodies", async () => {
  const html = `<script>el.setAttribute("onclick", "x"); var s = '<div style="a">'; a.onclick = 1</script><style>/* style="x" onclick=1 */ p{}</style><p>ok</p>`;
  const { dist, base } = fixture(html);
  const r = await analyse(dist);
  assert.deepEqual(r.problems, []);
  rmSync(base, { recursive: true });
});

test("analyse does not flag attributes merely containing 'style' or 'on' text (data-style, content)", async () => {
  const { dist, base } = fixture(`<div data-style="x" class="one">text onclick=1 in prose</div>`);
  const r = await analyse(dist);
  // data-style has no whitespace directly before 'style', so must not match.
  assert.equal(r.problems.some((p) => /style=""/.test(p)), false);
  rmSync(base, { recursive: true });
});

test("CLI fills CSP line, keeps comments untouched, other headers intact", () => {
  const { dist, base } = fixture(`<script>a()</script><script>b()</script><style>p{}</style>`);
  const r = run(dist);
  assert.equal(r.status, 0, r.stderr);
  const out = readFileSync(path.join(dist, "_headers"), "utf8");
  const lines = out.split("\n");
  assert.equal(lines[0], "# comment mentioning __SCRIPT_HASHES__ and __STYLE_HASHES__");
  const csp = lines.find((l) => l.includes("Content-Security-Policy:"));
  for (const hash of [h("a()"), h("b()"), h("p{}")]) assert.ok(csp.includes(hash), `missing ${hash}`);
  assert.doesNotMatch(csp, /__[A-Z_]+__/);
  assert.doesNotMatch(csp, / ;/);
  assert.ok(out.includes("X-Content-Type-Options: nosniff"));
  rmSync(base, { recursive: true });
});

test("CLI with no inline scripts/styles still produces a valid line (no ' ;')", () => {
  const { dist, base } = fixture(`<p>static</p>`);
  const r = run(dist);
  assert.equal(r.status, 0, r.stderr);
  const csp = readFileSync(path.join(dist, "_headers"), "utf8").split("\n").find((l) => l.includes("Content-Security-Policy:"));
  assert.match(csp, /script-src 'self'; style-src 'self'; /);
  rmSync(base, { recursive: true });
});

test("CLI fails when placeholders are missing, and leaves _headers unmodified", () => {
  const headers = "/*\n  Content-Security-Policy: default-src 'self'\n";
  const { dist, base } = fixture("<p>x</p>", headers);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /expected one Content-Security-Policy line/);
  assert.equal(readFileSync(path.join(dist, "_headers"), "utf8"), headers);
  rmSync(base, { recursive: true });
});

test("CLI fails when only one of the two placeholders is present", () => {
  const headers = "/*\n  Content-Security-Policy: script-src 'self' __SCRIPT_HASHES__\n";
  const { dist, base } = fixture("<p>x</p>", headers);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /expected one Content-Security-Policy line/);
  rmSync(base, { recursive: true });
});

test("CLI fails when only comment lines carry the placeholders", () => {
  const headers = "# Content-Security-Policy: __SCRIPT_HASHES__ __STYLE_HASHES__\n/*\n  X-Frame-Options: DENY\n";
  const { dist, base } = fixture("<p>x</p>", headers);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /expected one Content-Security-Policy line/);
  rmSync(base, { recursive: true });
});

test("CLI fails on two CSP lines with placeholders", () => {
  const { dist, base } = fixture("<p>x</p>", `/*\n${CSP_LINE}\n/other\n${CSP_LINE}\n`);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /expected one Content-Security-Policy line/);
  rmSync(base, { recursive: true });
});

test("CLI fails on a leftover unknown placeholder in a non-comment line", () => {
  const { dist, base } = fixture("<p>x</p>", `/*\n${CSP_LINE}\n  X-Foo: __OTHER__\n`);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /expected one Content-Security-Policy line/);
  rmSync(base, { recursive: true });
});

test("CLI fails on inline handler in HTML and does not write _headers", () => {
  const { dist, base } = fixture(`<a onclick="x()">a</a>`);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /inline event handler ".*onclick/);
  assert.equal(readFileSync(path.join(dist, "_headers"), "utf8"), GOOD_HEADERS);
  rmSync(base, { recursive: true });
});

test("CLI fails on style attribute in HTML", () => {
  const { dist, base } = fixture(`<div style="color:red">a</div>`);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /style="" attribute/);
  rmSync(base, { recursive: true });
});

test("CLI fails (nonzero) when _headers is missing", () => {
  const { dist, base } = fixture("<p>x</p>", null);
  const r = run(dist);
  assert.notEqual(r.status, 0);
  rmSync(base, { recursive: true });
});

test("CLI still runs when invoked through a symlinked path containing a space and '#'", () => {
  const base = mkdtempSync(path.join(tmpdir(), "csp-link-"));
  const real = path.join(base, "real");
  mkdirSync(real);
  copyFileSync(CSP_SCRIPT, path.join(real, "csp.mjs"));
  const link = path.join(base, "dir with #space");
  symlinkSync(real, link);
  const { dist, base: b2 } = fixture(`<script>z()</script>`);
  const r = spawnSync(process.execPath, [path.join(link, "csp.mjs"), dist], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /CSP: 1 inline script hash/);
  assert.ok(readFileSync(path.join(dist, "_headers"), "utf8").includes(h("z()")));
  rmSync(base, { recursive: true });
  rmSync(b2, { recursive: true });
});

test("importing the module does not run main()", () => {
  const { dist, base } = fixture(`<p>x</p>`);
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(pathToFileURL(CSP_SCRIPT).href)})`], {
    encoding: "utf8",
    cwd: dist,
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(readFileSync(path.join(dist, "_headers"), "utf8"), GOOD_HEADERS);
  rmSync(base, { recursive: true });
});
