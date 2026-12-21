(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // Listing-page helpers
  // ---------------------------------------------------------------------------

  // Every listing page has a different set of filter chips, and the catalog
  // stores only one canonical `category` per item. This computes the set of
  // tokens a card should carry so it matches the right chips on every page:
  //   - the canonical category (e.g. "instruments", "drones", "handheld-gps")
  //   - "instruments" for any hardware product whose category is a hardware
  //     subcategory (e.g. "drones"), so the home page's Survey Instruments chip
  //     still catches it
  //   - the tag-based subcategory (total-station / gnss / accessories) when the
  //     page actually has a chip for it
  var HARDWARE_CATEGORIES = ["instruments", "drones"];
  function filterTokens(item, pills) {
    var tokens = [item.category];
    if (
      HARDWARE_CATEGORIES.indexOf(item.category) !== -1 &&
      tokens.indexOf("instruments") === -1
    ) {
      tokens.push("instruments");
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

  function safeUrl(value) {
    var s = String(value == null ? "" : value).trim();
    if (/^[a-z][a-z0-9+.\-]*:/i.test(s) && !/^https?:/i.test(s)) return "#";
    return s || "#";
  }

  function cardHtml(item, hrefPrefix, pills) {
    var isFree = item.price === 0;
    var badge = isFree
      ? '<span class="badge-price badge-free">Free</span>'
      : '<span class="badge-price" style="background:#eef4fb;color:#0067c0;">Request Quote</span>';
    var href = hrefPrefix + "product.html?id=" + encodeURIComponent(item.id);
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
      escapeHtml(item.icon) +
      "</div>" +
      "</div>" +
      '<div class="card-body">' +
      '<h3 class="card-title">' +
      escapeHtml(item.name) +
      "</h3>" +
      '<div class="card-author">' +
      (isFree ? "Geospatial Store" : "Survey Hardware") +
      "</div>" +
      '<p class="card-desc">' +
      escapeHtml(item.summary) +
      "</p>" +
      '<div class="card-footer">' +
      badge +
      "</div>" +
      "</div>" +
      "</article>"
    );
  }

  function productIdFromCard(card) {
    var href = card.getAttribute("data-href") || "";
    var q = href.indexOf("?");
    if (q === -1) return null;
    return new URLSearchParams(href.slice(q + 1)).get("id");
  }

  // True when the card already displays this catalog item and matches the
  // right filter chips on this page, so the update can leave the existing DOM
  // node alone (no repaint / flick).
  function cardMatches(card, item, pills) {
    var title = card.querySelector(".card-title");
    if (!title || title.textContent.trim() !== String(item.name).trim()) return false;
    var desc = card.querySelector(".card-desc");
    if (desc && desc.textContent.trim() !== String(item.summary).trim()) return false;
    var tag = card.querySelector(".card-tag");
    if (tag && tag.textContent.trim() !== String(item.tag).trim()) return false;

    // Only the tokens that affect filtering on this page need to match.
    var actual = (card.getAttribute("data-category") || "").split(/\s+/);
    var relevant = filterTokens(item, pills).filter(function (t) {
      return pills.indexOf(t) !== -1;
    });
    for (var i = 0; i < relevant.length; i++) {
      if (actual.indexOf(relevant[i]) === -1) return false;
    }
    return true;
  }

  // Update the cards in place, matching by product id. Works with an empty
  // grid too (every item is then appended). Entries that no longer exist in
  // the database are removed.
  function updateCards(grid, items, hrefPrefix, pills) {
    var byId = {};
    items.forEach(function (item) {
      byId[item.id] = item;
    });

    var existing = Array.prototype.slice.call(
      grid.querySelectorAll(".product-card"),
    );
    var seen = {};
    existing.forEach(function (card) {
      var id = productIdFromCard(card);
      if (!id || !byId[id]) {
        card.remove();
        return;
      }
      seen[id] = true;
      if (cardMatches(card, byId[id], pills)) return;
      card.outerHTML = cardHtml(byId[id], hrefPrefix, pills);
    });

    var newItems = items.filter(function (item) {
      return !seen[item.id];
    });
    if (newItems.length) {
      grid.insertAdjacentHTML(
        "beforeend",
        newItems
          .map(function (item) {
            return cardHtml(item, hrefPrefix, pills);
          })
          .join(""),
      );
    }
  }

  function makeCardClickable(card) {
    if (card.getAttribute("data-wired")) return; // avoid double listeners
    var targetUrl = card.getAttribute("data-href");
    if (!targetUrl) return;
    card.setAttribute("data-wired", "1");
    card.addEventListener("click", function (e) {
      if (e.target.closest("a")) return;
      window.location.href = targetUrl;
    });
  }

  function wireCards(grid) {
    grid
      .querySelectorAll(".product-card[data-category]")
      .forEach(makeCardClickable);
  }

  // ---------------------------------------------------------------------------
  // Loading / error / empty states
  // ---------------------------------------------------------------------------

  function removeCards(grid) {
    grid.querySelectorAll(".product-card").forEach(function (c) {
      c.remove();
    });
  }

  function clearMessage(grid) {
    var m = grid.querySelector(".store-message");
    if (m) m.remove();
  }

  function showMessage(grid, html) {
    clearMessage(grid);
    grid.insertAdjacentHTML(
      "afterbegin",
      '<div class="store-message" role="status" style="grid-column:1/-1;' +
        'padding:40px 16px;text-align:center;color:#555;width:100%;">' +
        html +
        "</div>",
    );
  }

  // Comparison table (instruments page): built from each product's specs and
  // quote link in the database, so it never drifts from the catalog.
  function hideComparison() {
    var sec = document.getElementById("comparisonSection");
    if (sec) sec.style.display = "none";
  }

  function renderComparison(items) {
    var sec = document.getElementById("comparisonSection");
    var holder = document.getElementById("comparisonTable");
    if (!sec || !holder) return;
    var cat = sec.getAttribute("data-category");
    var list = items.filter(function (i) { return i.category === cat; });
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
      '<tr><td style="padding:10px 14px;font-weight:600;">Action</td>' +
      list.map(function (i) {
        // var url = (i.action && i.action.url) || "contact.html?item=" + encodeURIComponent(i.name);
        var rawUrl = (i.action && i.action.url) || "contact.html?item=" + encodeURIComponent(i.name);
        var url = safeUrl(rawUrl);
        return '<td style="padding:10px 14px;"><a href="' + escapeHtml(url) +
          '" class="btn btn-primary" style="padding:5px 10px;font-size:12px;">' +
          escapeHtml((i.action && i.action.label) || "Request Quote") + "</a></td>";
      }).join("") +
      "</tr></tbody></table>";
    holder.innerHTML = html;
    sec.style.display = "";
  }

  // Hero counters (index page): numbers come from the database, not the HTML.
  function updateStats(items) {
    var counts = {
      hardware: items.filter(function (i) { return i.price !== 0; }).length,
      free: items.filter(function (i) { return i.price === 0; }).length,
    };
    document.querySelectorAll("[data-stat]").forEach(function (el) {
      var key = el.getAttribute("data-stat");
      if (key in counts) el.textContent = counts[key];
    });
  }

  // ---------------------------------------------------------------------------
  // Page wiring (runs on every page that includes app.js)
  // ---------------------------------------------------------------------------

  function initListing() {
    var menuBtn = document.getElementById("menuToggle");
    var sidebar = document.getElementById("sidebar");
    if (menuBtn && sidebar) {
      menuBtn.addEventListener("click", function () {
        sidebar.classList.toggle("open");
      });
    }

    var grid = document.querySelector(".store-grid");
    if (!grid) return; // not a listing page

    var activeFilter = "all";
    var searchTerm = "";

    function applyView() {
      grid
        .querySelectorAll(".product-card[data-category]")
        .forEach(function (card) {
          var tokens = (card.getAttribute("data-category") || "").split(/\s+/);
          var matchesFilter =
            activeFilter === "all" || tokens.indexOf(activeFilter) !== -1;
          var matchesSearch =
            !searchTerm ||
            card.innerText.toLowerCase().indexOf(searchTerm) !== -1;
          card.style.display = matchesFilter && matchesSearch ? "flex" : "none";
        });
    }

    var pillList = [];
    var pills = document.querySelectorAll(".pill[data-filter]");
    pills.forEach(function (pill) {
      var f = pill.getAttribute("data-filter");
      if (f && f !== "all") pillList.push(f);
      pill.addEventListener("click", function () {
        pills.forEach(function (p) {
          p.classList.remove("active");
        });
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

    wireCards(grid);

    var hrefPrefix = grid.getAttribute("data-href-prefix") || "";
    var scope = grid.getAttribute("data-scope"); // e.g. "free" or "hardware"

    function showError() {
      removeCards(grid); // never leave stale or placeholder products visible
      hideComparison();
      showMessage(
        grid,
        "<p><strong>We couldn't load the products.</strong></p>" +
          "<p>Please check your connection and try again.</p>" +
          '<button type="button" class="store-retry" style="margin-top:12px;' +
          "padding:8px 20px;border:0;border-radius:6px;background:#0067c0;" +
          'color:#fff;cursor:pointer;">Retry</button>',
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
      // Only show a loading message when there is nothing on screen yet.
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
          updateStats(items || []);
          renderComparison(items || []);
          var scoped = (items || []).filter(function (item) {
            if (scope === "free") return item.price === 0;
            if (scope === "hardware") return item.price !== 0;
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
