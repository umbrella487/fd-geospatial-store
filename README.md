# FD Geospatial Store

A clean, modular web storefront for geospatial software tools, survey equipment, handheld GPS receivers, and reconnaissance drones. Powered by a live **Supabase** catalog.

## Features

- **Live Supabase Catalog** — Fetches product details from the split catalog tables (`products`, `product_pages`, `product_specs`, `product_highlights`, `product_screenshots`, `product_ratings`, `product_reviews`, `product_info`) via REST API. There is no static fallback: if the catalog can't be loaded, each page shows an error message with a retry button.
- **Short-lived Cache** — The last good response is kept in `sessionStorage` for a few minutes to avoid re-fetching on every page view (configurable via `cacheMinutes`).
- **Maintenance Mode** — Set `maintenance: true` in `js/supabase-config.js` to redirect every page to `maintenance.html`.
- **Inventory & Availability Badges** — Supports `in_stock`, `low_stock`, `out_of_stock`, and `archived` states with automatic **In Stock**, **Low Stock**, and **Out of Stock** badges and disabled checkout/quote buttons when unavailable.
- **Filter & Search** — Category filter pills and live client-side search across product cards.
- **Rich Product Detail Pages** — Dynamic `pages/product.html?id=...` pages with specifications, highlights, screenshot lightbox preview, ratings, and additional info.
- **Direct Free Downloads** — Open-source geospatial Python tools link directly to downloadable GitHub ZIP archives.
- **Cart & Checkout** — Add-to-cart drawer with Mobile Money (MTN, Telecel Cash) and bank card (Visa, Mastercard) payment options.
- **Customer Account** — Browser-local profile (name, email, phone, delivery address, Mobile Money number) that pre-fills checkout, plus order history.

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
    ├── product_entry.sql         # Template for adding a product
    └── functions/send-receipt/   # Optional receipt email Edge Function
```

## Catalog data

Product data (schema, RLS policies, and seed) lives in the Supabase project for this
store, not in this repository.
