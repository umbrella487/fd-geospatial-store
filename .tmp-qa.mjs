export default async function run(page) {
  const out = {};

  // 1. Index: cards load from Supabase, stats filled, no console errors
  const errors = [];
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("CONSOLE: " + m.text());
  });

  await page.goto("http://127.0.0.1:8765/index.html");
  await page.waitForSelector(".product-card");
  await page.waitForTimeout(800);
  out.index = {
    cards: await page.locator(".product-card").count(),
    stats: await page.locator("[data-stat]").allInnerTexts(),
    errors: errors.slice(),
  };

  // 2. Solutions: only free tools (5)
  await page.goto("http://127.0.0.1:8765/pages/geospatial-solutions.html");
  await page.waitForSelector(".product-card");
  out.solutions = { cards: await page.locator(".product-card").count() };

  // 3. Instruments: only hardware (8), comparison table built
  await page.goto("http://127.0.0.1:8765/pages/instruments.html");
  await page.waitForSelector(".product-card");
  await page.waitForTimeout(600);
  out.instruments = {
    cards: await page.locator(".product-card").count(),
    comparisonTable: await page.locator("#comparisonTable table").count(),
    comparisonRows: await page.locator("#comparisonTable tbody tr").count(),
    comparisonVisible: await page.locator("#comparisonSection").isVisible(),
  };

  // 4. Product detail: loads, status badges, lightbox
  await page.goto("http://127.0.0.1:8765/pages/product.html?id=leica-ts15");
  await page.waitForSelector(".detail-meta h1");
  out.product = {
    title: await page.locator(".detail-meta h1").innerText(),
    badges: await page.locator(".detail-meta .badge-price").allInnerTexts(),
  };
  await page.locator(".screenshot-thumb").first().click();
  out.product.lightboxOpen = await page
    .locator("#screenshotLightbox.open")
    .count();
  await page.keyboard.press("Escape");
  out.product.lightboxClosed = await page
    .locator("#screenshotLightbox.open")
    .count();

  // 5. Filter pill + search still work
  await page.goto("http://127.0.0.1:8765/index.html");
  await page.waitForSelector(".product-card");
  await page.locator('.pill[data-filter="handheld-gps"]').click();
  out.filters = {
    handheld: await page.locator(".product-card:visible").count(),
  };
  await page.locator('.pill[data-filter="all"]').click();
  await page.fill("#searchInput", "garmin");
  out.filters.garmin = await page.locator(".product-card:visible").count();
  await page.fill("#searchInput", "");
  await page.locator('.pill[data-filter="all"]').click();

  // 6. Failure path: block Supabase -> error message + retry button (no stale cards)
  await page.route("**/rest/v1/products**", (r) => r.abort("failed"));
  await page.goto("http://127.0.0.1:8765/index.html");
  await page.waitForTimeout(1500);
  out.failure = {
    cards: await page.locator(".product-card").count(),
    message: (
      await page
        .locator(".store-message")
        .innerText()
        .catch(() => "")
    )
      .trim()
      .slice(0, 120),
    retry: await page.locator(".store-retry").count(),
  };
  await page.unroute("**/rest/v1/products**");

  return out;
}
