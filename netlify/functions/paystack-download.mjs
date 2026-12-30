// ---------------------------------------------------------------------------
// GET /api/paystack-download?ref=<paystack_reference>&product=<product_id>
//
// Premium software download — only released when the order is PAID and it
// contains that digital product. The URL itself lives in product_downloads,
// a service-role-only table, so it is not readable from the public catalogue.
// Responds with 302 redirect to the file, or 403 when not paid.
// ---------------------------------------------------------------------------
import { sb, json } from "./_lib/paystack-common.mjs";

export async function handler(event) {
  if (event.httpMethod !== "GET") return json(405, { ok: false, error: "Method not allowed" });

  const q = event.queryStringParameters || {};
  const reference = String(q.ref || "").trim();
  const productId = String(q.product || "").trim();
  if (!reference || !productId) return json(400, { ok: false, error: "ref and product are required." });

  let order;
  try {
    const rows = await sb(`orders?paystack_reference=eq.${encodeURIComponent(reference)}&select=*`);
    order = Array.isArray(rows) ? rows[0] : null;
  } catch (_) {
    return json(502, { ok: false, error: "Could not load the order." });
  }
  if (!order || order.status !== "paid") return json(403, { ok: false, error: "This download is available only after a verified payment." });

  const item = (order.items || []).find((i) => i.product_id === productId && i.is_digital);
  if (!item) return json(403, { ok: false, error: "This product is not part of the paid order." });

  let dl;
  try {
    const rows = await sb(`product_downloads?product_id=eq.${encodeURIComponent(productId)}&select=download_url`);
    dl = Array.isArray(rows) ? rows[0] : null;
  } catch (_) {
    return json(502, { ok: false, error: "Could not load the download." });
  }
  if (!dl || !dl.download_url) return json(404, { ok: false, error: "No download is available for this product." });

  return {
    statusCode: 302,
    headers: { Location: dl.download_url, "Cache-Control": "no-store" },
    body: "",
  };
}