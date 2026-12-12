import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rules = readFileSync(path.join(ROOT, "public", "_redirects"), "utf8")
  .split("\n")
  .map((raw, i) => ({ raw, line: i + 1 }))
  .filter(({ raw }) => raw.trim() !== "" && !raw.trimStart().startsWith("#"))
  .map(({ raw, line }) => ({ line, fields: raw.trim().split(/\s+/) }));

test("redirect file has rules", () => {
  assert.ok(rules.length > 0);
});

test("every rule has exactly three fields", () => {
  for (const r of rules) assert.equal(r.fields.length, 3, `line ${r.line}: ${r.fields.join(" ")}`);
});

test("every status is 301", () => {
  for (const r of rules) assert.equal(r.fields[2], "301", `line ${r.line}`);
});

test("sources are root-relative paths", () => {
  for (const r of rules) assert.match(r.fields[0], /^\/(?!\/)/, `line ${r.line}: ${r.fields[0]}`);
});

test("targets are same-origin paths (no open redirect)", () => {
  for (const r of rules) {
    const t = r.fields[1];
    assert.match(t, /^\/(?![/\\])/, `line ${r.line}: target must start with a single '/': ${t}`);
    assert.doesNotMatch(t, /^[a-z][a-z0-9+.-]*:/i, `line ${r.line}: scheme in target`);
    assert.doesNotMatch(t, /\\|\s|:splat|\/\//, `line ${r.line}: suspicious target ${t}`);
    // Resolving against a foreign origin must stay on that origin.
    assert.equal(new URL(t, "https://example.invalid").origin, "https://example.invalid");
  }
});

test("no duplicate source patterns", () => {
  const seen = new Set();
  for (const r of rules) {
    assert.ok(!seen.has(r.fields[0]), `duplicate source ${r.fields[0]} at line ${r.line}`);
    seen.add(r.fields[0]);
  }
});

test("specific rules precede the splat rule with the same prefix", () => {
  const splats = rules.filter((r) => r.fields[0].endsWith("/*"));
  assert.ok(splats.length > 0);
  for (const s of splats) {
    const prefix = s.fields[0].slice(0, -1); // keeps trailing slash, e.g. "/pages/"
    const bare = prefix.slice(0, -1); // e.g. "/pages"
    for (const r of rules) {
      if (r === s) continue;
      const src = r.fields[0];
      const covered = src === bare || (src.startsWith(prefix) && !src.endsWith("/*"));
      if (covered) assert.ok(r.line < s.line, `${src} (line ${r.line}) must come before ${s.fields[0]} (line ${s.line})`);
    }
  }
});

test("a more specific splat precedes a broader splat that contains it", () => {
  const splats = rules.filter((r) => r.fields[0].endsWith("/*"));
  for (const broad of splats) {
    const bp = broad.fields[0].slice(0, -1);
    for (const narrow of splats) {
      if (narrow === broad) continue;
      if (narrow.fields[0].startsWith(bp)) {
        assert.ok(narrow.line < broad.line, `${narrow.fields[0]} must come before ${broad.fields[0]}`);
      }
    }
  }
});
