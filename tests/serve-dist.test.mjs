import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVE = path.join(ROOT, "scripts", "serve-dist.mjs");

const SECRET = "OUTSIDE-DIST-SECRET-MARKER";
const HEADERS = `# c
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'sha256-AAAA'; upgrade-insecure-requests
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY

/_assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

let base;
let child;
let port;
let skipReason = null;

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port: p } = s.address();
      s.close(() => resolve(p));
    });
  });
}

// Raw request so that dot-segments and odd encodings reach the server unnormalised.
function raw(rawPath) {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: rawPath, method: "GET" }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("error", reject);
    req.end();
  });
}

before(async () => {
  try {
    port = await freePort();
  } catch (e) {
    if (e.code === "EPERM" || e.code === "EACCES") {
      skipReason = `local port binding blocked by sandbox (${e.code})`;
      return;
    }
    throw e;
  }
  base = mkdtempSync(path.join(tmpdir(), "serve-test-"));
  const dist = path.join(base, "dist");
  mkdirSync(path.join(dist, "sub"), { recursive: true });
  writeFileSync(path.join(dist, "index.html"), "<h1>HOME-PAGE</h1>");
  writeFileSync(path.join(dist, "404.html"), "<h1>NOT-FOUND-PAGE</h1>");
  writeFileSync(path.join(dist, "sub", "index.html"), "<h1>SUB-PAGE</h1>");
  writeFileSync(path.join(dist, "_headers"), HEADERS);
  // Sits next to dist (outside the served root) with a name that a prefix check ("dist" vs "dist-evil") might confuse.
  writeFileSync(path.join(base, "package.json"), SECRET);
  mkdirSync(path.join(base, "dist-evil"));
  writeFileSync(path.join(base, "dist-evil", "x.txt"), SECRET);

  child = spawn(process.execPath, [SERVE], { cwd: base, env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (d) => (stderr += d));
  await new Promise((resolve, reject) => {
    child.stdout.on("data", (d) => String(d).includes("http://127.0.0.1") && resolve());
    child.on("exit", (code) => reject(new Error(`server exited early (${code}): ${stderr}`)));
    setTimeout(() => reject(new Error(`server start timeout: ${stderr}`)), 10000);
  }).catch((e) => {
    if (/EPERM|EACCES/.test(e.message)) {
      skipReason = `local port binding blocked by sandbox: ${e.message}`;
      return;
    }
    throw e;
  });
});

after(() => {
  if (child && !child.killed) child.kill();
  if (base) rmSync(base, { recursive: true, force: true });
});

// A blocked sandbox is reported loudly rather than silently passing.
const t = (name, fn) =>
  test(name, async () => {
    if (skipReason) assert.fail(`NOT RUN: ${skipReason}`);
    await fn();
  });

t("serves index.html with 200 and html content type", async () => {
  const r = await raw("/");
  assert.equal(r.status, 200);
  assert.match(r.body, /HOME-PAGE/);
  assert.equal(r.headers["content-type"], "text/html; charset=utf-8");
});

t("applies production headers from dist/_headers global block", async () => {
  const r = await raw("/");
  assert.equal(r.headers["x-frame-options"], "DENY");
  assert.equal(r.headers["x-content-type-options"], "nosniff");
  assert.match(r.headers["content-security-policy"], /sha256-AAAA/);
});

t("omits HSTS and upgrade-insecure-requests", async () => {
  const r = await raw("/");
  assert.equal(r.headers["strict-transport-security"], undefined);
  assert.doesNotMatch(r.headers["content-security-policy"], /upgrade-insecure-requests/);
  assert.match(r.headers["content-security-policy"], /^default-src 'self'; script-src 'self' 'sha256-AAAA'$/);
});

t("does not apply path-scoped header blocks globally", async () => {
  const r = await raw("/");
  assert.equal(r.headers["cache-control"], undefined);
});

t("serves directory index (with and without trailing slash)", async () => {
  assert.match((await raw("/sub/")).body, /SUB-PAGE/);
  assert.match((await raw("/sub")).body, /SUB-PAGE/);
});

t("unknown path returns 404 with 404.html and security headers", async () => {
  const r = await raw("/nope/missing");
  assert.equal(r.status, 404);
  assert.match(r.body, /NOT-FOUND-PAGE/);
  assert.equal(r.headers["x-content-type-options"], "nosniff");
});

for (const p of [
  "/../package.json",
  "/%2e%2e/package.json",
  "/..%2fpackage.json",
  "/%2e%2e%2fpackage.json",
  "/sub/../../package.json",
  "/%2e%2e/dist-evil/x.txt",
  "/..%5cpackage.json",
  "/%252e%252e/package.json",
  "/..%00/package.json",
]) {
  t(`path traversal ${p} never leaks outside dist`, async () => {
    const r = await raw(p);
    assert.ok([403, 404, 400, 500].includes(r.status), `unexpected status ${r.status}`);
    assert.doesNotMatch(r.body, new RegExp(SECRET));
    assert.notEqual(r.status, 200, "must not return 200 for an outside path");
  });
}

t("malformed percent-encoding fails closed without leaking internals", async () => {
  const r = await raw("/%E0%A4%A");
  assert.equal(r.status, 500);
  assert.equal(r.body, "Error");
  assert.doesNotMatch(r.body, /URIError|at |node_modules/);
});

t("explicit 403 for traversal that resolves outside root has generic body", async () => {
  const r = await raw("/%2e%2e/package.json");
  if (r.status === 403) assert.equal(r.body, "Forbidden");
  assert.doesNotMatch(r.body, /Error:|\n\s+at /);
});

test("source binds to 127.0.0.1 only (static check)", async () => {
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(SERVE, "utf8"), /\.listen\(PORT, "127\.0\.0\.1"/);
});

test("serve-dist exits non-zero when dist/_headers is missing", async () => {
  const empty = mkdtempSync(path.join(tmpdir(), "serve-empty-"));
  const r = await new Promise((resolve) => {
    const c = spawn(process.execPath, [SERVE], { cwd: empty, env: { ...process.env, PORT: "0" }, stdio: ["ignore", "pipe", "pipe"] });
    let err = "";
    c.stderr.on("data", (d) => (err += d));
    c.on("exit", (code) => resolve({ code, err }));
  });
  rmSync(empty, { recursive: true, force: true });
  assert.notEqual(r.code, 0);
});
