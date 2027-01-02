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
test("a second-tier supply cut explains which server orders slip", async ({ page }) => {
  await page.goto("/changes/chg_supply_packaging_sim/graph"); await expect(page.locator(".gnode.k-delay")).toHaveCount(5);
  await page.getByRole("button", { name: /SO-0009/ }).first().click(); await expect(page.locator(".why")).toContainText("Taoyu Arcfield");
  await page.getByRole("link", { name: "영향 리포트" }).click(); await expect(page.getByText(/20일 늦어질 가능성/).first()).toBeVisible(); await expect(page.getByText(/필요일 2027-01-09에 맞춰 확보/).first()).toBeVisible();
});
test("recorded answers show citations and hand over legal questions", async ({ page }) => {
  await page.goto("/changes/chg_ai_chip_2026_11/report");
  await page.getByRole("button", { name: /그냥 보내도 돼/ }).click();
  await expect(page.locator(".answer")).toContainText("담당자 확인 필요"); await page.locator(".answer .cite").first().click(); await expect(page.locator(".pop")).toBeVisible();
});
test("the whole queue can be reviewed with the keyboard", async ({ page }) => {
  await page.goto("/review"); await expect(page.getByText("24건 남음")).toBeVisible();
  await page.keyboard.press("r"); await expect(page.getByLabel("사유")).toBeFocused();
  await page.getByLabel("사유").selectOption("WRONG_OWNERSHIP"); await page.getByRole("button", { name: "저장" }).focus(); await page.keyboard.press("Enter");
  for (let i = 23; i > 0; i--) { await expect(page.getByText(`${i}건 남음`)).toBeVisible(); await page.keyboard.press("a"); }
  await expect(page.getByText("모두 검토했어요")).toBeVisible();
  await page.goto("/eval"); await expect(page.getByText("지분 정보 오류")).toBeVisible();
});
test("every page fits 1280px, shows the disclaimer and has no console errors", async ({ page }) => {
  const errors: string[] = []; page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); }); page.on("pageerror", (e) => errors.push(e.message));
  for (const p of ["/changes", "/changes/chg_copper_articles_2026_04/graph", "/changes/chg_listing_sim/graph", "/changes/chg_supply_packaging_sim/graph", "/changes/chg_supply_packaging_sim/report", "/changes/chg_ecma_watch/report", "/review", "/actions", "/simulate", "/import", "/eval", "/systems", "/ontology", "/styleguide"]) {
    await page.goto(p); await expect(page.getByText("SIMULATED 데이터")).toBeVisible(); await expect(page.locator("footer")).toContainText("자문이 아니에요");
    expect(await page.evaluate(() => document.documentElement.scrollWidth), p).toBeLessThanOrEqual(1280);
    expect((await page.content()).match(/palantir|foundry|gotham/i), p).toBeNull();
  }
  expect(errors).toEqual([]);
});
test("the ontology tree expands, re-roots and shows the type map", async ({ page }) => {
  await page.goto("/ontology");
  await expect(page.locator(".tnode", { hasText: "Qinghe Xingtu" })).toBeVisible();
  // Cards stay inside the canvas once the view has settled.
  await expect.poll(async () => { const c = (await page.locator(".canvas").boundingBox())!, r = (await page.locator(".tnode.root").boundingBox())!; return r.x - c.x; }).toBeGreaterThan(10);
  const before = await page.locator(".tnode").count();
  await page.getByRole("button", { name: "GPU 추론 서버 4-Way 관계 펼치기" }).click(); await page.locator(".tgroup button", { hasText: "구성 부품" }).click();
  await expect(page.locator(".tnode", { hasText: "가속기 캐리어" })).toBeVisible(); expect(await page.locator(".tnode").count()).toBeGreaterThan(before);
  await page.locator(".tnode .body", { hasText: "Rheintal Rechenwerk" }).click(); await page.getByRole("button", { name: /중심으로 보기/ }).click();
  await expect(page).toHaveURL(/root=co_C05/); await expect(page.locator(".tnode.root")).toContainText("Rheintal Rechenwerk");
  await page.getByText("관계 구조", { exact: true }).click(); await expect(page.locator(".snode")).toHaveCount(15);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1280);
});
test("public facts can be searched and followed from an ECCN to a country", async ({ page }) => {
  await page.goto("/ontology?root=eccn_3A001");
  await expect(page.locator(".tnode.root")).toContainText("3A001");
  await page.getByRole("button", { name: "NS 2 관계 펼치기" }).click(); await page.locator(".tgroup button", { hasText: "허가 필요 국가" }).click();
  await expect(page.locator(".tnode", { hasText: "국가" }).first()).toBeVisible();
  await page.getByLabel("객체 찾기").fill("huawei"); await page.locator(".otree .bp6-tree-node-content", { hasText: "Huawei Technologies Co., Ltd" }).first().click();
  await expect(page.locator(".tnode.root")).toContainText("Huawei"); await expect(page.locator(".tgroup", { hasText: "오른 목록" })).toBeVisible();
});
for (const rate of [1, 6]) test(`server and browser render the same page at ${rate}x CPU slowdown`, async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await (await page.context().newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate });
  for (const path of ["/ontology", "/ontology?root=eccn_3A001", "/changes", "/review", "/systems", "/actions?id=nope", "/simulate?order=nope", "/import"]) { await page.goto(path); await expect(page.locator("footer")).toBeVisible(); await page.waitForTimeout(400); expect(errors, path).toEqual([]); }
});
test("an unknown object link falls back with an explanation", async ({ page }) => {
  await page.goto("/ontology?root=nope");
  await expect(page.getByRole("status")).toContainText("찾는 객체를 불러오지 못해"); await expect(page.locator(".tnode.root")).toContainText("SO-0021");
});
test("an order is held, checked and released, with each step approved", async ({ page }) => {
  const role = (r: string) => page.getByLabel("역할").selectOption({ label: r }), panel = page.getByRole("region", { name: "조치" }), item = (name: string) => page.locator(".qlist .path", { hasText: "SO-0018" }).filter({ hasText: name });
  await page.goto("/actions"); await expect(page.getByText("출하 보류 0건")).toBeVisible();
  await item("출하 보류").click(); await expect(page.getByRole("button", { name: "승인하고 실행" })).toHaveCount(0);
  await role("승인자"); await page.getByRole("button", { name: "승인하고 실행" }).click(); await expect(page.getByText("출하 보류 1건")).toBeVisible();
  await item("확인 요청").click(); await page.getByRole("button", { name: "승인하고 실행" }).click(); await expect(page.getByRole("status")).toContainText("SO-0018 확인 요청");
  await role("담당자"); await page.locator(".bp6-segmented-control").getByText(/진행 중/).click(); await item("확인 요청").click();
  await page.getByLabel("결과").selectOption({ label: "문제 없음" }); await page.getByLabel("메모").fill("주주명부 확인"); await page.getByRole("button", { name: "결과 기록" }).click(); await expect(page.getByRole("status")).toContainText("결과를 기록");
  await page.locator(".rail a", { hasText: "검토 큐" }).click(); await page.locator(".path", { hasText: "SO-0018" }).filter({ hasText: "데이터 공백" }).click(); await expect(panel).toContainText("출하 보류 중");
  await panel.getByRole("button", { name: "보류 해제 제안" }).click(); await panel.getByRole("button", { name: "제안", exact: true }).click(); await expect(panel).toContainText("승인 대기");
  await role("승인자"); await page.locator(".rail a", { hasText: "조치" }).first().click(); await item("보류 해제").click(); await page.getByRole("button", { name: "승인하고 실행" }).click(); await expect(page.getByText("출하 보류 0건")).toBeVisible();
  await page.reload(); await expect(page.locator(".bp6-segmented-control")).toContainText("끝남 1");
});
test("changing a date shows which rule result changes", async ({ page }) => {
  await page.goto("/simulate?order=PO-0004"); await page.getByLabel("선적일").fill("2027-11-01"); await page.getByRole("button", { name: "다시 계산" }).click();
  await expect(page.getByRole("heading", { name: "결과가 달라진 변경 1건" })).toBeVisible(); const row = page.locator("tbody tr").first(); await expect(row).toContainText("USD 63,600"); await expect(row).toContainText("USD 31,800");
});
test("example files are checked against real public data, and mistakes name their row", async ({ page }) => {
  await page.goto("/import"); await expect(page.getByRole("button", { name: "대조하기" })).toBeDisabled(); await page.getByRole("button", { name: "가상 예시로 해 보기" }).click(); await page.getByRole("button", { name: "대조하기" }).click();
  await expect(page.locator(".facts")).toContainText("30건", { timeout: 20_000 }); await expect(page.getByText(/조직·선박·항공기 16,076건/)).toBeVisible();
  await page.getByLabel("orders.csv").setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from("order_no,direction,buyer,seller,end_user,item_no,qty,unit_price_usd,ship_to,ship_date,transit_days\nO1,SALE,NOPE,HB00,C01,HB-BUS1,1,1,US,2027-01-01,1") });
  await page.getByRole("button", { name: "대조하기" }).click(); await expect(page.locator("tbody tr")).toContainText("NOPE: partners.csv에 없어요.");
});
