/** Captures README images from a running server: pnpm exec tsx scripts/screenshots.ts http://127.0.0.1:3217 */
import { chromium } from "@playwright/test";
const base = process.argv[2] ?? "http://127.0.0.1:3000", b = await chromium.launch();
const shots: [string, string, string?][] = [["feed", "/changes"], ["graph-chip", "/changes/chg_ai_chip_2026_11/graph", "SO-0021"], ["graph-copper", "/changes/chg_copper_articles_2026_04/graph"], ["report", "/changes/chg_copper_refined_2027/report"], ["review", "/review"], ["eval", "/eval"], ["systems", "/systems"]];
await Promise.all(shots.map(async ([name, path, click]) => {
  const p = await b.newPage({ viewport: { width: 1440, height: 860 } }); await p.goto(base + path, { waitUntil: "networkidle" });
  if (click) await p.getByRole("button", { name: new RegExp(click) }).first().click();
  await p.waitForTimeout(400); await p.screenshot({ path: `docs/images/${name}.png` }); await p.close();
}));
await b.close();
