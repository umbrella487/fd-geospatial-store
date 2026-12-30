// ---------------------------------------------------------------------------
// Supabase config for the store front-end.
// Only the Project URL and the PUBLISHABLE key belong here (both are safe to
// expose in the browser). NEVER put the database password, secret key or
// service_role key in this file. Access is protected by Row Level Security.
//
// Supabase is the single source of truth. There is NO static fallback:
// if products can't be loaded, window.loadCatalog() rejects and each page
// shows an error message with a retry button.
// ---------------------------------------------------------------------------
window.SUPABASE_CONFIG = {
  url: "https://wczurthctfzgrpxxqwqm.supabase.co",
  publishableKey: "sb_publishable_yPxZFfHkGBvpMHtDDisFtw_nJMaCD9G",
  maintenance: false, // set to true to redirect all pages to maintenance.html
  timeoutMs: 8000, // abort a request after 8s
  cacheMinutes: 5, // reuse the last good response for this long
  staleMinutes: 0, // 0 = disabled; if > 0, reuse a cache up to this many minutes old when Supabase fails
  // Optional: endpoint that emails order receipts + digital download links.
  // Leave empty and the success screen just shows the download link inline.
  mailEndpoint: "",
  mailAnonKey: "",
  // Paystack PUBLIC key only (safe in the browser). The SECRET key lives in a
  // Netlify environment variable (PAYSTACK_SECRET_KEY) and is never here.
  paystackPublicKey: "pk_test_46ee573662e5518a277e41e296bb9e3b93da876c",
};

// --- Maintenance mode guard -----------------------------------------------
if (window.SUPABASE_CONFIG.maintenance === true) {
  const path = window.location.pathname;
  const onMaintenancePage = /\/maintenance(\.html)?\/?$/.test(path);
  // contact.html must stay reachable: it's the "urgent quote" escape hatch.
  const allowedDuringMaintenance = /\/contact(\.html)?\/?$/.test(path);
  if (!onMaintenancePage && !allowedDuringMaintenance) {
    const inPagesDir = path.includes("/pages/");
    window.location.replace(inPagesDir ? "../maintenance.html" : "maintenance.html");
  }
}

// v5: fetch includes archived products (for direct links) and the new
// status labels (free / premium / pre_order).
const CATALOG_CACHE_KEY = "catalog_cache_v5";

// Normalise Supabase rows (snake_case columns) into the single shape the UI
// expects. camelCase keys are still accepted so either column style works.
function normalizeProduct(r) {
  const price = r.price !== null && r.price !== undefined ? Number(r.price) : null;
  const originalPrice =
    r.original_price !== null && r.original_price !== undefined
      ? Number(r.original_price)
      : r.originalPrice !== undefined
        ? Number(r.originalPrice)
        : null;
  const discountPercent =
    r.discount_percent !== null && r.discount_percent !== undefined
      ? Number(r.discount_percent)
      : null;

  const isDigital =
    typeof r.is_digital === "boolean"
      ? r.is_digital
      : r.fulfillment_type === "digital" ||
        (r.action && r.action.type === "download");

  // Premium software download URLs are NOT public: they live in the
  // service-role-only product_downloads table and are released only by
  // /api/paystack-download for a PAID order. Strip any URL the public
  // catalogue row might still carry for premium software (defence in depth).
  const status = r.status || "in_stock";
  const paidSoftware = isDigital && (status === "premium" || (status === "in_stock" && Number(r.price) > 0));
  const publicDownloadUrl = paidSoftware ? "" : (r.download_url || (r.action && r.action.url) || "");

  return {
    id: r.id,
    name: r.name,
    category: r.category,
    price,
    originalPrice: originalPrice && originalPrice > (price || 0) ? originalPrice : null,
    discountPercent: discountPercent && discountPercent > 0 ? discountPercent : null,
    isDigital,
    downloadUrl: publicDownloadUrl,
    currency: r.currency || "GHS",
    summary: r.summary,
    // Status values: software -> free | premium | archived ;
    // equipment -> in_stock | pre_order | out_of_stock | archived.
    // Must stay raw in the session cache: the cache key is bumped when the
    // rule changes so stale cached rows (e.g. old 'in_stock' software) do not
    // outlive a deploy.
    status: status,
    stock_qty: r.stock_qty ?? 1,
    tag: r.tag,
    icon: r.icon,
    iconImage: r.icon_image || r.iconImage || null,
    banner: r.banner,
    backPage: r.backPage || r.back_page,
    backLabel: r.backLabel || r.back_label,
    specs: r.specs || {},
    highlights: r.highlights || [],
    action: r.action || {},
    screenshots: r.screenshots || [],
    rating: r.rating || {},
    additionalInfo: r.additionalInfo || r.additional_info || {},
  };
}

