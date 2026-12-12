// Post-build CSP step (no dependencies).
// 1. Scans every built HTML page.
// 2. Fails the build on inline event handlers (onclick=...) or style="" attributes, which a strict CSP would block.
// 3. Hashes every inline <script> (except JSON data blocks) and <style> element.
// 4. Writes those hashes into dist/_headers in place of the placeholders.
import { readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DIST = path.resolve(process.argv[2] ?? "dist");
const HEADERS = path.join(DIST, "_headers");

const sha256 = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

async function* htmlFiles(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(full);
    else if (entry.name.endsWith(".html")) yield full;
  }
}

const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const STYLE_RE = /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi;
const DATA_TYPE_RE = /\btype\s*=\s*["']?application\/(?:ld\+)?json/i;

export async function analyse(dist = DIST) {
  const scripts = new Set();
  const styles = new Set();
  const problems = [];

  for await (const file of htmlFiles(dist)) {
    const html = await readFile(file, "utf8");
    const rel = path.relative(dist, file);

    for (const [, attrs, body] of html.matchAll(SCRIPT_RE)) {
      if (/\bsrc\s*=/i.test(attrs) || DATA_TYPE_RE.test(attrs)) continue;
      scripts.add(sha256(body));
    }
    for (const [, body] of html.matchAll(STYLE_RE)) styles.add(sha256(body));

    // Check markup only: strip script and style element contents first.
    const markup = html.replace(SCRIPT_RE, "<script></script>").replace(STYLE_RE, "<style></style>");
    for (const [, attr] of markup.matchAll(/\s(on[a-z]+)\s*=/gi)) problems.push(`${rel}: inline event handler "${attr}"`);
    if (/\sstyle\s*=/i.test(markup)) problems.push(`${rel}: style="" attribute (blocked by style-src without 'unsafe-inline')`);
  }
  return { scripts: [...scripts].sort(), styles: [...styles].sort(), problems };
}

async function main() {
  const { scripts, styles, problems } = await analyse();
  if (problems.length) {
    console.error("CSP check failed:\n  " + problems.join("\n  "));
    process.exit(1);
  }
  const source = await readFile(HEADERS, "utf8");
  let filled = 0;
  // Only touch real header lines (never comments), and require exactly one CSP line with both placeholders.
  const headers = source
    .split("\n")
    .map((line) => {
      if (line.trimStart().startsWith("#") || !/^\s*Content-Security-Policy:/i.test(line)) return line;
      if (!line.includes("__SCRIPT_HASHES__") || !line.includes("__STYLE_HASHES__")) return line;
      filled++;
      return line
        .replaceAll("__SCRIPT_HASHES__", scripts.join(" "))
        .replaceAll("__STYLE_HASHES__", styles.join(" "))
        .replace(/ +;/g, ";");
    })
    .join("\n");
  const leftover = headers
    .split("\n")
    .filter((l) => !l.trimStart().startsWith("#"))
    .some((l) => /__[A-Z_]+__/.test(l));
  if (filled !== 1 || leftover) {
    console.error(`CSP check failed: expected one Content-Security-Policy line with both placeholders in ${HEADERS}`);
    process.exit(1);
  }
  await writeFile(HEADERS, headers);
  console.log(`CSP: ${scripts.length} inline script hash(es), ${styles.length} inline style hash(es) written to dist/_headers`);
}

// Robust "run as CLI" check. Compare real paths on both sides: Node resolves symlinks for
// import.meta.url but not for argv[1], and a hand-built file:// string breaks on spaces, '#' or
// Windows drive letters. Any mismatch here would silently skip the check and ship placeholders.
const invokedDirectly = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(path.resolve(process.argv[1]));
  } catch (err) {
    // Fail loudly: silently skipping would ship unfilled placeholders.
    console.error(`CSP check failed: could not resolve script path (${err.code ?? err.message})`);
    process.exit(1);
  }
})();
if (invokedDirectly) await main();
