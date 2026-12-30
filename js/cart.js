(function () {
  "use strict";

  var STORAGE_KEY = "fd_store_cart_v1";
  var listeners = [];

  function readState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed && parsed.items) ? parsed.items : [];
    } catch (_) {
      return [];
    }
  }

  var items = readState();

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ items: items }));
    } catch (_) {}
    notify();
  }

  function notify() {
    var snap = getSummary();
    listeners.forEach(function (fn) {
      try { fn(snap); } catch (_) {}
    });
  }

  function formatMoney(amount, currency) {
    var curr = currency || "GHS";
    var num = Number(amount || 0);
    return curr + " " + num.toLocaleString("en-GH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function addItem(product, qty) {
    if (!product || !product.id) return false;
    // Items without a price are quote-only and cannot be bought through checkout.
    if (product.price === null || product.price === undefined || isNaN(Number(product.price))) return false;
    // Archived / out-of-stock items are not purchasable.
    if (window.StoreStatus) {
      var st = window.StoreStatus.of(product);
      if (st === "archived" || st === "out_of_stock") return false;
    }
    var isDigital = !!product.isDigital;
    var preOrder = !!product.preOrder;
    var maxQty = isDigital ? 1 : Math.max(1, Number(product.stock_qty || 99));
    var addQty = isDigital ? 1 : Math.max(1, Number(qty || 1));

    var existing = items.find(function (x) { return x.id === product.id; });
    if (existing) {
      if (!existing.isDigital) {
        existing.qty = Math.min(maxQty, existing.qty + addQty);
      }
      existing.price = Number(product.price || 0);
      existing.originalPrice = product.originalPrice || null;
      existing.stock_qty = maxQty;
      existing.iconImage = product.iconImage || existing.iconImage || null;
      existing.preOrder = existing.preOrder || preOrder;
    } else {
      items.push({
        id: product.id,
        name: product.name,
        category: product.category || "",
        tag: product.tag || "",
        icon: product.icon || "FD",
        iconImage: product.iconImage || null,
        banner: product.banner || "banner-blue",
        price: Number(product.price || 0),
        originalPrice: product.originalPrice || null,
        currency: product.currency || "GHS",
        isDigital: isDigital,
        downloadUrl: product.downloadUrl || "",
        stock_qty: maxQty,
        preOrder: preOrder,
        qty: isDigital ? 1 : Math.min(maxQty, addQty),
      });
    }
    persist();
    return true;
  }

  function setQty(id, qty) {
    var entry = items.find(function (x) { return x.id === id; });
    if (!entry) return;
    if (entry.isDigital) {
      entry.qty = 1;
      persist();
      return;
    }
    var n = Number(qty);
    if (n <= 0) {
      removeItem(id);
      return;
    }
    entry.qty = Math.min(entry.stock_qty || 99, n);
    persist();
  }

  function removeItem(id) {
    items = items.filter(function (x) { return x.id !== id; });
    persist();
  }

  function clearCart() {
    items = [];
    persist();
  }

  function getSummary() {
    var subtotal = 0;
    var discountTotal = 0;
    var grandTotal = 0;
    var count = 0;
    var hasPhysical = false;
    var hasDigital = false;
    var currency = "GHS";

    var lines = items.map(function (x) {
      var unitPrice = Number(x.price || 0);
      var orig = x.originalPrice && x.originalPrice > unitPrice ? Number(x.originalPrice) : unitPrice;
      var lineOrig = orig * x.qty;
      var lineSale = unitPrice * x.qty;
      var lineDiscount = Math.max(0, lineOrig - lineSale);

      subtotal += lineOrig;
      discountTotal += lineDiscount;
      grandTotal += lineSale;
      count += x.qty;
      currency = x.currency || currency;
      if (x.isDigital) hasDigital = true;
      else hasPhysical = true;

      return Object.assign({}, x, {
        lineSubtotal: lineOrig,
        lineDiscount: lineDiscount,
        lineTotal: lineSale,
      });
    });

    return {
      items: lines,
      count: count,
      subtotal: subtotal,
      discountTotal: discountTotal,
      grandTotal: grandTotal,
      hasPhysical: hasPhysical,
      hasDigital: hasDigital,
      currency: currency,
    };
  }

  window.StoreCart = {
    addItem: addItem,
    setQty: setQty,
    removeItem: removeItem,
    clearCart: clearCart,
    getSummary: getSummary,
    formatMoney: formatMoney,
    subscribe: function (fn) {
      listeners.push(fn);
      fn(getSummary());
      return function () {
        listeners = listeners.filter(function (l) { return l !== fn; });
      };
    },
  };
})();
