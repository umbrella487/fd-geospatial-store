export default async function run(page) {
  const out = {};
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const p of [
    "/index.html",
    "/pages/instruments.html",
    "/pages/about.html",
    "/maintenance.html",
  ]) {
    await page.goto("http://127.0.0.1:8765" + p, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(500);
    out[p] = await page.evaluate(() => {
      const i = document.querySelector(".brand-logo");
      if (!i) return { present: false };
      const r = i.getBoundingClientRect();
      return {
        complete: i.complete,
        natural: i.naturalWidth,
        rendered: Math.round(r.width) + "x" + Math.round(r.height),
      };
    });
  }
  out.errors = errors;
  return out;
}
