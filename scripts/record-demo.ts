/** Records the demo walk-through as timestamped frames: pnpm exec tsx scripts/record-demo.ts <base url> <frames dir> */
import { writeFileSync } from "node:fs";
import { chromium, type Locator } from "@playwright/test";

const base = process.argv[2]!, out = process.argv[3]!;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5 });
await p.goto(`${base}/ontology`, { waitUntil: "networkidle" });
await p.getByText("관계 구조", { exact: true }).click(); await p.locator(".snode").first().waitFor();
// A visible pointer and a caption. Every later page is reached by in-app links, so both stay in place.
await p.evaluate(() => {
  const c = document.createElement("div"), t = document.createElement("div");
  c.style.cssText = "position:fixed;z-index:9999;left:0;top:0;width:22px;height:22px;pointer-events:none;transform:translate(900px,420px)";
  c.innerHTML = '<svg viewBox="0 0 22 22" width="22" height="22"><path d="M3 2l15 9-7 1.5L7.5 19z" fill="#fff" stroke="#111" stroke-width="1.4"/></svg>';
  t.id = "cap"; t.style.cssText = "position:fixed;z-index:9998;left:50%;bottom:40px;transform:translateX(-50%);padding:11px 22px;border-radius:6px;background:#fff;color:#111418;font-size:19px;font-weight:700;line-height:28px;white-space:nowrap;pointer-events:none;box-shadow:0 6px 24px #000a";
  document.body.append(c, t);
  addEventListener("mousemove", (e) => { c.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
});
const cdp = await p.context().newCDPSession(p), frames: { file: string; t: number }[] = [];
cdp.on("Page.screencastFrame", (f) => { const file = `${String(frames.length).padStart(5, "0")}.png`; writeFileSync(`${out}/${file}`, Buffer.from(f.data, "base64")); frames.push({ file, t: f.metadata.timestamp! }); void cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); });
const wait = (ms: number) => p.waitForTimeout(ms), say = (s: string) => p.evaluate((x) => { document.getElementById("cap")!.textContent = x; }, s);
let at = { x: 900, y: 420 };
const point = async (l: Locator) => {
  const r = (await l.boundingBox())!, to = { x: r.x + Math.min(r.width / 2, 90), y: r.y + r.height / 2 };
  for (let i = 1; i <= 6; i++) { const k = 1 - (1 - i / 6) ** 3; await p.mouse.move(at.x + (to.x - at.x) * k, at.y + (to.y - at.y) * k); await wait(30); }
  at = to; await wait(60);
};
const click = async (l: Locator) => { await l.waitFor(); await point(l); await p.mouse.click(at.x, at.y); };
const nav = (name: string) => p.locator(".rail a", { hasText: name });

await say("주문부터 규정까지, 관계 9만 개를 하나의 온톨로지로"); await wait(500);
await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1920, maxHeight: 1080 });
await wait(2300);
await click(p.getByText("객체 탐색", { exact: true })); await p.locator(".tnode", { hasText: "Qinghe" }).waitFor();
await say("일본행 주문 하나에서 중국 모회사까지 이어져요"); await wait(2200);
await click(p.getByLabel("객체 찾기")); await p.keyboard.type("3A001", { delay: 45 });
await click(p.locator(".otree .bp6-tree-node-content", { hasText: "Electronic items" }).first()); await p.locator(".tnode.root", { hasText: "3A001" }).waitFor();
await say("미국 공식 데이터로 허가가 필요한 157개국까지"); await wait(350);
await click(p.getByRole("button", { name: "NS 2 관계 펼치기" })); await wait(400); await click(p.locator(".tgroup button", { hasText: "허가 필요 국가" })); await wait(1900);
await click(nav("변경 피드")); await p.getByRole("link", { name: /첨단 AI 칩/ }).waitFor();
await say("규정 하나가 바뀌면, 어느 주문에 닿을까요?"); await wait(1500);
await click(p.getByRole("link", { name: /첨단 AI 칩/ })); await p.locator(".react-flow__node").first().waitFor();
await say("AI 칩 수출통제가 바뀌자 주문 6건이 걸렸어요"); await wait(1500);
await click(p.getByRole("button", { name: /SO-0021/ }).first());
await say("왜 걸렸는지 경로와 지분율로 보여 줘요"); await wait(1900);
await click(p.getByText("영향 리포트", { exact: true })); await p.getByRole("button", { name: /그냥 보내도 돼/ }).waitFor();
await say("AI 요약에는 근거를 붙이고, 법률 판단은 담당자에게"); await wait(1100);
await click(p.getByRole("button", { name: /그냥 보내도 돼/ })); await wait(2000);
await click(nav("검토 큐")); await p.getByText("19건 남음").waitFor();
await say("마지막 결정은 사람이 해요"); await wait(900);
await p.keyboard.press("a"); await wait(550); await p.keyboard.press("a"); await wait(550); await p.keyboard.press("r"); await wait(1500);
await cdp.send("Page.stopScreencast"); const end = Date.now() / 1000; await b.close();
writeFileSync(`${out}/frames.json`, JSON.stringify({ frames, end }));
console.log(`${frames.length} frames, ${(end - frames[0]!.t).toFixed(1)}s`);
