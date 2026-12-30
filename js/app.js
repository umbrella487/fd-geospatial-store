(function () {
  "use strict";

  // Hardware categories. "equipment" is the umbrella token the Equipment page
  // and home pill filter on; "instruments" is still accepted for older rows.
  var HARDWARE_CATEGORIES = ["equipment", "instruments", "drones"];
  var catalogById = {};

  function filterTokens(item, pills) {
    var tokens = [item.category];
    if (
      HARDWARE_CATEGORIES.indexOf(item.category) !== -1 &&
      tokens.indexOf("equipment") === -1
    ) {
      tokens.push("equipment");
    }
    if (HARDWARE_CATEGORIES.indexOf(item.category) !== -1 && pills) {
      var tag = (item.tag || "").toLowerCase();
      var sub = null;
      if (tag.indexOf("total station") !== -1) sub = "total-station";
      else if (tag.indexOf("gnss") !== -1) sub = "gnss";
      else if (tag.indexOf("accessor") !== -1) sub = "accessories";
      if (sub && pills.indexOf(sub) !== -1) tokens.push(sub);
    }
    return tokens;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Catalog image paths (e.g. "imgs/product-images/...") are stored relative to
  // the site root. Resolve them against the root so they work from both the
  // root pages (index.html) and /pages/*.html, which sit one level down.
  function assetUrl(path) {
    var s = String(path == null ? "" : path).trim();
    if (!s) return "";
    if (/^(?:[a-z][a-z0-9+.\-]*:|\/\/)/i.test(s)) return s; // already absolute
    if (s.charAt(0) === "/") return s;
    var inPages = /\/pages\//.test(window.location.pathname);
    return (inPages ? "../" : "") + s.replace(/^\.\//, "");
  }

  // Product icon: a real image when the product has one, otherwise the
  // 1-3 letter tile text. If the image fails to load, the error handler in
  // wireCards() swaps in the tile so a missing file never shows a broken-image
  // glyph.
  function iconHtml(item) {
    if (item && item.iconImage) {
      return (
        '<img class="icon-img" src="' +
        escapeHtml(assetUrl(item.iconImage)) +
        '" alt="" loading="lazy" data-icon-fallback="' +
        escapeHtml(item.icon || "") +
        '" />'
      );
    }
    return escapeHtml(item && item.icon);
  }

  function formatPriceHtml(item) {
    var curr = item.currency || "GHS";
    var hasPrice = item.price !== null && item.price !== undefined && !isNaN(Number(item.price));
    var price = hasPrice ? Number(item.price) : null;

    if (window.StoreStatus && window.StoreStatus.of(item) === "free") {
      return "";
    }
    if (!hasPrice) {
      return '<span class="price-current" style="color:#6b7280;">Price on request</span>';
    }
    var sale = curr + " " + price.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (item.originalPrice && item.originalPrice > price) {
      var orig = curr + " " + Number(item.originalPrice).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      var pct = item.discountPercent || Math.round((1 - price / item.originalPrice) * 100);
      return (
        '<span class="price-wrap">' +
          '<strong class="price-current">' + escapeHtml(sale) + '</strong>' +
          '<del class="price-original">' + escapeHtml(orig) + '</del>' +
          (pct > 0 ? '<span class="price-discount">-' + pct + '%</span>' : '') +
        '</span>'
      );
    }
    return '<strong class="price-current">' + escapeHtml(sale) + "</strong>";
  }

  // Status badge shown on a card (Free / Premium / In Stock / Pre-Order /
  // Out of Stock). Archived items never reach the catalogue grid.
  function statusBadgeHtml(item) {
    var s = window.StoreStatus ? window.StoreStatus.of(item) : item.status;
    if (s === "free") return '<span class="badge-price badge-free">Free</span>';
    if (s === "premium") return '<span class="badge-price badge-premium">Premium</span>';
    if (s === "pre_order") return '<span class="badge-price badge-preorder">Pre-Order</span>';
    if (s === "out_of_stock") return '<span class="badge-price badge-out">Out of Stock</span>';
    return '<span class="badge-price badge-instock">In Stock</span>';
  }

  function cardHtml(item, hrefPrefix, pills) {
    var status = window.StoreStatus ? window.StoreStatus.of(item) : item.status;
    var isFree = status === "free";
    var hasPrice = item.price !== null && item.price !== undefined && !isNaN(Number(item.price));
    var isQuoteOnly = !isFree && !hasPrice && status !== "out_of_stock";
    var href = hrefPrefix + "product.html?id=" + encodeURIComponent(item.id);
    // The card action follows the status: free -> View (download on the detail
    // page), premium -> Buy, in_stock -> Add to Cart, pre_order -> Pre-Order,
    // out_of_stock -> disabled label.
    var actionBtn;
    if (isFree) {
      var dl = item.downloadUrl || (item.action && item.action.url) || href;
      actionBtn = '<a class="btn btn-primary" style="padding:5px 10px;font-size:12px;" href="' + escapeHtml(dl) + '" target="_blank" rel="noopener">Download</a>';
    } else if (isQuoteOnly) {
      actionBtn = '<a class="btn btn-secondary" style="padding:5px 10px;font-size:12px;" href="' + escapeHtml(href) + '">View</a>';
    } else if (status === "out_of_stock") {
      actionBtn = '<span class="badge-price badge-out">Out of Stock</span>';
    } else if (status === "pre_order") {
      actionBtn = '<button type="button" class="btn btn-primary card-add-btn" data-add-id="' + escapeHtml(item.id) + '" data-add-mode="preorder" style="padding:5px 10px;font-size:12px;">Pre-Order</button>';
    } else if (status === "premium") {
      actionBtn = '<button type="button" class="btn btn-primary card-add-btn" data-add-id="' + escapeHtml(item.id) + '" data-add-mode="buy" style="padding:5px 10px;font-size:12px;">Buy</button>';
    } else {
      actionBtn = '<button type="button" class="btn btn-primary card-add-btn" data-add-id="' + escapeHtml(item.id) + '" data-add-mode="cart" style="padding:5px 10px;font-size:12px;">Add to Cart</button>';
    }

    return (
      '<article class="product-card" data-category="' +
      escapeHtml(filterTokens(item, pills).join(" ")) +
      '" data-href="' +
      escapeHtml(href) +
      '" style="cursor:pointer;">' +
      '<div class="card-banner ' +
      escapeHtml(item.banner) +
      '">' +
      '<span class="card-tag">' +
      escapeHtml(item.tag) +
      "</span>" +
      '<div class="card-icon">' +
      iconHtml(item) +
      "</div>" +
      "</div>" +
      '<div class="card-body">' +
      '<h3 class="card-title">' +
      escapeHtml(item.name) +
      "</h3>" +
      '<div class="card-author">' +
      (item.isDigital ? "Digital Solution" : "Survey Equipment") +
      "</div>" +
      '<p class="card-desc">' +
      escapeHtml(item.summary) +
      "</p>" +
      '<div class="card-footer" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
      '<div class="card-pricing">' +
      statusBadgeHtml(item) +
      (status === "free" ? "" : formatPriceHtml(item)) +
      "</div>" +
      actionBtn +
      "</div>" +
      "</div>" +
      "</article>"
    );
  }

  function makeCardClickable(card) {
    if (card.getAttribute("data-wired")) return;
    var targetUrl = card.getAttribute("data-href");
    if (!targetUrl) return;
    card.setAttribute("data-wired", "1");
    card.addEventListener("click", function (e) {
      var addBtn = e.target.closest("[data-add-id]");
      if (addBtn) {
        e.stopPropagation();
        var item = catalogById[addBtn.getAttribute("data-add-id")];
        if (item && window.StoreCart) {
          if (addBtn.getAttribute("data-add-mode") === "preorder") item = Object.assign({}, item, { preOrder: true });
          var added = window.StoreCart.addItem(item, 1);
          if (added !== false && window.CheckoutDrawer) window.CheckoutDrawer.open();
        }
        return;
      }
      if (e.target.closest("a, button")) return;
      window.location.href = targetUrl;
    });
  }

  function wireCards(grid) {
    grid.querySelectorAll(".product-card[data-category]").forEach(makeCardClickable);
    // If an icon image is missing or fails to decode, fall back to the letter
    // tile instead of leaving a broken-image glyph in the card banner.
    grid.querySelectorAll(".icon-img[data-icon-fallback]").forEach(function (img) {
      img.addEventListener("error", function () {
        var span = document.createElement("span");
        span.textContent = img.getAttribute("data-icon-fallback") || "";
        img.replaceWith(span);
      });
    });
  }

  function removeCards(grid) {
    grid.querySelectorAll(".product-card").forEach(function (c) { c.remove(); });
  }

  function clearMessage(grid) {
    var m = grid.querySelector(".store-message");
    if (m) m.remove();
  }

  function showMessage(grid, html) {
    clearMessage(grid);
    grid.insertAdjacentHTML(
      "afterbegin",
      '<div class="store-message" role="status" style="grid-column:1/-1;padding:40px 16px;text-align:center;color:#555;width:100%;">' +
        html +
        "</div>",
    );
  }

  function updateCards(grid, items, hrefPrefix, pills) {
    grid.innerHTML = items.map(function (item) { return cardHtml(item, hrefPrefix, pills); }).join("");
  }

  function hideComparison() {
    var sec = document.getElementById("comparisonSection");
    if (sec) sec.style.display = "none";
  }

  function renderComparison(items) {
    var sec = document.getElementById("comparisonSection");
    var holder = document.getElementById("comparisonTable");
    if (!sec || !holder) return;
    var cat = sec.getAttribute("data-category");
    var list = items.filter(function (i) {
      return i.category === cat && !(window.StoreStatus && window.StoreStatus.isArchived(i));
    });
    if (list.length < 2) { hideComparison(); return; }

    var keys = [];
    list.forEach(function (i) {
      Object.keys(i.specs || {}).forEach(function (k) {
        if (keys.indexOf(k) === -1) keys.push(k);
      });
    });

    var th = "padding:12px 14px;border-bottom:1px solid #e5e7eb;";
    var td = "padding:10px 14px;border-bottom:1px solid #e5e7eb;";
    var html =
      '<table style="width:100%;border-collapse:collapse;background:#fff;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;font-size:14px;">' +
      '<thead><tr style="background:#f3f4f6;text-align:left;"><th style="' + th + '">Feature</th>' +
      list.map(function (i) { return '<th style="' + th + '">' + escapeHtml(i.name) + "</th>"; }).join("") +
      "</tr></thead><tbody>";
    keys.forEach(function (k, idx) {
      html +=
        "<tr" + (idx % 2 ? ' style="background:#f9fafb;"' : "") + ">" +
        '<td style="' + td + 'font-weight:600;">' + escapeHtml(k) + "</td>" +
        list.map(function (i) {
          var v = (i.specs || {})[k];
          return '<td style="' + td + '">' + (v ? escapeHtml(v) : "&ndash;") + "</td>";
        }).join("") +
        "</tr>";
    });
    html +=
      '<tr><td style="padding:10px 14px;font-weight:600;">Price</td>' +
      list.map(function (i) {
        return '<td style="padding:10px 14px;">' + formatPriceHtml(i) + "</td>";
      }).join("") +
      "</tr></tbody></table>";
    holder.innerHTML = html;
    sec.style.display = "";
  }

  function updateStats(items) {
    // Archived items are hidden from the catalogue, so they don't count.
    var visible = items.filter(function (i) { return !(window.StoreStatus && window.StoreStatus.isArchived(i)); });
    var counts = {
      hardware: visible.filter(function (i) { return !i.isDigital; }).length,
      free: visible.filter(function (i) { return window.StoreStatus && window.StoreStatus.of(i) === "free"; }).length,
    };
    document.querySelectorAll("[data-stat]").forEach(function (el) {
      var key = el.getAttribute("data-stat");
      if (key in counts) el.textContent = counts[key];
    });
  }

  function cartButtonContent(btn) {
    btn.innerHTML =
      '<span class="cart-btn-icon" aria-hidden="true">' +
        '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
          '<circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle>' +
          '<path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path>' +
        '</svg>' +
      '</span>' +
      '<span class="cart-btn-label">Cart</span>' +
      '<span class="cart-btn-count" data-cart-count>0</span>';
  }

  function updateCartButton(btn, count) {
    var el = btn.querySelector("[data-cart-count]");
    if (!el) return;
    el.textContent = String(count);
    btn.classList.toggle("has-items", count > 0);
    if (count > 0) {
      btn.classList.remove("bump");
      // force reflow so the animation restarts on every increment
      void btn.offsetWidth;
      btn.classList.add("bump");
    }
  }

  function mountHeaderCart() {
    var nav = document.querySelector(".nav-links");
    if (nav && window.StoreCart && !document.getElementById("headerCartBtn")) {
      var cartBtn = document.createElement("button");
      cartBtn.type = "button";
      cartBtn.id = "headerCartBtn";
      cartBtn.className = "cart-btn";
      cartBtn.setAttribute("aria-label", "Open cart");
      cartButtonContent(cartBtn);
      cartBtn.addEventListener("click", function () {
        if (window.CheckoutDrawer) window.CheckoutDrawer.open();
      });
      nav.appendChild(cartBtn);
      window.StoreCart.subscribe(function (s) {
        updateCartButton(cartBtn, s.count);
      });
    }

    // The header nav (with the cart button) is hidden on small screens, so add
    // a floating cart button that CSS shows only on mobile.
    if (window.StoreCart && !document.getElementById("floatingCartBtn")) {
      var fab = document.createElement("button");
      fab.type = "button";
      fab.id = "floatingCartBtn";
      fab.className = "cart-btn cart-fab";
      fab.setAttribute("aria-label", "Open cart");
      cartButtonContent(fab);
      fab.addEventListener("click", function () {
        if (window.CheckoutDrawer) window.CheckoutDrawer.open();
      });
      document.body.appendChild(fab);
      window.StoreCart.subscribe(function (s) {
        updateCartButton(fab, s.count);
      });
    }
  }

  function initListing() {
    mountHeaderCart();

    var menuBtn = document.getElementById("menuToggle");
    var sidebar = document.getElementById("sidebar");
    if (menuBtn && sidebar) {
      menuBtn.addEventListener("click", function () {
        sidebar.classList.toggle("open");
      });
    }

    var grid = document.querySelector(".store-grid");
    if (!grid) return;

    var activeFilter = "all";
    var searchTerm = "";
    // Cached per-card view data (rebuilt after updateCards): avoids re-reading
    // innerText (forces layout) and re-splitting data-category on every key.
    var cardViews = [];

    function indexCards() {
      cardViews = Array.from(grid.querySelectorAll(".product-card[data-category]")).map(function (card) {
        return {
          el: card,
          tokens: (card.getAttribute("data-category") || "").split(/\s+/),
          text: card.textContent.toLowerCase(),
        };
      });
    }

    function applyView() {
      cardViews.forEach(function (v) {
        var matchesFilter = activeFilter === "all" || v.tokens.indexOf(activeFilter) !== -1;
        var matchesSearch = !searchTerm || v.text.indexOf(searchTerm) !== -1;
        v.el.style.display = matchesFilter && matchesSearch ? "flex" : "none";
      });
    }

    var pillList = [];
    var pills = document.querySelectorAll(".pill[data-filter]");
    pills.forEach(function (pill) {
      var f = pill.getAttribute("data-filter");
      if (f && f !== "all") pillList.push(f);
      pill.addEventListener("click", function () {
        pills.forEach(function (p) { p.classList.remove("active"); });
        pill.classList.add("active");
        activeFilter = pill.getAttribute("data-filter");
        applyView();
      });
    });

    var searchInput = document.getElementById("searchInput");
    if (searchInput) {
      searchInput.addEventListener("input", function (e) {
        searchTerm = e.target.value.toLowerCase().trim();
        applyView();
      });
    }

    var hrefPrefix = grid.getAttribute("data-href-prefix") || "";
    var scope = grid.getAttribute("data-scope");

    function showError() {
      removeCards(grid);
      hideComparison();
      showMessage(
        grid,
        "<p><strong>We couldn't load the products.</strong></p>" +
          "<p>Please check your connection and try again.</p>" +
          '<button type="button" class="store-retry" style="margin-top:12px;padding:8px 20px;border:0;border-radius:6px;background:#0067c0;color:#fff;cursor:pointer;">Retry</button>',
      );
      var btn = grid.querySelector(".store-retry");
      if (btn) {
        btn.addEventListener("click", function () {
          btn.disabled = true;
          btn.textContent = "Retrying\u2026";
          hydrate(true);
        });
      }
    }

    function hydrate(force) {
      if (!grid.querySelector(".product-card")) {
        showMessage(grid, "<p>Loading products\u2026</p>");
      }

      if (typeof window.loadCatalog !== "function") {
        console.error("loadCatalog is missing: is supabase-config.js loaded?");
        showError();
        return;
      }

      window
        .loadCatalog({ force: !!force })
        .then(function (items) {
          catalogById = {};
          (items || []).forEach(function (i) { catalogById[i.id] = i; });
          updateStats(items || []);
          renderComparison(items || []);
          // Archived products are hidden from the catalogue, search and filters
          // (a direct link to product.html?id=... still shows "Discontinued").
          var visible = (items || []).filter(function (item) {
            return !(window.StoreStatus && window.StoreStatus.isArchived(item));
          });
          var scoped = visible.filter(function (item) {
            if (scope === "digital") return item.isDigital;
            if (scope === "hardware") return !item.isDigital;
            return true;
          });
          if (!scoped.length) {
            removeCards(grid);
            hideComparison();
            showMessage(grid, "<p>No products are available right now.</p>");
            return;
          }
          clearMessage(grid);
          updateCards(grid, scoped, hrefPrefix, pillList);
          wireCards(grid);
          indexCards();
          applyView();
        })
        .catch(function (err) {
          console.error("Failed to load catalog:", err);
          showError();
        });
    }

    hydrate(false);
  }

  document.addEventListener("DOMContentLoaded", initListing);
})();
