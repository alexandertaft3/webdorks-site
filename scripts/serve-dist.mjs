// Local-only preview of dist/ that applies the same headers as production (public/_headers after the CSP step).
// No dependencies. Binds to 127.0.0.1 only. Not used in production.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve("dist");
const PORT = Number(process.env.PORT ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json",
};

// Parse the "/*" block of dist/_headers (Netlify format).
async function loadHeaders() {
  const text = await readFile(path.join(ROOT, "_headers"), "utf8");
  const out = {};
  let inGlobal = false;
  for (const raw of text.split("\n")) {
    if (raw.trimStart().startsWith("#")) continue;
    if (/^\S/.test(raw)) inGlobal = raw.trim() === "/*";
    else if (inGlobal && raw.includes(":")) {
      const i = raw.indexOf(":");
      out[raw.slice(0, i).trim()] = raw.slice(i + 1).trim();
    }
  }
  // HSTS and upgrade-insecure-requests are meaningless (and sticky) on plain-http localhost.
  delete out["Strict-Transport-Security"];
  if (out["Content-Security-Policy"]) {
    out["Content-Security-Policy"] = out["Content-Security-Policy"].replace(/;\s*upgrade-insecure-requests/, "");
  }
  return out;
}

const headers = await loadHeaders();

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    let rel = decodeURIComponent(url.pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.resolve(ROOT, "." + rel);
    if (!file.startsWith(ROOT + path.sep)) throw Object.assign(new Error("forbidden"), { code: 403 });
    let body;
    let status = 200;
    let target = file;
    try {
      if ((await stat(target)).isDirectory()) target = path.join(target, "index.html");
      body = await readFile(target);
    } catch {
      status = 404;
      target = path.join(ROOT, "404.html");
      body = await readFile(target);
    }
    res.writeHead(status, { ...headers, "Content-Type": TYPES[path.extname(target)] ?? "application/octet-stream" });
    res.end(body);
  } catch (err) {
    res.writeHead(err.code === 403 ? 403 : 500, { "Content-Type": "text/plain" });
    res.end(err.code === 403 ? "Forbidden" : "Error");
  }
}).listen(PORT, "127.0.0.1", () => console.log(`dist preview with production headers: http://127.0.0.1:${PORT}`));
