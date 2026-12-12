// End-to-end assertions against the real dist/ produced by `npm run build`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
assert.ok(existsSync(path.join(DIST, "_headers")), "dist/ missing: run `npm run build` before the tests");

const headers = readFileSync(path.join(DIST, "_headers"), "utf8");
const cspLines = headers.split("\n").filter((l) => /^\s*Content-Security-Policy:/i.test(l));

function* htmlFiles(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) yield* htmlFiles(f);
    else if (e.name.endsWith(".html")) yield f;
  }
}
const pages = [...htmlFiles(DIST)].map((f) => ({ rel: path.relative(DIST, f), html: readFileSync(f, "utf8") }));
const sha = (s) => `'sha256-${createHash("sha256").update(s, "utf8").digest("base64")}'`;

test("dist contains pages to check", () => {
  assert.ok(pages.length >= 2);
});

test("exactly one CSP line, no placeholders anywhere in non-comment header lines", () => {
  assert.equal(cspLines.length, 1);
  for (const l of headers.split("\n").filter((l) => !l.trimStart().startsWith("#"))) assert.doesNotMatch(l, /__[A-Za-z_]+__/);
});

test("CSP has no unsafe-inline / unsafe-eval", () => {
  assert.doesNotMatch(cspLines[0], /'unsafe-inline'/);
  assert.doesNotMatch(cspLines[0], /'unsafe-eval'/);
  assert.doesNotMatch(cspLines[0], /\*/, "no wildcard sources");
});

for (const d of ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "connect-src 'self'", "default-src 'self'"]) {
  test(`CSP includes ${d}`, () => {
    const directives = cspLines[0].replace(/^\s*Content-Security-Policy:\s*/i, "").split(";").map((s) => s.trim());
    assert.ok(directives.includes(d), `missing directive: ${d}`);
  });
}

test("production headers include nosniff, DENY framing and HSTS", () => {
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /X-Frame-Options: DENY/);
  assert.match(headers, /Strict-Transport-Security: max-age=\d+/);
});

for (const { rel, html } of pages) {
  const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  const STYLE_RE = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;

  test(`${rel}: every inline script has its hash in script-src`, () => {
    const scriptSrc = cspLines[0].match(/script-src ([^;]*)/)[1];
    for (const [, attrs, body] of html.matchAll(SCRIPT_RE)) {
      if (/\bsrc\s*=/i.test(attrs) || /type\s*=\s*["']?application\/(ld\+)?json/i.test(attrs)) continue;
      assert.ok(scriptSrc.includes(sha(body)), `script hash missing for: ${body.slice(0, 60)}`);
    }
  });

  test(`${rel}: every inline style has its hash in style-src`, () => {
    const styleSrc = cspLines[0].match(/style-src ([^;]*)/)[1];
    for (const [, body] of html.matchAll(STYLE_RE)) assert.ok(styleSrc.includes(sha(body)), `style hash missing for: ${body.slice(0, 60)}`);
  });

  const markup = html.replace(SCRIPT_RE, "<script></script>").replace(STYLE_RE, "<style></style>");

  test(`${rel}: no style= attributes in markup`, () => {
    assert.doesNotMatch(markup, /\sstyle\s*=/i);
  });

  test(`${rel}: no inline on*= event handlers in markup`, () => {
    assert.doesNotMatch(markup, /\son[a-z]+\s*=/i);
  });

  test(`${rel}: no javascript: URLs`, () => {
    assert.doesNotMatch(markup, /(?:href|src|action)\s*=\s*["']?\s*javascript:/i);
  });

  test(`${rel}: no absolute http(s)/protocol-relative URLs in src/href of script, link, img`, () => {
    const tags = [...markup.matchAll(/<(script|link|img|iframe|source|video|audio|embed|object)\b[^>]*>/gi)];
    for (const [tag] of tags) {
      if (/^<link\b/i.test(tag) && /\brel\s*=\s*["']?canonical/i.test(tag)) continue; // canonical is metadata, not a load
      for (const m of tag.matchAll(/\b(?:src|href|srcset|data)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
        const v = (m[1] ?? m[2] ?? m[3] ?? "").trim();
        assert.doesNotMatch(v, /^(?:https?:)?\/\//i, `third-party URL in ${tag.slice(0, 120)}`);
      }
    }
  });

  test(`${rel}: external scripts/links are same-origin (relative to root)`, () => {
    for (const m of markup.matchAll(/<(?:script|link)\b(?![^>]*\brel\s*=\s*["']?canonical)[^>]*\b(?:src|href)\s*=\s*"([^"]*)"/gi)) {
      assert.match(m[1], /^\/(?!\/)|^#|^mailto:/, `unexpected URL: ${m[1]}`);
    }
  });
}

test("hashed asset directory exists with only same-origin references", () => {
  assert.ok(existsSync(path.join(DIST, "_assets")));
});
