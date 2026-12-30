// ---------------------------------------------------------------------------
// POST /api/paystack-webhook   (Paystack → your server, not the browser)
//
// Security:
//   * x-paystack-signature must equal HMAC-SHA512(raw body, PAYSTACK_SECRET_KEY)
//     in hex — a wrong/missing signature is rejected with 401 and nothing changes.
//   * Idempotency: every event id is inserted into paystack_events (PK). The
//     PK conflict means a re-delivered event is ignored (return 200) — and the
//     paid transition itself is also one-time (finalize_order_payment only
//     pays a non-paid order and decrements stock once).
//
// Handled events:
//   charge.success -> verify amount/currency/reference, then mark order paid
//   charge.failed  -> mark order failed (only if it is still pending)
// Any other event is acknowledged with 200 (nothing to do).
//
// Add this URL in Paystack Dashboard → Settings → API & Webhooks → Webhook URL:
//   https://<site>/api/paystack-webhook
// ---------------------------------------------------------------------------
import { sb, sbRpc, validSignature, json } from "./_lib/paystack-common.mjs";

export async function handler(event) {
  if (event.httpMethod !== "POST") return json(405, { ok: false, error: "Method not allowed" });

  // Netlify gives the raw body in event.body (base64 when isBase64Encoded).
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body || "", "base64").toString("utf8")
    : (event.body || "");
  const signature = event.headers["x-paystack-signature"] || event.headers["X-Paystack-Signature"] || "";

  if (!validSignature(raw, signature)) {
    // fake / missing signature — reject and do not touch any order
    return json(401, { ok: false, error: "Invalid signature" });
  }

  let payload;
  try { payload = JSON.parse(raw); } catch (_) { return json(400, { ok: false, error: "Invalid JSON" }); }

  const eventType = String(payload.event || "");
  const data = payload.data || {};
  const reference = String(data.reference || "");
  // Event id: Paystack sends one; fall back to a deterministic id.
  const eventId = String(payload.id || data.id || `${eventType}:${reference}:${data.status || ""}`);

  // --- idempotency: claim the event id; a duplicate insert returns no row ---
  let claimed = [];
  try {
    claimed = await sb("paystack_events", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: { event_id: eventId, reference, event_type: eventType, payload },
    });
  } catch (e) {
    // Unique violation (409) / PostgREST 23505 = already seen -> ignore
    if (e.status === 409 || (e.data && e.data.code === "23505")) {
      return json(200, { ok: true, duplicate: true });
    }
    // DB problem: return 500 so Paystack retries later.
    return json(500, { ok: false, error: "Could not record the event" });
  }
  if (!Array.isArray(claimed) || claimed.length === 0) {
    return json(200, { ok: true, duplicate: true });
  }

  // --- handle the event -----------------------------------------------------
  try {
    if (eventType === "charge.success") {
      const rows = await sb(`orders?paystack_reference=eq.${encodeURIComponent(reference)}&select=*`);
      const order = Array.isArray(rows) ? rows[0] : null;
      if (!order) return json(200, { ok: true, ignored: "unknown reference" });

      const expectedPesewas = Math.round(Number(order.total) * 100);
      const amountOk = Number(data.amount) === expectedPesewas;
      const currencyOk = String(data.currency || "").toUpperCase() === String(order.currency || "GHS").toUpperCase();
      const statusOk = String(data.status || "").toLowerCase() === "success";
      if (!(amountOk && currencyOk && statusOk)) {
        // never mark paid on a mismatch
        return json(200, { ok: true, ignored: "verification mismatch" });
      }

      // Atomic one-time paid transition + one-time stock decrement.
      await sbRpc("finalize_order_payment", {
        p_reference: reference,
        p_channel: data.channel || "",
        p_meta: {
          id: data.id,
          channel: data.channel || "",
          gateway_response: data.gateway_response || "",
          paid_at: data.paid_at || "",
        },
      });
      return json(200, { ok: true, status: "paid", orderRef: order.order_ref });
    }

    if (eventType === "charge.failed") {
      await sbRpc("fail_order_payment", {
        p_reference: reference,
        p_meta: { id: data.id, gateway_response: data.gateway_response || "", status: data.status || "failed" },
      });
      return json(200, { ok: true, status: "failed" });
    }

    return json(200, { ok: true, ignored: eventType || "no event" });
  } catch (e) {
    // Return 500 so Paystack retries the delivery; the event row will be
    // removed so the retry is processed again.
    try { await sb(`paystack_events?event_id=eq.${encodeURIComponent(eventId)}`, { method: "DELETE" }); } catch (_) {}
    return json(500, { ok: false, error: "Event processing failed" });
  }
}