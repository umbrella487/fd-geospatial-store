# FD Geospatial Store

A clean, modular web storefront for geospatial software tools, survey equipment, handheld GPS receivers, and reconnaissance drones. Powered by a live **Supabase** catalog.

## Features

- **Live Supabase Catalog** — Fetches product details from the split catalog tables (`products`, `product_pages`, `product_specs`, `product_highlights`, `product_screenshots`, `product_ratings`, `product_reviews`, `product_info`) via REST API. There is no static fallback: if the catalog can't be loaded, each page shows an error message with a retry button.
- **Short-lived Cache** — The last good response is kept in `sessionStorage` for a few minutes to avoid re-fetching on every page view (configurable via `cacheMinutes`).
- **Maintenance Mode** — Set `maintenance: true` in `js/supabase-config.js` to redirect every page to `maintenance.html`.
- **Inventory & Availability Badges** — Status-driven labels and buttons. Software: `free` (**Free** + Download), `premium` (**Premium** + price + Buy), `archived`. Equipment: `in_stock` (**In Stock** + Add to Cart), `pre_order` (**Pre-Order**, marked pre-order in the cart), `out_of_stock` (**Out of Stock**, button disabled), `archived`. Archived items are hidden from the catalogue, search and filters; a direct link shows **Discontinued** with no buy/download button, while old orders keep working.
- **Filter & Search** — Category filter pills and live client-side search across product cards.
- **Rich Product Detail Pages** — Dynamic `pages/product.html?id=...` pages with specifications, highlights, screenshot lightbox preview, ratings, and additional info.
- **Direct Free Downloads** — Open-source geospatial Python tools link directly to downloadable GitHub ZIP archives.
- **Cart & Checkout** — Add-to-cart drawer with Mobile Money (MTN, Telecel Cash) and bank card (Visa, Mastercard) payment options.
- **Customer Account** — Supabase Auth sign-in (email + password), WebAuthn **passkeys**, and **two-factor** (TOTP authenticator app). Profile and order history live in `profiles` / `orders` tables with Row Level Security, and pre-fill checkout.

## Project Structure

```text
├── index.html                    # Storefront homepage
├── maintenance.html              # Maintenance-mode landing page
├── css/
│   └── styles.css                # Clean, minimalist store styling
├── imgs/
│   ├── store-logo.png            # Store logo / favicon
│   ├── payment/                  # MTN MoMo, Telecel Cash, Visa, Mastercard logos
│   └── product-images/           # Product icons and screenshots
├── js/
│   ├── app.js                    # Listing cards, filters, search, comparison table
│   ├── supabase-config.js        # Supabase credentials, maintenance guard & catalog loader
│   ├── cart.js                   # Cart state & money formatting
│   ├── checkout-drawer.js        # Cart & checkout drawer
│   ├── account.js                # Customer profile & order history
│   └── notify.js                 # Order saving & receipt email endpoint
├── pages/
│   ├── geospatial-solutions.html # Software & Python GIS tools
│   ├── equipment.html            # Survey equipment, Garmin GPS & drones
│   ├── product.html              # Dynamic product detail view
│   ├── account.html              # Customer profile & order history
│   ├── about.html
│   └── contact.html              # Quote & inquiry page
└── supabase/
    ├── schema_and_seed.sql       # Catalog schema, RLS policies & seed
    ├── auth_accounts.sql         # Customer accounts: profiles + orders tables, RLS & grants
    ├── fix_profile_grants.sql    # One-off patch: grants if the account tables lack them
    ├── status_labels_update.sql  # Migration: free/premium/pre_order status values
    ├── product_entry.sql         # Template for adding a product
    └── functions/send-receipt/   # Optional receipt email Edge Function
```

## Catalog data

Product data (schema, RLS policies, and seed) lives in the Supabase project for this
store, not in this repository.

## Customer accounts setup

1. Run `supabase/auth_accounts.sql` once in the Supabase SQL editor (creates `profiles` and `orders` with Row Level Security and their GRANTs). If you ran an earlier version of the file, run `supabase/fix_profile_grants.sql` to add the missing grants.
2. In Supabase Dashboard → Authentication → Providers: keep **Email** enabled, and enable **Passkeys** for passkey sign-in (the storefront uses Supabase's Passkeys API). **MFA/Two-Factor** must be enabled for authenticator-app (TOTP) two-factor; users set it up from the account page.
3. In Authentication → URL Configuration, set the Site URL to your Netlify domain and add `https://<your-domain>/pages/account.html` to Redirect URLs (used by password-reset emails).
4. Email confirmation: with “Confirm email” on, new accounts verify a 6-digit code shown on the account page.

## Payments (Paystack)

1. Run `supabase/paystack_orders.sql` once in the Supabase SQL editor (adds `paystack_reference`,
   `status` pending/paid/failed, the `paystack_events` idempotency table and the service-role-only
   `product_downloads` table; moves premium download URLs out of the public catalogue).
2. Set these **Netlify environment variables** (Site configuration → Environment variables):
   - `PAYSTACK_SECRET_KEY` — the Paystack secret key (`sk_test_…` for test mode). Never commit it.
   - `SUPABASE_URL` — the Supabase project URL.
   - `SUPABASE_SERVICE_ROLE_KEY` — the Supabase service role key (server-only).
   - `SUPABASE_PUBLISHABLE_KEY` — the publishable key (used to resolve a signed-in user from the token).
3. The **public** Paystack key goes in `js/supabase-config.js` → `paystackPublicKey` (`pk_test_…`).
4. Netlify Functions in `netlify/functions/`:
   - `POST /api/paystack-initialize` — recalculates the total from Supabase prices/stock, creates a
     pending order, initialises the Paystack transaction (GHS, pesewas).
   - `POST /api/paystack-verify` — verifies status/amount/currency before marking the order paid.
   - `POST /api/paystack-webhook` — validates `x-paystack-signature` (HMAC-SHA512) and ignores
     duplicate events (`paystack_events`). Add the URL in Paystack → Settings → API & Webhooks.
   - `GET /api/paystack-download?ref=…&product=…` — releases a premium download only for a paid order.
5. Paystack test cards / MoMo numbers: https://paystack.com/docs/payments/test-payments/
