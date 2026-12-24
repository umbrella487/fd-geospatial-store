export default async function run(page) {
  const out = {};
  const favResponses = [];
  page.on("response", (r) => {
    if (/favicon|store-logo/i.test(r.url()))
      favResponses.push(
        r.status() + " " + r.url().replace("http://127.0.0.1:8765", ""),
      );
  });

  for (const p of [
    "/index.html",
    "/pages/instruments.html",
    "/pages/product.html?id=dji-mini-se",
    "/maintenance.html",
  ]) {
    await page.goto("http://127.0.0.1:8765" + p, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(700);
    out[p] = await page.evaluate(() => {
      const l = document.querySelector('link[rel="icon"]');
      return l
        ? { href: l.getAttribute("href"), type: l.getAttribute("type") }
        : null;
    });
  }
  out.favResponses = favResponses;
  return out;
}
