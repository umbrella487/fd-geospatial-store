// ---------------------------------------------------------------------------
// Paystack checkout on the client (public key only).
//
// The browser NEVER computes the amount sent to Paystack:
//   pay(reference, accessCode, { onSuccess, onCancel })
//     1. the NETLIFY FUNCTION /api/paystack-initialize has already created a
//        pending order and a Paystack transaction from Supabase prices
//     2. this module loads Paystack InlineJS v2 and resumes that transaction
//        (access_code) — the amount shown in the popup is the server's
//     3. on success it calls /api/paystack-verify which verifies the payment
//        server-side and returns the order state (paid / failed / pending)
//
// Exposed as window.StorePaystack.
// ---------------------------------------------------------------------------
(function () {
  "use strict";

  var INLINE_SRC = "https://js.paystack.co/v2/inline.js";

  function publicKey() {
    var c = window.SUPABASE_CONFIG || {};
    return c.paystackPublicKey || "";
  }

  function apiBase() {
    return /\/pages\//.test(window.location.pathname) ? "/api" : "/api";
  }

  async function post(path, body, opts) {
    opts = opts || {};
    var headers = { "Content-Type": "application/json", Accept: "application/json" };
    if (opts.auth != null) headers.Authorization = "Bearer " + opts.auth;
    var res = await fetch(apiBase() + path, {
      method: "POST",
      headers: headers,
      body: JSON.stringify(body || {}),
    });
    var data = null;
    try { data = await res.json(); } catch (_) { data = null; }
    if (!data) data = { ok: false, error: "HTTP " + res.status };
    data.httpStatus = res.status;
    return data;
  }

  // ---------------------------------------------------------------
  // Initialize: send ONLY ids + qty + customer + channel (no prices).
  // authToken: the Supabase access token when signed in (optional).
  // ---------------------------------------------------------------
  async function initialize(payload, authToken) {
    return post("/paystack-initialize", payload, { auth: authToken || null });
  }

  async function verify(reference) {
    return post("/paystack-verify", { reference: reference });
  }

  function downloadUrl(reference, productId) {
    return "/api/paystack-download?ref=" + encodeURIComponent(reference) + "&product=" + encodeURIComponent(productId);
  }

  // ---------------------------------------------------------------
  // Load Paystack InlineJS v2 once.
  // ---------------------------------------------------------------
  function loadScript() {
    if (window.PaystackPop) return Promise.resolve(window.PaystackPop);
    if (!document.getElementById("paystack-inline-v2")) {
      var s = document.createElement("script");
      s.id = "paystack-inline-v2";
      s.src = INLINE_SRC;
      s.async = true;
      document.head.appendChild(s);
    }
    return new Promise(function (resolve, reject) {
      var s = document.getElementById("paystack-inline-v2");
      var done = function () { window.PaystackPop ? resolve(window.PaystackPop) : reject(new Error("Paystack popup did not load.")); };
      if (window.PaystackPop) return resolve(window.PaystackPop);
      s.addEventListener("load", done, { once: true });
      s.addEventListener("error", function () { reject(new Error("Could not load the Paystack popup script.")); }, { once: true });
      // fallback in case the script loaded between the check and the listener
      var t = setInterval(function () {
        if (window.PaystackPop) { clearInterval(t); done(); }
      }, 300);
      setTimeout(function () { clearInterval(t); }, 10000);
    });
  }

  // ---------------------------------------------------------------
  // Resume the server-created transaction in the Paystack popup.
  //   accessCode: from /api/paystack-initialize
  //   onSuccess(reference)  -> called when the popup reports success
  //   onCancel()            -> popup closed without success (still pending)
  //   onError(message)      -> popup reported an error (e.g. declined)
  // ---------------------------------------------------------------
  async function openPopup(reference, accessCode, handlers) {
    handlers = handlers || {};
    var Pop = await loadScript();
    var key = publicKey();
    if (!key) { handlers.onError && handlers.onError("Paystack public key is not configured."); return; }

    var pop = new Pop();
    // InlineJS v2: resumeTransaction({ accessCode, onSuccess, onCancel, onError })
    pop.resumeTransaction(accessCode, {
      onSuccess: function (txn) {
        var ref = (txn && (txn.reference || txn.trxref)) || reference;
        handlers.onSuccess && handlers.onSuccess(ref);
      },
      onCancel: function () {
        handlers.onCancel && handlers.onCancel();
      },
      onError: function (err) {
        handlers.onError && handlers.onError((err && (err.message || err.gateway_response)) || "Payment was declined or could not be completed.");
      },
    });
  }

  window.StorePaystack = {
    initialize: initialize,
    verify: verify,
    openPopup: openPopup,
    loadScript: loadScript,
    downloadUrl: downloadUrl,
    publicKey: publicKey,
  };
})();