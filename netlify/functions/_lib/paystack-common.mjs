// ---------------------------------------------------------------------------
// Shared server-side helpers for the Paystack Netlify Functions.
//
// Secrets come ONLY from Netlify environment variables:
//   PAYSTACK_SECRET_KEY        (sk_test_... / sk_live_...)  -- never in the repo
//   SUPABASE_URL               (same project URL as the front-end)
//   SUPABASE_SERVICE_ROLE_KEY  (server-only; bypasses RLS to write orders)
//
// The browser only ever sees the Paystack PUBLIC key (pk_...) and the
// Supabase publishable key. Nothing here is exposed to the client.
// ---------------------------------------------------------------------------

import crypto from "node:crypto";

export function env(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

const SUPABASE_URL = () => env("SUPABASE_URL").replace(/\/+$/, "");
const SERVICE_KEY = () => env("SUPABASE_SERVICE_ROLE_KEY");

// --- Supabase REST with the service role (bypasses RLS) --------------------
// Two key formats are supported on a Supabase project:
//   * legacy service_role JWT (eyJ...)  -> PostgREST takes the role from
//     Authorization: Bearer <jwt>, so the key must also be sent there.
//   * new secret key (sb_secret_...)    -> NOT a JWT; docs say send it on the
//     `apikey` header only (Bearer would be parsed as a JWT and rejected 401).
// Send the key on `apikey` always, and add `Authorization: Bearer` only for a
// JWT key.
function serviceKeyHeaders() {
  const key = SERVICE_KEY();
  const headers = { apikey: key };
  // A JWT has three dot-separated parts and starts with "ey".
  if (/^ey[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}

export async function sb(path, { method = "GET", body, headers = {} } = {}) {
  const res = await fetch(`${SUPABASE_URL()}/rest/v1/${path}`, {
    method,
    headers: {
      ...serviceKeyHeaders(),
      "Content-Type": "application/json",
      Accept: "application/json",
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  if (!res.ok) {
    const err = new Error((data && (data.message || data.hint || data.error)) || `Supabase HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export async function sbRpc(fn, args) {
  return sb(`rpc/${fn}`, { method: "POST", body: args || {} });
}

// --- Paystack REST ----------------------------------------------------------
export async function paystack(path, { method = "GET", body } = {}) {
  const res = await fetch(`https://api.paystack.co${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env("PAYSTACK_SECRET_KEY")}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
  if (!res.ok || !data || data.status === false) {
    const err = new Error((data && (data.message || `Paystack HTTP ${res.status}`)) || `Paystack HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// --- Webhook signature: HMAC-SHA512 of the raw body, hex, constant-time ----
export function validSignature(rawBody, signature) {
  if (!signature || typeof signature !== "string") return false;
  const expected = crypto.createHmac("sha512", env("PAYSTACK_SECRET_KEY")).update(rawBody).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.toLowerCase(), "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// --- Status rules (mirror of js/supabase-config.js window.StoreStatus) ------
// Kept server-side so the price / availability check never trusts the browser.
export function isDigitalProduct(p) {
  return p.fulfillment_type === "digital" || p.is_digital === true || p.isDigital === true;
}

// Effective label for a product row as stored in Supabase (products.status).
export function statusOf(p) {
  const s = p.status;
  if (s === "archived" || s === "pre_order" || s === "out_of_stock") return s;
  if (isDigitalProduct(p)) {
    if (s === "free" || s === "premium") return s;
    // Not yet re-labelled: price 0 -> free, priced -> premium.
    const price = p.price === null || p.price === undefined ? null : Number(p.price);
    return price === null || isNaN(price) || price <= 0 ? "free" : "premium";
  }
  return "in_stock";
}

export function moneyLabel(amount, currency = "GHS") {
  return `${currency} ${Number(amount || 0).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function json(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extraHeaders },
    body: JSON.stringify(body),
  };
}

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};