// --- tiny cache helpers (storage can be blocked, so always try/catch) -------
function readCache() {
  try {
    const raw = sessionStorage.getItem(CATALOG_CACHE_KEY);
    return raw ? JSON.parse(raw) : null; // { time, rows }
  } catch (_) {
    return null;
  }
}

function writeCache(rows) {
  try {
    sessionStorage.setItem(
      CATALOG_CACHE_KEY,
      JSON.stringify({ time: Date.now(), rows }),
    );
  } catch (_) {
    /* ignore */
  }
}

// --- Supabase fetch with timeout -------------------------------------------
// The product data is split across 8 tables (schema + seed: supabase/schema_and_seed.sql):
//   products, product_pages, product_specs, product_highlights,
//   product_screenshots, product_ratings, product_reviews, product_info
// This fetches them in parallel and assembles the flat shape the UI expects.
async function fetchTable(cfg, path, signal) {
  const base = cfg.url.replace(/\/+$/, "");
  const res = await fetch(base + "/rest/v1/" + path, {
    headers: { apikey: cfg.publishableKey, Accept: "application/json" },
    signal,
  });
  if (!res.ok) throw new Error("Supabase " + path + " -> HTTP " + res.status);
  const rows = await res.json();
  if (!Array.isArray(rows)) throw new Error("Unexpected response for " + path);
  return rows;
}

function assembleProducts(tables) {
  const byId = {};
  const list = (tables.products || []).map((r) => {
    const p = Object.assign({}, r);
    p._specs = [];
    p._highlights = [];
    p._screenshots = [];
    p._info = [];
    p._page = null;
    p._rating = null;
    p._reviews = [];
    byId[r.id] = p;
    return p;
  });

  const attach = (rows, fn) => rows.forEach((row) => {
    const p = byId[row.product_id];
    if (p) fn(p, row);
  });

  attach(tables.pages || [], (p, r) => { p._page = r; });
  attach(tables.specs || [], (p, r) => p._specs.push(r));
  attach(tables.highlights || [], (p, r) => p._highlights.push(r));
  attach(tables.screenshots || [], (p, r) => p._screenshots.push(r));
  attach(tables.ratings || [], (p, r) => { p._rating = r; });
  attach(tables.reviews || [], (p, r) => p._reviews.push(r));
  attach(tables.info || [], (p, r) => p._info.push(r));

  const sortByPosition = (a, b) => (a.position ?? 0) - (b.position ?? 0);

  return list.map((p) => {
    const page = p._page || {};
    const specs = {};
    p._specs.sort(sortByPosition).forEach((s) => { specs[s.name] = s.value; });

    const highlights = p._highlights.sort(sortByPosition).map((h) => h.body);

    const screenshots = p._screenshots.sort(sortByPosition).map((s) => ({
      title: s.title,
      caption: s.caption,
      style: s.style,
      imageUrl: s.image_url || null,
    }));

    const info = {};
    p._info
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || String(a.label).localeCompare(String(b.label)))
      .forEach((i) => { info[i.label] = i.value; });

    let rating = {};
    if (p._rating) {
      const featured = p._reviews.find((r) => r.is_featured) || p._reviews[0] || null;
      rating = {
        score: p._rating.score,
        count: p._rating.rating_count,
        distribution: p._rating.distribution,
        featuredReview: featured
          ? {
              author: featured.author,
              date: featured.review_date,
              stars: featured.stars,
              title: featured.title,
              body: featured.body,
            }
          : null,
      };
    }

    const action = {
      type: page.action_type || "quote",
      label: page.action_label || "Request Quote",
      // Premium software keeps its download URL server-side only (see
      // product_downloads + /api/paystack-download). Free tools keep theirs.
      url: (p.status === "premium" || (p.isDigital && p.status === "in_stock" && Number(p.price) > 0)) ? "" : (page.action_url || ""),
    };

    return {
      id: p.id,
      name: p.name,
      category: p.category,
      price: p.price,
      label: p.label,
      summary: p.summary,
      status: p.status,
      stock_qty: p.stock_qty,
      tag: p.tag,
      icon: p.icon,
      icon_image: p.icon_image || null,
      banner: page.banner || "banner-blue",
      back_page: page.back_page || "equipment.html",
      back_label: page.back_label || "Equipment",
      specs,
      highlights,
      action,
      screenshots,
      rating,
      additional_info: info,
    };
  });
}

