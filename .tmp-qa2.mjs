export default async function run(page) {
  const out = {};

  // Block Supabase BEFORE any page load, clear storage to simulate first visit.
  await page.route("**/rest/v1/products**", (r) => r.abort("failed"));

  // 1. index -> error message + retry button, no cards
  await page.goto("http://127.0.0.1:8765/index.html");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await page.waitForTimeout(2000);
  out.index = {
    cards: await page.locator(".product-card").count(),
    message: (
      await page
        .locator(".store-message")
        .innerText()
        .catch(() => "")
    )
      .trim()
      .slice(0, 140),
    retry: await page.locator(".store-retry").count(),
  };

  // 2. product page with blocked Supabase -> error + retry
  await page.goto("http://127.0.0.1:8765/pages/product.html?id=leica-ts15");
  await page.waitForTimeout(2000);
  out.product = {
    h1: (
      await page
        .locator("#productRoot h1")
        .innerText()
        .catch(() => "")
    ).trim(),
    retry: await page.locator("#retryBtn").count(),
  };

  // 3. Retry after unblocking -> recovers
  await page.unroute("**/rest/v1/products**");
  await page.locator("#retryBtn").click();
  await page.waitForSelector(".detail-meta h1", { timeout: 8000 });
  out.productAfterRetry = await page.locator(".detail-meta h1").innerText();

  return out;
}
