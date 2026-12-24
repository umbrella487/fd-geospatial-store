export default async function run(page) {
  const out = {};
  const errors = [];
  const bad = [];
  const requests = [];
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("CONSOLE: " + m.text().slice(0, 160));
  });
  page.on("response", (r) => {
    if (r.status() >= 400) bad.push(r.status() + " " + r.url());
    if (r.url().includes("supabase.co") || r.url().includes("catalog.json")) {
      requests.push(
        (r.url().includes("supabase") ? "SUPABASE " : "LOCAL ") + r.status(),
      );
    }
  });

  const BASE = "https://fdgeospatialstore.netlify.app";

  // 1. Home: cards from Supabase, stats
  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".product-card", { timeout: 30000 });
  await page.waitForTimeout(800);
  out.home = {
    title: await page.title(),
    cards: await page.locator(".product-card").count(),
    stats: await page.locator("[data-stat]").allInnerTexts(),
    supabaseRequests: requests.slice(),
    logo: await page.evaluate(() => {
      const i = document.querySelector(".brand-logo");
      return i
        ? {
            complete: i.complete,
            natural: i.naturalWidth,
            rendered:
              Math.round(i.getBoundingClientRect().width) +
              "x" +
              Math.round(i.getBoundingClientRect().height),
          }
        : null;
    }),
  };

  // 2. Instruments listing
  await page.goto(BASE + "/pages/instruments.html", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector(".product-card", { timeout: 30000 });
  await page.waitForTimeout(600);
  out.instruments = {
    cards: await page.locator(".product-card").count(),
    addBtns: await page.locator(".card-add-btn").count(),
    comparisonRows: await page.locator("#comparisonTable tbody tr").count(),
  };

  // 3. Solutions listing (paid digital should appear)
  await page.goto(BASE + "/pages/geospatial-solutions.html", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector(".product-card", { timeout: 30000 });
  await page.waitForTimeout(600);
  out.solutions = {
    cards: await page.locator(".product-card").count(),
    paid: await page.locator(".card-add-btn").count(),
    titles: await page.locator(".card-title").allInnerTexts(),
  };

  // 4. Paid digital product detail + Buy Now -> drawer
  await page.goto(BASE + "/pages/product.html?id=geocoordtrans", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForSelector(".detail-meta h1", { timeout: 30000 });
  await page.evaluate(() => {
    try {
      localStorage.removeItem("fd_store_cart_v1");
    } catch (_) {}
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".detail-meta h1", { timeout: 30000 });
  out.detail = {
    h1: await page.locator(".detail-meta h1").innerText(),
    meta: (await page.locator(".detail-meta p").first().innerText()).replace(
      /\s+/g,
      " ",
    ),
    qty: await page.locator(".product-qty-row").count(),
    buttons: await page.locator(".detail-meta .btn").allInnerTexts(),
  };

  await page.locator("#buyNowBtn").click();
  await page.waitForSelector(".checkout-drawer.open", { timeout: 5000 });
  await page.waitForTimeout(400);
  out.drawer = {
    payBtn: (await page.locator("#checkoutPayBtn").innerText()).trim(),
    rows: await page.locator(".cart-row").count(),
    momoSwitch: await page.locator("#momoSameSwitch").count(),
    momoOn: await page
      .locator("#momoSameSwitch")
      .isChecked()
      .catch(() => null),
    addressRequired:
      (await page
        .locator('[data-field="address"]')
        .getAttribute("required")) !== null,
    totals: (await page.locator(".totals-row").allInnerTexts()).map((s) =>
      s.replace(/\s+/g, " "),
    ),
  };

  // 5. Fill + pay with phone (=momo switch on)
  await page.locator('[data-field="fullName"]').fill("Live Test");
  await page.locator('[data-field="email"]').fill("live-test@example.com");
  await page.locator('[data-field="phone"]').fill("0244000000");
  await page.waitForTimeout(150);
  out.momoHint = (
    await page
      .locator("#momoUsingPhone")
      .innerText()
      .catch(() => "")
  ).trim();
  await page.locator("#checkoutPayBtn").click();
  await page.waitForTimeout(1600);
  out.success = {
    alert: (
      await page
        .locator(".checkout-alert")
        .innerText()
        .catch(() => "")
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180),
    link: await page
      .locator(".checkout-alert a")
      .first()
      .getAttribute("href")
      .catch(() => null),
    continueBtn: await page.locator("#checkoutDoneBtn").count(),
  };

  // 6. Cart button state (header) + mobile FAB
  await page.locator("#checkoutDoneBtn").click();
  await page.waitForTimeout(300);
  out.cartAfter = {
    headerBtn: (
      await page
        .locator("#headerCartBtn")
        .innerText()
        .catch(() => "")
    )
      .replace(/\s+/g, " ")
      .trim(),
  };
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForTimeout(300);
  out.mobileFabVisible = await page
    .locator("#floatingCartBtn")
    .isVisible()
    .catch(() => false);
  await page.setViewportSize({ width: 1280, height: 800 });

  // 7. Maintenance page
  await page.goto(BASE + "/maintenance.html", {
    waitUntil: "domcontentloaded",
  });
  await page.waitForTimeout(400);
  out.maintenance = {
    h1: await page
      .locator("h1")
      .innerText()
      .catch(() => ""),
  };

  out.errors = errors.slice(0, 10);
  out.badRequests = bad.slice(0, 10);
  return out;
}
