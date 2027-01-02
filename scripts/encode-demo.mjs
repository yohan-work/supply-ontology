/** Joins recorded frames into one GIF with the sharp that ships with Next.js: node scripts/encode-demo.mjs <frames dir> <out.gif> [width] */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";

const sharp = createRequire(realpathSync("node_modules/next") + "/package.json")("sharp");
const [dir, out, width = "1280"] = process.argv.slice(2), W = Number(width), H = Math.round((W * 9) / 16), { frames, end } = JSON.parse(readFileSync(`${dir}/frames.json`, "utf8"));
// At most 10 frames a second. A frame stays on screen until the next kept one.
const keep = [];
for (const f of frames) if (!keep.length || f.t - keep.at(-1).t >= 0.095) keep.push(f); else keep[keep.length - 1] = { ...f, t: keep.at(-1).t };
const delay = keep.map((f, i) => Math.max(20, Math.round(((keep[i + 1]?.t ?? end) - f.t) * 1000)));
const images = await Promise.all(keep.map((f) => sharp(`${dir}/${f.file}`).resize(W, H, { kernel: "lanczos3" }).png().toBuffer()));
await sharp(images, { join: { animated: true } }).gif({ delay, loop: 0, colours: 128, effort: 8, dither: 0, interFrameMaxError: 4, interPaletteMaxError: 6 }).toFile(out);
console.log(`${out}: ${keep.length} frames, ${(delay.reduce((a, b) => a + b, 0) / 1000).toFixed(1)}s, ${(statSync(out).size / 1e6).toFixed(2)}MB`);
