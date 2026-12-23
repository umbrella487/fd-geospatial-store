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
  publishableKey: "sb_publishable_yPxZFfHkGBvpMHtDDisFtw_nJMaCD9G1",
  maintenance: false, // set to true to redirect all pages to maintenance.html
  timeoutMs: 8000, // abort a request after 8s
  cacheMinutes: 5, // reuse the last good response for this long
  staleMinutes: 0, // 0 = disabled; if > 0, reuse a cache up to this many minutes old when Supabase fails
  // Optional: endpoint that emails order receipts + digital download links.
  // Leave empty and the success screen just shows the download link inline.
  mailEndpoint: "",
  mailAnonKey: "",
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

const CATALOG_CACHE_KEY = "catalog_cache_v2";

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

  return {
    id: r.id,
    name: r.name,
    category: r.category,
    price,
    originalPrice: originalPrice && originalPrice > (price || 0) ? originalPrice : null,
    discountPercent: discountPercent && discountPercent > 0 ? discountPercent : null,
    isDigital,
    downloadUrl: r.download_url || (r.action && r.action.url) || "",
    currency: r.currency || "GHS",
    Label: r.Label !== undefined ? r.Label : r.label,
    summary: r.summary,
    status: r.status || "in_stock",
    stock_qty: r.stock_qty ?? 1,
    tag: r.tag,
    icon: r.icon,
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
async function fetchFromSupabase(cfg) {
  const base = cfg.url.replace(/\/+$/, "");
  const endpoint =
    base +
    "/rest/v1/products?select=*" +
    "&or=(status.is.null,status.neq.archived)" +
    "&order=name.asc";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs || 8000);
  try {
    const res = await fetch(endpoint, {
      headers: {
        apikey: cfg.publishableKey,
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error("Supabase responded with HTTP " + res.status);
    }
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error("Unexpected response shape");
    if (rows.length === 0) {
      console.warn(
        "Supabase returned 0 products. If the table has rows, add a SELECT " +
          "policy on 'products' for the anon role.",
      );
    }
    return rows;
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
