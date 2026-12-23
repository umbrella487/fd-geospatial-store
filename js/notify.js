// ---------------------------------------------------------------------------
// Order fulfilment / notifications.
//
// Kept separate from the checkout UI so the delivery channel can change
// without touching the drawer. Right now there is no mail provider wired up:
// the success screen shows the download links directly and tells the user
// plainly that an email was NOT sent.
//
// To enable real email delivery, add an endpoint to SUPABASE_CONFIG, e.g. a
// Supabase Edge Function that calls Resend/SendGrid:
//
//   mailEndpoint: "https://<project>.supabase.co/functions/v1/send-receipt"
//   mailAnonKey:  "<anon key>"     // optional Bearer for the function
//
// The endpoint receives a JSON body:
//   { to, name, orderRef, totalLabel, method, items: [{ name, downloadUrl }] }
// and should reply 2xx on success.
// ---------------------------------------------------------------------------
(function () {
  "use strict";

  var ORDERS_KEY = "fd_store_orders_v1";

  function readOrders() {
    try {
      var raw = localStorage.getItem(ORDERS_KEY);
      var parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveOrder(order) {
    try {
      var orders = readOrders();
      orders.unshift(order);
      localStorage.setItem(ORDERS_KEY, JSON.stringify(orders.slice(0, 50)));
    } catch (_) {
      /* storage may be blocked */
    }
  }

  function mailConfig() {
    var cfg = window.SUPABASE_CONFIG || {};
    if (!cfg.mailEndpoint) return null;
    return { endpoint: cfg.mailEndpoint, key: cfg.mailAnonKey || "" };
  }

  // Sends the receipt/delivery email when a mail endpoint is configured.
  // Resolves { sent: boolean, reason?: string } and never throws.
  async function sendReceipt(order) {
    var mail = mailConfig();
    if (!mail) {
      return { sent: false, reason: "no-provider" };
    }
    try {
      var headers = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      if (mail.key) headers.Authorization = "Bearer " + mail.key;
      var res = await fetch(mail.endpoint, {
        method: "POST",
        headers: headers,
        body: JSON.stringify(order),
      });
      if (!res.ok) return { sent: false, reason: "HTTP " + res.status };
      return { sent: true };
    } catch (err) {
      return { sent: false, reason: (err && err.message) || "network error" };
    }
  }

  window.StoreNotify = {
    sendReceipt: sendReceipt,
    saveOrder: saveOrder,
    getOrders: readOrders,
  };
})();
