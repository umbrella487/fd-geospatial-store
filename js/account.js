// ---------------------------------------------------------------------------
// Store account / profile.
//
// A lightweight, browser-local account: it removes the need to re-type
// name, email, phone, delivery address and Mobile Money details on every
// checkout. The profile lives in localStorage on this device (no password
// leaves the browser) and the header shows a "Sign in" / "Account" control.
//
// Exposed as window.StoreAccount.
// ---------------------------------------------------------------------------
(function () {
  "use strict";

  var STORAGE_KEY = "fd_store_account_v1";
  var listeners = [];

  function emptyProfile() {
    return {
      fullName: "",
      email: "",
      phone: "",
      address: "",
      momoNumber: "",
      momoSameAsPhone: true,
      notes: "",
    };
  }

  function readRaw() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function readProfile() {
    var saved = readRaw();
    var base = emptyProfile();
    if (!saved) return base;
    Object.keys(base).forEach(function (k) {
      if (saved[k] !== undefined && saved[k] !== null) base[k] = saved[k];
    });
    return base;
  }

  function writeProfile(profile) {
    var clean = emptyProfile();
    Object.keys(clean).forEach(function (k) {
      if (profile && profile[k] !== undefined && profile[k] !== null) clean[k] = profile[k];
    });
    clean.fullName = String(clean.fullName || "").trim();
    clean.email = String(clean.email || "").trim().toLowerCase();
    clean.phone = String(clean.phone || "").trim();
    clean.address = String(clean.address || "").trim();
    clean.momoNumber = String(clean.momoNumber || "").trim();
    clean.notes = String(clean.notes || "").trim();
    clean.momoSameAsPhone = clean.momoSameAsPhone !== false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch (_) {
      /* storage may be blocked */
    }
    emit();
    return clean;
  }

  function updateProfile(patch) {
    return writeProfile(Object.assign(readProfile(), patch || {}));
  }

  function hasAccount() {
    var p = readProfile();
    return !!(p.fullName && p.email);
  }

  function displayName() {
    var p = readProfile();
    var first = String(p.fullName || "").trim().split(/\s+/)[0];
    return first || p.email || "";
  }

  function initials() {
    var p = readProfile();
    var parts = String(p.fullName || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function validEmail(v) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "").trim());
  }

  // Validates the fields needed to create / save an account. Returns a message
  // or null when everything is fine.
  function validateRequired(profile) {
    var p = profile || {};
    if (!String(p.fullName || "").trim()) return "Please enter your full name.";
    if (!validEmail(p.email)) return "Please enter a valid email address.";
    if (!String(p.phone || "").trim()) return "Please enter your telephone number.";
    return null;
  }

  // Register / sign in this device using a profile. Returns { ok, error?, profile? }.
  function signIn(profile) {
    var err = validateRequired(profile);
    if (err) return { ok: false, error: err };
    var saved = writeProfile(profile);
    return { ok: true, profile: saved };
  }

  function signOut() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (_) {}
    emit();
  }

  // --- Orders -----------------------------------------------------------------
  // The order list in notify.js is the single store for order history; it is
  // filtered to the signed-in customer's email so a shared browser does not
  // show somebody else's receipts.
  function getOrders() {
    var orders = (window.StoreNotify && window.StoreNotify.getOrders) ? window.StoreNotify.getOrders() : [];
    var p = readProfile();
    if (!p.email) return orders;
    return orders.filter(function (o) {
      return String(o.to || "").trim().toLowerCase() === p.email;
    });
  }

  // --- Header control ----------------------------------------------------------
  function headerPrefix() {
    return /\/pages\//.test(window.location.pathname) ? "" : "pages/";
  }

  function mountHeaderAccount() {
    var nav = document.querySelector(".nav-links");
    if (!nav || !window.StoreCart || document.getElementById("headerAccountBtn")) return;
    var btn = document.createElement("a");
    btn.id = "headerAccountBtn";
    btn.className = "account-btn";
    btn.href = headerPrefix() + "account.html";
    btn.setAttribute("aria-label", "Account");
    nav.appendChild(btn);

    function paint() {
      if (hasAccount()) {
        btn.classList.add("signed-in");
        btn.innerHTML =
          '<span class="account-avatar" aria-hidden="true">' + escapeHtml(initials()) + '</span>' +
          '<span class="account-btn-label">' + escapeHtml(displayName()) + '</span>';
        btn.title = "Account — " + readProfile().email;
      } else {
        btn.classList.remove("signed-in");
        btn.innerHTML =
          '<svg class="account-btn-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>' +
            '<circle cx="12" cy="7" r="4"></circle>' +
          '</svg>' +
          '<span class="account-btn-label">Sign in</span>';
        btn.title = "Sign in to your account";
      }
    }
    paint();
    subscribe(paint);
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function subscribe(fn) {
    listeners.push(fn);
    try { fn(readProfile()); } catch (_) {}
    return function () {
      listeners = listeners.filter(function (l) { return l !== fn; });
    };
  }

  function emit() {
    var p = readProfile();
    listeners.forEach(function (fn) {
      try { fn(p); } catch (_) {}
    });
  }

  document.addEventListener("DOMContentLoaded", mountHeaderAccount);

  window.StoreAccount = {
    getProfile: readProfile,
    saveProfile: writeProfile,
    updateProfile: updateProfile,
    signIn: signIn,
    signOut: signOut,
    hasAccount: hasAccount,
    displayName: displayName,
    initials: initials,
    validateRequired: validateRequired,
    validEmail: validEmail,
    getOrders: getOrders,
    subscribe: subscribe,
  };
})();
