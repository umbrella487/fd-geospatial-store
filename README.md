# FD Geospatial Store

A clean, modular web storefront for geospatial software tools, survey instruments, handheld GPS receivers, and reconnaissance drones. Powered by a live **Supabase** catalog with automatic offline fallback to local JSON/JS data.

## Features

- **Live Supabase Catalog** — Fetches product details directly from Supabase (`public.products`) via REST API, with automatic fallback to `data/catalog.js` / `data/catalog.json` if offline or unconfigured.
- **Inventory & Availability Badges** — Supports `in_stock`, `low_stock`, `out_of_stock`, and `archived` states with automatic **In Stock**, **Low Stock**, and **Out of Stock** badges and disabled checkout/quote buttons when unavailable.
- **Filter & Search** — Category filter pills and live client-side search across product cards.
- **Rich Product Detail Pages** — Dynamic `pages/product.html?id=...` pages with specifications, highlights, screenshot lightbox preview, ratings, and additional info.
- **Direct Free Downloads** — Open-source geospatial Python tools link directly to downloadable GitHub ZIP archives.

## Project Structure

```text
├── index.html                    # Storefront homepage
├── css/
│   └── styles.css                # Clean, minimalist store styling
├── data/
│   ├── catalog.js                # Local JS catalog fallback (13 items)
│   └── catalog.json              # Local JSON catalog fallback
├── js/
│   ├── app.js                    # Navigation, filters, search, lightbox
│   └── supabase-config.js        # Supabase credentials & catalog loader
├── pages/
│   ├── geospatial-solutions.html # Software & Python GIS tools
│   ├── instruments.html          # Survey hardware, Garmin GPS & drones
│   ├── product.html              # Dynamic product detail view
│   ├── about.html
│   └── contact.html              # Quote & inquiry page
└── supabase/
    └── schema_and_seed.sql       # Table schema, RLS policies & 13-item seed