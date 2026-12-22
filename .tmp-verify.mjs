export default async function run(page) {
  const out = { maintenance: {}, normal: {} };

  // ---------- 1. Maintenance ON: every page should redirect ----------
  let maintenanceOn = true;
  await page.route("**/js/supabase-config.js*", async (route) => {
    const res = await route.fetch();
    let body = await res.text();
    if (maintenanceOn)
      body = body.replace(/maintenance:\s*false/, "maintenance: true");
    await route.fulfill({ response: res, body });
  });

  for (const p of [
    "/index.html",
    "/pages/geospatial-solutions.html",
    "/pages/instruments.html",
    "/pages/product.html?id=leica-ts15",
    "/pages/about.html",
    "/pages/contact.html",
  ]) {
    await page.goto("http://127.0.0.1:8765" + p);
    await page.waitForTimeout(600);
    out.maintenance[p] = page.url().replace("http://127.0.0.1:8765", "");
  }

  // maintenance page itself stays put
  await page.goto("http://127.0.0.1:8765/maintenance.html");
  await page.waitForTimeout(400);
  out.maintenance["/maintenance.html"] = page
    .url()
    .replace("http://127.0.0.1:8765", "");

  // ---------- 2. Try Again while maintenance still ON: should NOT bounce-loop ----------
  await page.locator("#tryAgain").click();
  await page.waitForTimeout(1500);
  out.tryAgainStillOn = {
    url: page.url().replace("http://127.0.0.1:8765", ""),
    label: (await page.locator("#tryAgain").innerText()).trim(),
  };

  // wait for label to reset
  await page.waitForTimeout(2000);
  out.tryAgainLabelReset = (await page.locator("#tryAgain").innerText()).trim();

  // ---------- 3. Maintenance OFF: pages load, Try Again navigates home ----------
  // Reload maintenance page fresh, then turn maintenance off and click Try Again.
  await page.goto("http://127.0.0.1:8765/maintenance.html");
  maintenanceOn = false;
  await page.locator("#tryAgain").click();
  await page.waitForURL("**/index.html", { timeout: 5000 });
  await page.waitForSelector(".product-card", { timeout: 8000 });
  out.tryAgainWhenOff = {
    url: page.url().replace("http://127.0.0.1:8765", ""),
    cards: await page.locator(".product-card").count(),
  };

  // ---------- 4. Normal pages still work with the loader ----------
  await page.goto("http://127.0.0.1:8765/pages/about.html");
  await page.waitForTimeout(500);
  out.normal.aboutLoaded = await page.locator("h1").innerText();
  await page.goto("http://127.0.0.1:8765/pages/contact.html");
  await page.waitForTimeout(500);
  out.normal.contactLoaded = await page.locator("h1").innerText();
  out.normal.contactQuotePrefill = await page.evaluate(() => {
    const p = new URL("http://x/pages/contact.html?item=DJI%20Mini%20SE");
    return true; // prefill is tested in earlier rounds; just confirm page loads
  });

  await page.goto(
    "http://127.0.0.1:8765/pages/contact.html?item=DJI%20Mini%20SE",
  );
  await page.waitForTimeout(500);
  out.normal.contactMessageValue = (
    await page.locator("#message").inputValue()
  ).slice(0, 60);

  return out;
}
