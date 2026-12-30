// ---------------------------------------------------------------------------
// POST /api/paystack-verify
//
// Body: { reference }
//
// The frontend calls this after the Paystack popup reports success. The server
// asks Paystack to verify the transaction and only marks the order PAID when:
//   - the Paystack status is "success"
//   - the currency is GHS
//   - the amount Paystack reports equals the order's server-computed total
//   - the reference matches the order
// When the order is paid it returns the fulfilment: download links are only
// released for digital items that are PAID (never for pending / failed).
// ---------------------------------------------------------------------------
import { sb, paystack, sbRpc, json, CORS_HEADERS } from "./_lib/paystack-common.mjs";

const withCors = (r) => ({ ...r, headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function loadOrder(reference) {
  const rows = await sb(`orders?paystack_reference=eq.${encodeURIComponent(reference)}&select=*`);
  return Array.isArray(rows) ? rows[0] : null;
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") return { statusCode: 204, headers: CORS_HEADERS, body: "" };
  if (event.httpMethod !== "POST") return withCors(json(405, { ok: false, error: "Method not allowed" }));

  let body;
  try { body = JSON.parse(event.body || "{}"); } catch (_) { return withCors(json(400, { ok: false, error: "Invalid JSON body" })); }
  const reference = String(body.reference || "").trim();
  if (!reference) return withCors(json(400, { ok: false, error: "reference is required." }));

  const order = await loadOrder(reference);
  if (!order) return withCors(json(404, { ok: false, error: "Order not found." }));

  // Already finalised — return the stored state (and never re-release downloads
  // for a non-paid order).
  if (order.status === "paid") {
    return withCors(json(200, { ok: true, status: "paid", orderRef: order.order_ref, fulfilment: await paidFulfilment(order) }));
  }

  let tx;
  try {
    const res = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);
    tx = res.data || {};
  } catch (e) {
    return withCors(json(502, { ok: false, error: "Could not reach Paystack to verify this payment. Please try again." }));
  }

  // --- verification rules ---------------------------------------------------
  const expectedPesewas = Math.round(Number(order.total) * 100);
  const amountOk = Number(tx.amount) === expectedPesewas;
  const currencyOk = String(tx.currency || "").toUpperCase() === String(order.currency || "GHS").toUpperCase();
  const refOk = String(tx.reference || "") === String(order.paystack_reference);
  const statusOk = String(tx.status || "").toLowerCase() === "success";

  if (statusOk && amountOk && currencyOk && refOk) {
    const meta = {
      id: tx.id,
      channel: tx.channel || "",
      gateway_response: tx.gateway_response || "",
      paid_at: tx.paid_at || "",
      authorization: tx.authorization
        ? { brand: tx.authorization.brand, bank: tx.authorization.bank, last4: tx.authorization.last4, channel: tx.authorization.channel }
        : null,
    };
    // Atomic: paid at most once + stock decrement once (duplicate verify /
    // webhook calls find it already paid and do nothing).
    try {
      await sbRpc("finalize_order_payment", {
        p_reference: reference,
        p_channel: tx.channel || "",
        p_meta: meta,
      });
    } catch (e) {
      return withCors(json(502, { ok: false, error: "Could not finalise the order. Please contact support with reference " + reference + "." }));
    }
    const fresh = await loadOrder(reference);
    return withCors(json(200, { ok: true, status: "paid", orderRef: fresh.order_ref, fulfilment: await paidFulfilment(fresh) }));
  }

  // Not successful: failed if Paystack says failed / the attempt is over,
  // otherwise leave it pending (abandoned, or not yet confirmed).
  const failed = ["failed", "abandoned", "reversed"].includes(String(tx.status || "").toLowerCase());
  if (failed) {
    try { await sbRpc("fail_order_payment", { p_reference: reference, p_meta: { id: tx.id, gateway_response: tx.gateway_response || "", status: tx.status || "" } }); } catch (_) {}
    return withCors(json(200, { ok: false, status: "failed", error: tx.gateway_response || "Payment was not completed." }));
  }

  return withCors(json(200, { ok: false, status: "pending", error: "Payment is not confirmed yet." }));
}

// Only for a PAID order: the digital products the customer paid for.
async function paidFulfilment(order) {
  if (order.status !== "paid") return [];
  const digital = (order.items || []).filter((i) => i.is_digital && i.product_id);
  if (!digital.length) return [];
  const ids = digital.map((i) => `"${String(i.product_id).replace(/"/g, '\\"')}"`).join(",");
  let rows = [];
  try { rows = await sb(`product_downloads?select=product_id,download_url&product_id=in.(${ids})`); } catch (_) { rows = []; }
  const urlById = new Map((rows || []).map((r) => [r.product_id, r.download_url]));
  return digital.map((i) => ({
    product_id: i.product_id,
    name: i.name,
    // The download URL is released only here, after payment is verified.
    download_url: urlById.get(i.product_id) || "",
  }));
}