export default async function run(page) {
  const out = {};
  const errors = [];
  page.on("pageerror", (e) => errors.push("PAGEERROR: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("CONSOLE: " + m.text().slice(0, 140));
  });

  // Logo check (speed: wait for DOM only)
  out.logo = {};
  for (const p of [
    "/index.html",
    "/pages/geospatial-solutions.html",
    "/pages/instruments.html",
    "/pages/about.html",
    "/pages/contact.html",
    "/maintenance.html",
  ]) {
    await page.goto("http://127.0.0.1:8765" + p, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(300);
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

  // Checkout toggle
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
  await page.waitForTimeout(300);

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
  };

  await page.locator("#momoSameSwitch").click();
  await page.waitForTimeout(300);
  out.toggledOff = {
    switchChecked: await page.locator("#momoSameSwitch").isChecked(),
    momoInputShown: await page.locator('[data-field="momoNumber"]').count(),
    hintShown: await page.locator("#momoUsingPhone").count(),
    phoneKept: await page.locator('[data-field="phone"]').inputValue(),
    fullNameKept: await page.locator('[data-field="fullName"]').inputValue(),
  };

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

  // Toggle OFF with empty momo -> validation blocks
  await page.evaluate(() => {
    try {
      localStorage.removeItem("fd_store_cart_v1");
    } catch (_) {}
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".detail-meta h1", { timeout: 60000 });
  await page.locator("#buyNowBtn").click();
  await page.waitForSelector(".checkout-drawer.open");
  await page.waitForTimeout(300);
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
  return out;
}
