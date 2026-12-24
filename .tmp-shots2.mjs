export default async function run(page) {
  await page.goto("http://127.0.0.1:8765/pages/product.html?id=geocoordtrans", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector(".detail-meta h1", { timeout: 60000 });
  await page.evaluate(() => {
    try {
      localStorage.removeItem("fd_store_cart_v1");
    } catch (_) {}
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".detail-meta h1", { timeout: 60000 });
  await page.locator("#buyNowBtn").click();
  await page.waitForSelector(".checkout-drawer.open");
  await page.waitForTimeout(400);
  await page.locator('[data-field="fullName"]').fill("Ama Boateng");
  await page.locator('[data-field="email"]').fill("ama@example.com");
  await page.locator('[data-field="phone"]').fill("0244000000");
  await page.waitForTimeout(200);
  await page.locator(".checkout-body").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: ".tmp-shot-momo-on.png" });

  await page.locator(".switch").click();
  await page.waitForTimeout(300);
  await page.locator(".checkout-body").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: ".tmp-shot-momo-off.png" });

  // header logo
  await page.locator("#checkoutCloseBtn").click();
  await page.waitForTimeout(300);
  await page.screenshot({
    path: ".tmp-shot-logo-header.png",
    clip: { x: 0, y: 0, width: 520, height: 64 },
  });
  return "ok";
}
