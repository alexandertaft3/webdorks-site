// One-off asset prep: cut the mascot out of the old site's 600x600 logo composite.
// Usage: node scripts/extract-mascot.mjs <path/to/webdork600.jpg> [out=src/assets/mascot.png]
//
// - Crops to the figure (left of the wordmark).
// - Removes ONLY the white background connected to the crop edges (flood fill), so enclosed
//   white areas such as his shirt and glasses stay opaque.
// - Feathers the anti-aliased fringe into partial alpha so there is no white halo on dark pages.
// - Upscales 2x with Lanczos (line art holds up well) for sharper retina rendering.
import sharp from "sharp";
import path from "node:path";

const [src, out = "src/assets/mascot.png"] = process.argv.slice(2);
if (!src) {
  console.error("usage: node scripts/extract-mascot.mjs <source.jpg> [out.png]");
  process.exit(1);
}

const CROP = { left: 25, top: 30, width: 244, height: 423 }; // figure ends x≈267; stop before the wordmark edge at x≈270
const BG = 232; // min(r,g,b) at or above this counts as background white
const FRINGE = 170; // fringe pixels lighter than this become partly transparent

const { data, info } = await sharp(src).extract(CROP).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width;
const H = info.height;
const minCh = (i) => Math.min(data[i], data[i + 1], data[i + 2]);

// Flood fill from every edge pixel through background-white pixels.
const bg = new Uint8Array(W * H);
const stack = [];
const push = (x, y) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const p = y * W + x;
  if (bg[p] || minCh(p * 4) < BG) return;
  bg[p] = 1;
  stack.push(p);
};
for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1); }
for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y); }
while (stack.length) {
  const p = stack.pop();
  const x = p % W;
  const y = (p - x) / W;
  push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
}

// Apply alpha: background fully transparent; light pixels touching background feathered.
for (let p = 0; p < W * H; p++) {
  const i = p * 4;
  if (bg[p]) { data[i + 3] = 0; continue; }
  const x = p % W;
  const y = (p - x) / W;
  const touchesBg =
    (x > 0 && bg[p - 1]) || (x < W - 1 && bg[p + 1]) || (y > 0 && bg[p - W]) || (y < H - 1 && bg[p + W]);
  const m = minCh(i);
  if (touchesBg && m > FRINGE) {
    const a = Math.round(((255 - m) / (255 - FRINGE)) * 255);
    data[i + 3] = Math.max(0, Math.min(255, a));
    // Darken the fringe colour toward the line art so it doesn't glow white.
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * 0.55);
  }
}

await sharp(data, { raw: { width: W, height: H, channels: 4 } })
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
  .resize({ width: W * 2, kernel: "lanczos3" })
  .sharpen({ sigma: 0.6 })
  .png({ compressionLevel: 9 })
  .toFile(path.resolve(out));

const meta = await sharp(out).metadata();
console.log(`wrote ${out}: ${meta.width}x${meta.height}, alpha=${meta.hasAlpha}`);
