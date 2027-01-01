import { expect, test } from "@playwright/test";

test("refined copper reaches raw material purchases only", async ({ page }) => {
  await page.goto("/"); await page.getByRole("link", { name: /정련동/ }).click();
  await expect(page.locator(".gnode", { hasText: "PO-0001" })).toBeVisible();
  await page.getByRole("link", { name: "영향 리포트" }).click();
  await expect(page.getByText("USD 170,250").first()).toBeVisible();
  await expect(page.getByText(/수입 물품 7407\.10\.50\.10는 대상이 아님/).first()).toBeVisible();
});
test("the parent company chain explains the Japan shipment", async ({ page }) => {
  await page.goto("/changes/chg_ai_chip_2026_11/graph");
  await page.getByRole("button", { name: /SO-0021/ }).first().click();
  await expect(page.locator(".why")).toContainText("Qinghe Xingtu"); await expect(page.locator(".react-flow__edge-text", { hasText: "65%" })).toBeVisible();
  await expect(page.locator(".gnode.k-license").first()).toBeVisible();
  await page.getByText("변경 전", { exact: true }).click(); await expect(page.locator(".gnode.k-license")).toHaveCount(0);
  await page.locator(".gnode", { hasText: "Rheintal Rechenwerk" }).click(); await expect(page.getByLabel("객체 상세")).toContainText("CRM:A-105");
});
test("recorded answers show citations and hand over legal questions", async ({ page }) => {
  await page.goto("/changes/chg_ai_chip_2026_11/report");
  await page.getByRole("button", { name: /그냥 보내도 돼/ }).click();
  await expect(page.locator(".answer")).toContainText("담당자 확인 필요"); await page.locator(".answer .cite").first().click(); await expect(page.locator(".pop")).toBeVisible();
});
test("the whole queue can be reviewed with the keyboard", async ({ page }) => {
  await page.goto("/review"); await expect(page.getByText("19건 남음")).toBeVisible();
  await page.keyboard.press("r"); await expect(page.getByLabel("사유")).toBeFocused();
  await page.getByLabel("사유").selectOption("WRONG_OWNERSHIP"); await page.getByRole("button", { name: "저장" }).focus(); await page.keyboard.press("Enter");
  for (let i = 18; i > 0; i--) { await expect(page.getByText(`${i}건 남음`)).toBeVisible(); await page.keyboard.press("a"); }
  await expect(page.getByText("모두 검토했어요")).toBeVisible();
  await page.goto("/eval"); await expect(page.getByText("지분 정보 오류")).toBeVisible();
});
test("every page fits 1280px, shows the disclaimer and has no console errors", async ({ page }) => {
  const errors: string[] = []; page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", (e) => errors.push(e.message));
  for (const p of ["/changes", "/changes/chg_copper_articles_2026_04/graph", "/changes/chg_listing_sim/graph", "/changes/chg_ecma_watch/report", "/review", "/eval", "/systems", "/styleguide"]) {
    await page.goto(p); await expect(page.getByText("SIMULATED 데이터")).toBeVisible(); await expect(page.locator("footer")).toContainText("자문이 아니에요");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), p).toBeLessThanOrEqual(1280);
    expect((await page.content()).match(/palantir|foundry|gotham/i), p).toBeNull();
  }
  expect(errors).toEqual([]);
});
