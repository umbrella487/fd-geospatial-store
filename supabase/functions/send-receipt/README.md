# send-receipt — Supabase Edge Function

Emails an order receipt, and for paid digital products the download link(s), to
the customer who just checked out.

## Deploy

With the [Supabase CLI](https://supabase.com/docs/guides/cli) linked to your project:

```bash
supabase functions deploy send-receipt --no-verify-jwt
supabase secrets set RESEND_API_KEY=re_xxxxxxxx \
  MAIL_FROM="FD Geospatial Store <orders@yourdomain.com>" \
  ORDER_BCC="you@yourdomain.com"
```

- `RESEND_API_KEY` (required) — API key from [Resend](https://resend.com).
- `MAIL_FROM` (required) — verified sender, e.g. `FD Geospatial Store <orders@yourdomain.com>`.
  Until your domain is verified in Resend you can use `onboarding@resend.dev` for testing.
- `ORDER_BCC` (optional) — comma-separated addresses that receive a copy of every order.

`--no-verify-jwt` lets the static storefront call the function with the
publishable key only. The function validates its own input; if you'd rather
require a JWT, drop the flag and add the anon key as a Bearer token.

## Enable it in the storefront

Edit `js/supabase-config.js`:

```js
mailEndpoint: "https://<project-ref>.supabase.co/functions/v1/send-receipt",
mailAnonKey: "", // only needed if you keep JWT verification on
```

With `mailEndpoint` set, the checkout drawer posts the order to this function
and shows "Download link sent to …". With it empty, the drawer shows the
download link inline and says automated email is not configured.

## Request body

Sent by `js/notify.js`:

```json
{
  "orderRef": "FD-ABC123",
  "to": "customer@example.com",
  "name": "Ama Boateng",
  "phone": "0244000000",
  "address": "12 Accra Road",
  "notes": "Deliver mornings",
  "totalLabel": "GHS 1,000.00",
  "method": "mtn_momo",
  "hasPhysical": false,
  "items": [{ "name": "GeoCoordTrans", "downloadUrl": "https://…" }]
}
```

`address`/`notes` are only included in the email when present. `downloadUrl`
is only rendered if it is an `http(s)` URL — anything else (e.g. `javascript:`)
is stripped.

## Responses

| Status | Body                            | Meaning                  |
| ------ | ------------------------------- | ------------------------ |
| 200    | `{ "ok": true }`                | Email accepted by Resend |
| 400    | `{ "ok": false, "error": "…" }` | Invalid body / email     |
| 405    | `{ "ok": false, "error": "…" }` | Not a POST/OPTIONS       |
| 500    | `{ "ok": false, "error": "…" }` | `RESEND_API_KEY` missing |
| 502    | `{ "ok": false, "error": "…" }` | Resend rejected the send |

## Swapping providers

`sendWithResend()` is the only Resend-specific code — replace it with a
SendGrid/Postmark call and leave the handler unchanged.
