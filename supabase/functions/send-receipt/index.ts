// ---------------------------------------------------------------------------
// Supabase Edge Function: send-receipt
//
// Emails an order receipt — and, for paid digital products, the download
// link(s) — to the customer who just checked out.
//
// Deploy (from the project root, with the Supabase CLI):
//
//   supabase functions deploy send-receipt --no-verify-jwt
//   supabase secrets set RESEND_API_KEY=re_xxx MAIL_FROM="FD Geospatial Store <orders@yourdomain>"
//
// Then point the storefront at it in js/supabase-config.js:
//
//   mailEndpoint: "https://<project-ref>.supabase.co/functions/v1/send-receipt"
//
// Request JSON (sent by js/notify.js):
//   { orderRef, to, name, phone?, address?, notes?, totalLabel, method,
//     hasPhysical, items: [{ name, downloadUrl? }] }
//
// Response: 200 { ok: true } on success, 4xx/5xx { ok: false, error } otherwise.
//
// Uses Resend (https://resend.com) — swap sendWithResend() for SendGrid/Postmark
// without touching the handler.
// ---------------------------------------------------------------------------

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const MAIL_FROM = Deno.env.get("MAIL_FROM") ?? "FD Geospatial Store <onboarding@resend.dev>";
// Comma-separated list of addresses that get a copy of every order (optional).
const ORDER_BCC = (Deno.env.get("ORDER_BCC") ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// The storefront is static (any origin) so this function answers CORS pre-flight
// requests itself. Lock it down to your own domains in production if you want.
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface OrderItem {
  name: string;
  downloadUrl?: string;
}

interface OrderPayload {
  orderRef: string;
  to: string;
  name?: string;
  phone?: string;
  address?: string;
  notes?: string;
  totalLabel: string;
  method?: string;
  hasPhysical?: boolean;
  items: OrderItem[];
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isHttpUrl(value: unknown): boolean {
  return typeof value === "string" && /^https?:\/\//i.test(value.trim());
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

const METHOD_LABELS: Record<string, string> = {
  mtn_momo: "MTN Mobile Money",
  telecel_cash: "Telecel Cash",
  at_money: "AT Money",
  visa: "Visa",
  mastercard: "Mastercard",
};

// ---------------------------------------------------------------------------
// Email body
// ---------------------------------------------------------------------------

function buildEmailHtml(order: OrderPayload): { subject: string; html: string; text: string } {
  const firstName = (order.name || "").trim().split(/\s+/)[0] || "customer";
  const items = Array.isArray(order.items) ? order.items : [];
  const digitalItems = items.filter((i) => isHttpUrl(i.downloadUrl));
  const hasDigital = digitalItems.length > 0;

  const subject = hasDigital
    ? `Your download — ${order.orderRef}`
    : `Order confirmation — ${order.orderRef}`;

  const itemRows = items
    .map((item) => {
      const link = isHttpUrl(item.downloadUrl)
        ? `<br><a href="${escapeHtml(item.downloadUrl)}" style="color:#0067c0;font-weight:600;">Download now</a>`
        : "";
      return `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #e5e7eb;font-size:14px;color:#111827;">${escapeHtml(item.name)}${link}</td>
      </tr>`;
    })
    .join("");

  const shipping = order.hasPhysical
    ? `<p style="margin:0 0 4px;font-size:13px;color:#6b7280;">Delivery address</p>
       <p style="margin:0 0 12px;font-size:14px;color:#111827;">${escapeHtml(order.address || "")}</p>`
    : "";

  const notes = order.notes
    ? `<p style="margin:0 0 4px;font-size:13px;color:#6b7280;">Notes</p>
       <p style="margin:0 0 12px;font-size:14px;color:#111827;">${escapeHtml(order.notes)}</p>`
    : "";

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f3f3f3;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;">
      <h1 style="margin:0 0 4px;font-size:20px;color:#111827;">FD Geospatial Store</h1>
      <p style="margin:0 0 24px;font-size:14px;color:#6b7280;">Order ${escapeHtml(order.orderRef)} &mdash; confirmed</p>

      <p style="margin:0 0 16px;font-size:15px;color:#111827;">Hi ${escapeHtml(firstName)},</p>
      <p style="margin:0 0 20px;font-size:15px;color:#374151;">
        Thank you for your payment. Here is a summary of your order.
      </p>

      <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">${itemRows}</table>

      <p style="margin:0 0 20px;font-size:16px;font-weight:700;color:#111827;">
        Total paid: ${escapeHtml(order.totalLabel)}
      </p>

      <p style="margin:0 0 4px;font-size:13px;color:#6b7280;">Payment method</p>
      <p style="margin:0 0 12px;font-size:14px;color:#111827;">${escapeHtml(
    METHOD_LABELS[order.method || ""] || order.method || "Unknown",
  )}</p>

      ${shipping}
      ${notes}

      <p style="margin:0 0 4px;font-size:13px;color:#6b7280;">Receipt delivered to</p>
      <p style="margin:0 0 24px;font-size:14px;color:#111827;">${escapeHtml(order.to)}</p>

      <p style="margin:0;font-size:12px;color:#9ca3af;border-top:1px solid #e5e7eb;padding-top:16px;">
        Questions? Reply to this email or use the contact page.<br>
        &copy; ${new Date().getFullYear()} FD Geospatial Store. All rights reserved.
      </p>
    </div>
  </body>
</html>`;

  const lines = [
    `Hi ${firstName},`,
    "",
    `Order ${order.orderRef} confirmed. Total paid: ${order.totalLabel}.`,
    "",
    ...items.map((i) => `- ${i.name}${isHttpUrl(i.downloadUrl) ? ` — download: ${i.downloadUrl}` : ""}`),
    "",
    `Payment method: ${METHOD_LABELS[order.method || ""] || order.method || "Unknown"}`,
  ];
  if (order.hasPhysical && order.address) lines.push(`Delivery address: ${order.address}`);
  if (order.notes) lines.push(`Notes: ${order.notes}`);
  lines.push("", `Receipt delivered to ${order.to}`, "", "— FD Geospatial Store");

  return { subject, html, text: lines.join("\n") };
}

// ---------------------------------------------------------------------------
// Resend
// ---------------------------------------------------------------------------

async function sendWithResend(order: OrderPayload, mail: { subject: string; html: string; text: string }) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: MAIL_FROM,
      to: [order.to],
      bcc: ORDER_BCC.length ? ORDER_BCC : undefined,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Resend returned ${res.status}: ${detail.slice(0, 300)}`);
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return Response.json({ ok: false, error: "Method not allowed" }, { status: 405, headers: CORS_HEADERS });
  }

  if (!RESEND_API_KEY) {
    return Response.json(
      { ok: false, error: "RESEND_API_KEY is not set on the function." },
      { status: 500, headers: CORS_HEADERS },
    );
  }

  let order: OrderPayload;
  try {
    order = await req.json();
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON body" }, { status: 400, headers: CORS_HEADERS });
  }

  if (!order || typeof order.to !== "string" || !isValidEmail(order.to)) {
    return Response.json({ ok: false, error: "A valid 'to' email is required." }, { status: 400, headers: CORS_HEADERS });
  }
  if (!order.orderRef || !Array.isArray(order.items) || !order.totalLabel) {
    return Response.json(
      { ok: false, error: "orderRef, totalLabel and items are required." },
      { status: 400, headers: CORS_HEADERS },
    );
  }

  // Never let the caller inject arbitrary download URLs into an email.
  order.items = order.items
    .filter((i) => i && typeof i.name === "string")
    .map((i) => ({
      name: i.name.slice(0, 200),
      downloadUrl: isHttpUrl(i.downloadUrl) ? String(i.downloadUrl).trim() : undefined,
    }));

  try {
    await sendWithResend(order, buildEmailHtml(order));
    return Response.json({ ok: true }, { headers: CORS_HEADERS });
  } catch (err) {
    console.error("send-receipt failed:", err instanceof Error ? err.message : err);
    return Response.json(
      { ok: false, error: "Could not send the receipt email." },
      { status: 502, headers: CORS_HEADERS },
    );
  }
});
