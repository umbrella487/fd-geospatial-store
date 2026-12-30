// ---------------------------------------------------------------------------
// POST /api/paystack-initialize
//
// Body: { items: [{ id, qty }], customer: { name, email, phone, address, notes },
//         channel: "card" | "mobile_money" }
//
// The browser sends ONLY product ids and quantities. The server reads the real
// price, status and stock from Supabase, recomputes the total (GHS -> pesewas),
// creates a PENDING order with a unique reference, initialises the Paystack
// transaction and returns the access_code for the popup (resumeTransaction).
// ---------------------------------------------------------------------------
import { randomBytes } from "node:crypto";
import {
  sb,
  paystack,
  isDigitalProduct,
  statusOf,
  moneyLabel,
  json,
  CORS_HEADERS,
} from "./_lib/paystack-common.mjs";

const CHANNELS = {
  card: ["card"],
  mobile_money: ["mobile_money"],
};

function normalizeQty(q) {
  const n = Number(q);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function newReference() {
  // unique, human-readable reference shared with Paystack
  const rand = randomBytes(4).toString("hex").toUpperCase();
  return "FD-" + Date.now().toString(36).toUpperCase() + "-" + rand;
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS")
    return { statusCode: 204, headers: CORS_HEADERS, body: "" };
  if (event.httpMethod !== "POST")
    return {
      ...json(405, { error: "Method not allowed" }),
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    };

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch (_) {
    return {
      ...json(400, { error: "Invalid JSON body" }),
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    };
  }

  const rawItems = Array.isArray(body.items) ? body.items : [];
  const customer =
    body.customer && typeof body.customer === "object" ? body.customer : {};
  const channel = CHANNELS[body.channel] ? body.channel : null;

  const fail = (status, message, extra) => ({
    ...json(status, { ok: false, error: message, ...extra }),
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });

  if (!rawItems.length) return fail(400, "Your cart is empty.");
  if (!channel)
    return fail(400, "Choose a payment method (card or mobile money).");
  const email = String(customer.email || "")
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return fail(400, "A valid email address is required for the receipt.");
  if (!String(customer.name || "").trim())
    return fail(400, "Your full name is required.");
  if (!String(customer.phone || "").trim())
    return fail(400, "Your telephone number is required.");

  // Merge duplicate ids, keep the client's order.
  const wanted = new Map();
  for (const it of rawItems) {
    const id = String((it && it.id) || "").trim();
    const qty = normalizeQty(it && it.qty);
    if (!id || qty <= 0) return fail(400, "An item in the cart is invalid.");
    wanted.set(id, (wanted.get(id) || 0) + qty);
  }

  // --- Read the products from Supabase (never trust client prices) ----------
  const ids = [...wanted.keys()];
  const inList = ids.map((id) => `"${id.replace(/"/g, '\\"')}"`).join(",");
  let products;
  try {
    products = await sb(
      `products?select=id,name,price,currency,status,stock_qty,fulfillment_type,is_digital,isDigital&id=in.(${inList})`,
    );
  } catch (e) {
    return fail(502, "Could not load the catalogue. Please try again.");
  }
  const byId = new Map((products || []).map((p) => [p.id, p]));

  // Build the priced lines + reject anything not purchasable.
  const lines = [];
  const unavailable = [];
  let hasDigital = false;
  let hasPhysical = false;

  for (const [id, qty] of wanted) {
    const p = byId.get(id);
    if (!p) {
      unavailable.push({ id, reason: "not_found" });
      continue;
    }
    const status = statusOf(p);
    if (status === "archived") {
      unavailable.push({ id, name: p.name, reason: "archived" });
      continue;
    }
    if (status === "out_of_stock") {
      unavailable.push({ id, name: p.name, reason: "out_of_stock" });
      continue;
    }
    if (status === "free") {
      unavailable.push({ id, name: p.name, reason: "free" });
      continue;
    } // free tools aren't paid
    const price =
      p.price === null || p.price === undefined ? NaN : Number(p.price);
    if (!Number.isFinite(price) || price < 0) {
      unavailable.push({ id, name: p.name, reason: "no_price" });
      continue;
    }
    const digital = isDigitalProduct(p);
    if (digital && qty !== 1) {
      unavailable.push({ id, name: p.name, reason: "digital_qty" });
      continue;
    }
    if (!digital && status !== "pre_order") {
      const stock = Number(p.stock_qty || 0);
      if (qty > stock) {
        unavailable.push({
          id,
          name: p.name,
          reason: "insufficient_stock",
          available: stock,
        });
        continue;
      }
    }
    if (digital) hasDigital = true;
    else hasPhysical = true;
    lines.push({
      product_id: p.id,
      name: p.name,
      qty,
      unit_price: price,
      line_total: Number((price * qty).toFixed(2)),
      is_digital: digital,
      pre_order: status === "pre_order" ? true : false,
    });
  }

  if (unavailable.length) {
    return fail(409, "Some items in your cart are no longer available.", {
      unavailable,
      ok: false,
    });
  }
  if (!lines.length) return fail(400, "Nothing to pay for.");

  const currency = "GHS";
  const total = lines.reduce((s, l) => s + l.line_total, 0);
  const amountPesewas = Math.round(total * 100); // GHS -> pesewas
  if (!Number.isInteger(amountPesewas) || amountPesewas <= 0)
    return fail(400, "The order total is invalid.");

  const reference = newReference();
  const orderRef = reference;
  const totalLabel = moneyLabel(total, currency);

  // --- Create the PENDING order (service role; the browser never writes) ----
  const orderRow = {
    order_ref: orderRef,
    paystack_reference: reference,
    items: lines,
    total,
    currency,
    total_label: totalLabel,
    payment_method: body.channel,
    has_physical: hasPhysical,
    address: hasPhysical ? String(customer.address || "").trim() : "",
    notes: String(customer.notes || "").trim(),
    status: "pending",
    paystack_channel: "",
  };

  // Optional: attach the order to the signed-in Supabase user (JWT in the
  // Authorization header), otherwise it's a guest order (user_id null).
  const auth = event.headers.authorization || event.headers.Authorization || "";
  let userId = null;
  if (/^Bearer\s+/i.test(auth)) {
    const token = auth.replace(/^Bearer\s+/i, "");
    try {
      const supabaseUrl = process.env.SUPABASE_URL.replace(/\/+$/, "");
      const r = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: process.env.SUPABASE_PUBLISHABLE_KEY || "",
          Authorization: `Bearer ${token}`,
        },
      });
      if (r.ok) {
        const u = await r.json();
        if (u && u.id) userId = u.id;
      }
    } catch (_) {
      /* guest order */
    }
  }
  if (userId) orderRow.user_id = userId;

  try {
    await sb("orders", {
      method: "POST",
      body: orderRow,
      headers: { Prefer: "return=representation" },
    });
  } catch (e) {
    return fail(502, "Could not create the order. Please try again.");
  }

  // --- Initialise the Paystack transaction with the SERVER-calculated amount -
  const siteUrl = (
    process.env.URL ||
    process.env.DEPLOY_PRIME_URL ||
    ""
  ).replace(/\/+$/, "");
  const callbackUrl = siteUrl
    ? `${siteUrl}/pages/account.html?paid=${encodeURIComponent(reference)}`
    : undefined;

  try {
    const init = await paystack("/transaction/initialize", {
      method: "POST",
      body: {
        email,
        amount: amountPesewas,
        currency,
        reference,
        channels: CHANNELS[channel],
        callback_url: callbackUrl,
        metadata: {
          order_ref: orderRef,
          customer_name: String(customer.name || "").trim(),
          phone: String(customer.phone || "").trim(),
          has_digital: hasDigital,
        },
      },
    });

    const data = init && init.data ? init.data : {};
    if (!data.access_code)
      return fail(502, "Paystack did not return a payment session.");

    return {
      ...json(200, {
        ok: true,
        reference,
        orderRef,
        access_code: data.access_code,
        amount: amountPesewas,
        currency,
        total,
        totalLabel,
      }),
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
    };
  } catch (e) {
    // Paystack refused to initialise -> mark the order failed (no payment happened).
    try {
      await sb(
        "orders?paystack_reference=eq." + encodeURIComponent(reference),
        { method: "PATCH", body: { status: "failed" } },
      );
    } catch (_) {}
    return fail(502, "Paystack could not start the payment. Please try again.");
  }
}
