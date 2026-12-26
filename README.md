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

## Project Structure

```text
├── index.html                    # Storefront homepage
├── maintenance.html              # Maintenance-mode landing page
├── css/
│   └── styles.css                # Clean, minimalist store styling
├── js/
│   ├── app.js                    # Listing cards, filters, search, comparison table
│   └── supabase-config.js        # Supabase credentials, maintenance guard & catalog loader
└── pages/
    ├── geospatial-solutions.html # Software & Python GIS tools
    ├── equipment.html            # Survey equipment, Garmin GPS & drones
    ├── product.html              # Dynamic product detail view
    ├── about.html
    └── contact.html              # Quote & inquiry page
```

## Catalog data

Product data (schema, RLS policies, and seed) lives in the Supabase project for this
store, not in this repository.
