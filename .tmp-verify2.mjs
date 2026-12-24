export default async function run(page) {
  const out = {};
  const errors = [];
  const bad = [];
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("CONSOLE: " + m.text().slice(0, 140));
  });
  page.on("response", (r) => {
    if (r.status() >= 400 && !r.url().endsWith("favicon.ico"))
      bad.push(r.status() + " " + r.url());
  });

  // ---------- 1. Logo on every page ----------
  out.logo = {};
  for (const p of [
    "/index.html",
    "/pages/geospatial-solutions.html",
    "/pages/instruments.html",
    "/pages/product.html?id=dji-mini-se",
    "/pages/about.html",
    "/pages/contact.html",
    "/maintenance.html",
  ]) {
    await page.goto("http://127.0.0.1:8765" + p);
    await page.waitForTimeout(600);
    out.logo[p] = await page.evaluate(() => {
      const img = document.querySelector(".brand-logo");
      if (!img) return { present: false };
      const r = img.getBoundingClientRect();
      return {
        present: true,
        complete: img.complete,
        natural: img.naturalWidth,
        rendered: Math.round(r.width) + "x" + Math.round(r.height),
      };
    });
  }

  // ---------- 2. Checkout: momo toggle ----------
  await page.goto("http://127.0.0.1:8765/pages/product.html?id=geocoordtrans");
  await page.waitForSelector(".detail-meta h1");
  await page.evaluate(() => {
    try {
      localStorage.removeItem("fd_store_cart_v1");
    } catch (_) {}
  });
  await page.reload();
  await page.waitForSelector(".detail-meta h1");
  await page.locator("#buyNowBtn").click();
  await page.waitForTimeout(400);

  out.initial = {
    switchPresent: await page.locator("#momoSameSwitch").count(),
    switchChecked: await page
      .locator("#momoSameSwitch")
      .isChecked()
      .catch(() => null),
    momoInputShown: await page.locator('[data-field="momoNumber"]').count(),
    hint: (
      await page
        .locator("#momoUsingPhone")
        .innerText()
        .catch(() => "")
    ).trim(),
  };

  // Fill customer fields (phone) and check the hint updates live
  await page.locator('[data-field="fullName"]').fill("Ama Boateng");
  await page.locator('[data-field="email"]').fill("ama@example.com");
  await page.locator('[data-field="phone"]').fill("0244000000");
  await page.waitForTimeout(150);
  out.afterPhone = {
    hint: (
      await page
        .locator("#momoUsingPhone")
        .innerText()
        .catch(() => "")
    ).trim(),
    momoInputShown: await page.locator('[data-field="momoNumber"]').count(),
  };

  // Toggle OFF -> momo input appears, hint gone
  await page.locator("#momoSameSwitch").click();
  await page.waitForTimeout(300);
  out.toggledOff = {
    switchChecked: await page.locator("#momoSameSwitch").isChecked(),
    momoInputShown: await page.locator('[data-field="momoNumber"]').count(),
    hintShown: await page.locator("#momoUsingPhone").count(),
    phoneKept: await page.locator('[data-field="phone"]').inputValue(),
  };

  // Toggle back ON -> input hidden again
  await page.locator("#momoSameSwitch").click();
  await page.waitForTimeout(300);
  out.toggledOn = {
    momoInputShown: await page.locator('[data-field="momoNumber"]').count(),
    hint: (
      await page
        .locator("#momoUsingPhone")
        .innerText()
        .catch(() => "")
    ).trim(),
  };

  // Pay using phone (no momo typed) -> should succeed
  await page.locator("#checkoutPayBtn").click();
  await page.waitForTimeout(1500);
  out.payWithPhone = {
    alert: (
      await page
        .locator(".checkout-alert")
        .innerText()
        .catch(() => "")
    )
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120),
    success: await page.locator(".checkout-alert.is-success").count(),
  };

  // Toggle OFF with empty momo -> validation should block
  await page.evaluate(() => {
    try {
      localStorage.removeItem("fd_store_cart_v1");
    } catch (_) {}
  });
  await page.reload();
  await page.waitForSelector(".detail-meta h1");
  await page.locator("#buyNowBtn").click();
  await page.waitForTimeout(400);
  await page.locator('[data-field="fullName"]').fill("Ama Boateng");
  await page.locator('[data-field="email"]').fill("ama@example.com");
  await page.locator('[data-field="phone"]').fill("0244000000");
  await page.locator("#momoSameSwitch").click();
  await page.waitForTimeout(300);
  await page.locator("#checkoutPayBtn").click();
  await page.waitForTimeout(400);
  out.validationOff = (
    await page
      .locator(".checkout-alert")
      .innerText()
      .catch(() => "")
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);

  // Card payment selected -> no switch
  await page.locator('[data-pay="visa"]').click();
  await page.waitForTimeout(300);
  out.cardSelected = {
    switchShown: await page.locator("#momoSameSwitch").count(),
    note: (
      await page
        .locator(".pay-note")
        .innerText()
        .catch(() => "")
    ).slice(0, 50),
  };

  out.errors = errors;
  out.badRequests = bad;
  return out;
}
