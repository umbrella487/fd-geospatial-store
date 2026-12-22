export default async function run(page) {
  const out = {};

  // Simulate maintenance:true by rewriting the config script on the fly.
  await page.route("**/js/supabase-config.js", async (route) => {
    const res = await route.fetch();
    let body = await res.text();
    body = body.replace("maintenance:false", "maintenance:true");
    await route.fulfill({ response: res, body });
  });

  for (const url of [
    "http://127.0.0.1:8765/index.html",
    "http://127.0.0.1:8765/pages/instruments.html",
    "http://127.0.0.1:8765/pages/product.html?id=leica-ts15",
    "http://127.0.0.1:8765/pages/about.html",
    "http://127.0.0.1:8765/pages/contact.html",
  ]) {
    await page.goto(url);
    await page.waitForTimeout(700);
    out[url.replace("http://127.0.0.1:8765", "")] = page
      .url()
      .replace("http://127.0.0.1:8765", "");
  }

  // maintenance page itself should stay
  await page.goto("http://127.0.0.1:8765/maintenance.html");
  await page.waitForTimeout(400);
  out["maintenance.html"] = page.url().replace("http://127.0.0.1:8765", "");
  out.maintenanceTitle = await page.locator("h1").innerText();

  return out;
}