async function fetchFromSupabase(cfg) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs || 8000);
  try {
    const signal = controller.signal;
    // Fetch every status, including 'archived': archived products are hidden
    // from listings/search/filters on the client, but a direct link must still
    // resolve to the "Discontinued" page (and old orders still reference them).
    const core = "products?select=*&order=name.asc";
    const [products, pages, specs, highlights, screenshots, ratings, reviews, info] =
      await Promise.all([
        fetchTable(cfg, core, signal),
        fetchTable(cfg, "product_pages?select=*", signal),
        fetchTable(cfg, "product_specs?select=*", signal),
        fetchTable(cfg, "product_highlights?select=*", signal),
        fetchTable(cfg, "product_screenshots?select=*", signal),
        fetchTable(cfg, "product_ratings?select=*", signal),
        fetchTable(cfg, "product_reviews?select=*", signal),
        fetchTable(cfg, "product_info?select=*", signal),
      ]);
    if (products.length === 0) {
      console.warn(
        "Supabase returned 0 products. If the table has rows, add a SELECT " +
          "policy on 'products' for the anon role.",
      );
    }
    return assembleProducts({ products, pages, specs, highlights, screenshots, ratings, reviews, info });
  } finally {
    clearTimeout(timer);
  }
}

// Shared catalog loader.
window.loadCatalog = async function (opts) {
  const force = !!(opts && opts.force);
  const cfg = window.SUPABASE_CONFIG || {};

  if (cfg.maintenance === true) {
    throw new Error("Store is currently in maintenance mode.");
  }

  if (!cfg.url || !cfg.publishableKey) {
    throw new Error("Supabase is not configured (missing url or key).");
  }

  const cache = readCache();
  const age = cache ? Date.now() - cache.time : Infinity;

  if (!force && age < (cfg.cacheMinutes ?? 5) * 60 * 1000) {
    return cache.rows.map(normalizeProduct);
  }

  try {
    const rows = await fetchFromSupabase(cfg);
    if (rows.length) writeCache(rows);
    return rows.map(normalizeProduct);
  } catch (err) {
    if (age < (cfg.staleMinutes ?? 30) * 60 * 1000) {
      console.warn("Supabase failed, using recent cached data:", err.message);
      return cache.rows.map(normalizeProduct);
    }
    throw err;
  }
};
// ---------------------------------------------------------------------------
// Product availability / status rules — the single source of truth for the
// badge and the button a product shows. Status drives everything:
//
//   Software (isDigital):
//     free        -> "Free" badge, Download button
//     premium     -> "Premium" badge, GH₵ price, Buy button
//     archived    -> hidden in catalogue, "Discontinued" page, no buy/download
//   Equipment (!isDigital):
//     in_stock    -> "In Stock" badge, Add to Cart
//     pre_order   -> "Pre-Order" badge, Pre-Order button (marked pre-order in cart)
//     out_of_stock-> "Out of Stock" badge, button disabled
//     archived    -> hidden in catalogue, "Discontinued" page, no buy/download
//
// `status` is the stored value; older rows that still say 'in_stock' for a
// software item are treated as premium when priced and free when price is 0.
// ---------------------------------------------------------------------------
window.StoreStatus = (function () {
  function isArchived(item) {
    return !!item && item.status === "archived";
  }

  // Resolve the effective label for an item: free|premium|in_stock|pre_order|out_of_stock|archived
  function of(item) {
    if (!item) return "in_stock";
    var s = item.status;
    if (s === "archived" || s === "pre_order" || s === "out_of_stock") return s;
    if (item.isDigital) {
      if (s === "free" || s === "premium") return s;
      // Not yet re-labelled: price 0 -> free, priced -> premium.
      var p = item.price;
      if (p === null || p === undefined || isNaN(Number(p)) || Number(p) <= 0) return "free";
      return "premium";
    }
    return "in_stock";
  }

  var LABELS = {
    free: "Free",
    premium: "Premium",
    in_stock: "In Stock",
    pre_order: "Pre-Order",
    out_of_stock: "Out of Stock",
    archived: "Discontinued",
  };

  function label(item) {
    return LABELS[of(item)] || "";
  }

  // Can the item be added to the cart (Buy / Add to Cart / Pre-Order)?
  function isPurchasable(item) {
    var s = of(item);
    return s === "premium" || s === "in_stock" || s === "pre_order";
  }

  // Can the item be downloaded directly (free software)?
  function isDownloadable(item) {
    return of(item) === "free";
  }

  return { of: of, label: label, isArchived: isArchived, isPurchasable: isPurchasable, isDownloadable: isDownloadable };
})();