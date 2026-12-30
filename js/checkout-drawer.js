(function () {
  "use strict";

  var state = {
    open: false,
    paymentMethod: "mtn_momo",
    submitting: false,
    feedback: null,
    // When paying by Mobile Money, reuse the telephone number by default
    // instead of making the customer type it a second time.
    momoSameAsPhone: true,
    // Email of the account whose profile was last copied into `customer`.
    profileSyncedEmail: "",
    customer: {
      fullName: "",
      email: "",
      phone: "",
      address: "",
      notes: "",
      momoNumber: "",
    },
  };

  var backdropEl, drawerEl, bodyEl, footerEl, lockedScrollY = 0;

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // Site-root-relative asset path -> URL that works from the root pages and
  // from /pages/*.html (one level down).
  function assetUrl(path) {
    var inPages = /\/pages\//.test(window.location.pathname);
    return (inPages ? "../" : "") + String(path || "").replace(/^\.\//, "");
  }

  function accountHref() {
    var inPages = /\/pages\//.test(window.location.pathname);
    return inPages ? "account.html" : "pages/account.html";
  }

  // Copy the signed-in account's profile into the checkout form the first time
  // the drawer opens for that account, so the customer never re-types it. The
  // profile arrives asynchronously from Supabase, so the drawer also re-syncs
  // when the account module notifies that the profile/session changed.
  function syncFromAccount() {
    if (!window.StoreAccount || !window.StoreAccount.hasAccount()) return;
    var p = window.StoreAccount.getProfile();
    if (state.profileSyncedEmail === p.email) return;
    state.profileSyncedEmail = p.email;
    var c = state.customer;
    ["fullName", "email", "phone", "address", "momoNumber", "notes"].forEach(function (k) {
      c[k] = p[k] || "";
    });
    state.momoSameAsPhone = p.momoSameAsPhone !== false;
  }

  function ensureMounted() {
    if (drawerEl) return;

    backdropEl = document.createElement("div");
    backdropEl.className = "checkout-backdrop";
    backdropEl.setAttribute("aria-hidden", "true");

    drawerEl = document.createElement("aside");
    drawerEl.className = "checkout-drawer";
    drawerEl.setAttribute("role", "dialog");
    drawerEl.setAttribute("aria-modal", "true");
    drawerEl.setAttribute("aria-label", "Checkout");

    drawerEl.innerHTML =
      '<div class="checkout-header">' +
        '<div><h2 style="margin:0;font-size:18px;">Checkout</h2><small id="checkoutSubtitle" style="color:#6b7280;"></small></div>' +
        '<button type="button" class="checkout-close" id="checkoutCloseBtn" aria-label="Close checkout">&times;</button>' +
      '</div>' +
      '<div class="checkout-body" id="checkoutBody"></div>' +
      '<div class="checkout-footer" id="checkoutFooter"></div>';

    document.body.appendChild(backdropEl);
    document.body.appendChild(drawerEl);

    bodyEl = document.getElementById("checkoutBody");
    footerEl = document.getElementById("checkoutFooter");

    document.getElementById("checkoutCloseBtn").addEventListener("click", close);
    backdropEl.addEventListener("click", close);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && state.open) close();
    });

    if (window.StoreCart) {
      window.StoreCart.subscribe(function () {
        if (state.open) render();
      });
    }

    // The account session/profile loads after the first paint; when it arrives
    // (or the user signs in / out) refresh the drawer's account banner + prefill.
    if (window.StoreAccount && window.StoreAccount.subscribe) {
      window.StoreAccount.subscribe(function () {
        if (!state.open) return;
        syncFromAccount();
        render();
      });
    }
  }

  function lockScroll() {
    lockedScrollY = window.scrollY || window.pageYOffset || 0;
    document.body.style.position = "fixed";
    document.body.style.top = "-" + lockedScrollY + "px";
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
  }

  function unlockScroll() {
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    window.scrollTo(0, lockedScrollY);
  }

  function open() {
    ensureMounted();
    if (state.open) return;
    state.open = true;
    state.feedback = null;
    syncFromAccount();
    lockScroll();
    backdropEl.classList.add("open");
    drawerEl.classList.add("open");
    render();
  }

  function close() {
    if (!state.open) return;
    state.open = false;
    backdropEl.classList.remove("open");
    drawerEl.classList.remove("open");
    unlockScroll();
  }

  // The number a Mobile Money prompt should be sent to: the phone number when
  // "same as telephone number" is on, otherwise the separately-entered one.
  function effectiveMomoNumber() {
    var c = state.customer;
    return (state.momoSameAsPhone ? c.phone : c.momoNumber).trim();
  }

  // Ghana Mobile Money network from the number's prefix. Mobile numbers are
  // 0XX XXX XXXX (or +233 XX XXX XXXX); the 024/054/055/059 etc. prefixes
  // identify the network. Returns "mtn_momo" | "telecel_cash" | "at_money" | null.
  function momoNetworkOf(number) {
    var digits = String(number || "").replace(/\D/g, "");
    if (digits.indexOf("233") === 0) digits = "0" + digits.slice(3);
    var m = digits.match(/^0(\d{2})/);
    if (!m) return null;
    var prefix = m[1];
    // MTN: 024, 054, 055, 059  |  Telecel: 020, 050  |  AirtelTigo: 026, 056, 027, 057
    if (["24", "54", "55", "59"].indexOf(prefix) !== -1) return "mtn_momo";
    if (["20", "50"].indexOf(prefix) !== -1) return "telecel_cash";
    if (["26", "56", "27", "57"].indexOf(prefix) !== -1) return "at_money";
    return null;
  }

  var MOMO_LABEL = {
    mtn_momo: "MTN Mobile Money",
    telecel_cash: "Telecel Cash",
    at_money: "AT Money",
  };

  // If the user says "use my telephone number" but that number belongs to a
  // different network than the selected wallet, a MoMo prompt would never
  // arrive — return a message telling them what to do instead.
  function momoNetworkMismatch() {
    if (!state.momoSameAsPhone) return null;
    var selected = state.paymentMethod;
    if (!MOMO_LABEL[selected]) return null;
    var detected = momoNetworkOf(state.customer.phone);
    if (!detected || detected === selected) return null;
    return (
      "Your telephone number looks like a " + MOMO_LABEL[detected] + " number, but " + MOMO_LABEL[selected] +
      " is selected. Turn off \"Use my telephone number for payment\" and enter a " + MOMO_LABEL[selected] +
      " number, or switch to " + MOMO_LABEL[detected] + "."
    );
  }

  function validate(summary) {
    if (!summary.items.length) return "Your cart is empty.";
    var c = state.customer;
    if (!c.fullName.trim()) return "Please enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) {
      return "Please enter a valid email address for receipts and digital delivery.";
    }
    if (!c.phone.trim()) return "Please enter your telephone number.";
    if (summary.hasPhysical && !c.address.trim()) {
      return "Delivery address is required for physical equipment.";
    }
    // Mobile Money numbers are typed in Paystack's own popup; the prefilled
    // number above is a hint only (a network mismatch shows a warning, it does
    // not block payment).
    return null;
  }

  // Checkout payment method -> Paystack channel. Visa/Mastercard are "card";
  // the three Mobile Money wallets all go through Paystack's "mobile_money"
  // channel (Paystack's popup handles MTN / Telecel / AT inside it).
  function paystackChannel() {
    return state.paymentMethod === "visa" || state.paymentMethod === "mastercard" ? "card" : "mobile_money";
  }

  async function processPayment(summary) {
    var err = validate(summary);
    if (err) {
      state.feedback = { type: "error", message: err };
      render();
      return;
    }
    if (!window.StorePaystack) {
      state.feedback = { type: "error", message: "Payment is not configured. Please try again later." };
      render();
      return;
    }

    state.submitting = true;
    state.feedback = null;
    render();

    var email = state.customer.email.trim();
    var hasPhysical = summary.hasPhysical;
    var digitalItems = summary.items.filter(function (i) { return i.isDigital; });

    try {
      // 1) Server creates the PENDING order from Supabase prices + stock and
      //    initialises the Paystack transaction. The browser sends only ids,
      //    quantities and customer details — never a price or amount.
      var authToken = null;
      if (window.StoreAccount && window.StoreAccount.hasAccount && window.StoreAccount.hasAccount()) {
        authToken = window.StoreAccount.getAccessToken ? window.StoreAccount.getAccessToken() : null;
      }
      var init = await window.StorePaystack.initialize({
        items: summary.items.map(function (i) { return { id: i.id, qty: i.qty }; }),
        customer: {
          name: state.customer.fullName.trim(),
          email: email,
          phone: state.customer.phone.trim(),
          address: hasPhysical ? state.customer.address.trim() : "",
          notes: state.customer.notes.trim(),
        },
        channel: paystackChannel(),
      }, authToken);

      if (!init || !init.ok) {
        // Out of stock / archived / price changed after adding to cart
        if (init && init.unavailable && init.unavailable.length) {
          init.unavailable.forEach(function (u) { if (u.id) window.StoreCart.removeItem(u.id); });
        }
        state.feedback = { type: "error", message: (init && init.error) || "Could not start the payment. Please try again." };
        return;
      }

      var reference = init.reference;
      var totalLabel = init.totalLabel || window.StoreCart.formatMoney(summary.grandTotal, summary.currency);

      // 2) Open the Paystack popup on the server-created transaction. No card
      //    number or MoMo PIN is ever typed into this site.
      var outcome = await new Promise(function (resolve) {
        window.StorePaystack.openPopup(reference, init.access_code, {
          onSuccess: function (ref) { resolve({ state: "success", reference: ref || reference }); },
          onCancel: function () { resolve({ state: "cancel" }); },
          onError: function (msg) { resolve({ state: "error", message: msg }); },
        });
      });

      if (outcome.state === "cancel") {
        state.feedback = { type: "error", message: "Payment cancelled — your cart is saved. You can try again when ready." };
        return;
      }
      if (outcome.state === "error") {
        state.feedback = { type: "error", message: outcome.message || "Payment was not completed." };
        return;
      }

      // 3) Verify on the server (status, amount, currency). Only a verified
      //    payment marks the order paid and releases premium downloads.
      var verified = await window.StorePaystack.verify(outcome.reference || reference);
      if (!verified || verified.status !== "paid") {
        state.feedback = {
          type: "error",
          message: (verified && verified.error) || "Your payment could not be confirmed yet. If you were charged, contact support with reference " + reference + ".",
        };
        return;
      }

      // Paid: record locally for the account, show the receipt + downloads.
      var orderRef = verified.orderRef || reference;
      var order = {
        orderRef: orderRef,
        to: email,
        name: state.customer.fullName.trim(),
        phone: state.customer.phone.trim(),
        momoNumber: effectiveMomoNumber(),
        address: hasPhysical ? state.customer.address.trim() : "",
        notes: state.customer.notes.trim(),
        totalLabel: totalLabel,
        method: state.paymentMethod,
        hasPhysical: hasPhysical,
        items: summary.items.map(function (i) {
          return { name: i.name, qty: i.qty, isDigital: i.isDigital, downloadUrl: i.downloadUrl || "", preOrder: !!i.preOrder };
        }),
      };
      if (window.StoreNotify) window.StoreNotify.saveOrder(order);

      // Save the profile details to the signed-in account (the ORDER itself
      // was already written by the server; saveOrder is a no-op there now).
      var savedToAccount = false;
      if (window.StoreAccount && window.StoreAccount.hasAccount()) {
        var profileRes = await window.StoreAccount.saveProfile({
          fullName: state.customer.fullName.trim(),
          email: email,
          phone: state.customer.phone.trim(),
          address: state.customer.address.trim(),
          momoNumber: state.customer.momoNumber.trim(),
          momoSameAsPhone: state.momoSameAsPhone,
        });
        savedToAccount = !!(profileRes && profileRes.ok);
        if (window.StoreAccount.loadOrders) window.StoreAccount.loadOrders();
      }

      // Digital downloads: only the PAID fulfilment from the server.
      var paidDigital = (verified.fulfilment || []).filter(function (f) { return f.download_url; });
      var delivery = (window.StoreNotify && paidDigital.length)
        ? await window.StoreNotify.sendReceipt({
            ...order,
            items: paidDigital.map(function (d) { return { name: d.name, downloadUrl: (window.StorePaystack ? window.StorePaystack.downloadUrl(reference, d.product_id) : d.download_url) }; }),
          })
        : { sent: false, reason: "no-provider" };

      var message = "Payment confirmed (" + orderRef + ").";
      var hasPreOrder = order.items.some(function (i) { return i.preOrder; });
      if (hasPreOrder) {
        message += " Your pre-order is recorded \u2014 we will contact you on " + email + " when the item is ready to dispatch.";
      } else if (digitalItems.length) {
        message += delivery.sent ? " Download link sent to " + email + "." : " Your download is available below.";
      } else {
        message += " We will contact you on " + email + " about dispatch.";
      }
      if (savedToAccount) message += " Your details are saved to your account for faster checkout next time.";

      state.feedback = {
        type: "success",
        message: message,
        emailSent: digitalItems.length ? !!delivery.sent : null,
        email: email,
        receipt: {
          orderRef: orderRef,
          reference: reference,
          totalLabel: totalLabel,
          method: state.paymentMethod,
          digitalItems: paidDigital,
          hasPhysical: hasPhysical,
        },
      };
      window.StoreCart.clearCart();
    } catch (e) {
      state.feedback = {
        type: "error",
        message: (e && e.message) || "Payment could not be completed. Please try again.",
      };
    } finally {
      state.submitting = false;
      render();
    }
  }

  function render() {
    var summary = window.StoreCart
      ? window.StoreCart.getSummary()
      : { items: [], count: 0, subtotal: 0, discountTotal: 0, grandTotal: 0, hasPhysical: false, hasDigital: false, currency: "GHS" };

    var fmt = function (n) { return window.StoreCart.formatMoney(n, summary.currency); };
    var sub = document.getElementById("checkoutSubtitle");
    if (sub) {
      sub.textContent = summary.count
        ? summary.count + (summary.count === 1 ? " item" : " items") + (summary.hasPhysical && summary.hasDigital ? " (Mixed order)" : summary.hasDigital ? " (Digital delivery)" : " (Physical dispatch)")
        : (state.feedback && state.feedback.type === "success" ? "Order complete" : "Cart is empty");
    }

    var feedbackHtml = "";
    if (state.feedback) {
      var isOk = state.feedback.type === "success";
      var notEmailed = isOk && state.feedback.emailSent === false;
      feedbackHtml =
        '<div class="checkout-alert ' + (isOk ? "is-success" : "is-error") + '">' +
          '<strong>' + (isOk ? "Order Confirmed" : "Check Details") + ':</strong> ' + esc(state.feedback.message) +
          (notEmailed
            ? '<div style="margin-top:6px;font-size:12px;opacity:0.85;">Automated email delivery is not configured yet \u2014 use the link below now, or save it for your records.</div>'
            : "") +
          (isOk && state.feedback.receipt && state.feedback.receipt.digitalItems.length
            ? '<div style="margin-top:8px;"><strong>Digital Downloads:</strong><ul style="margin:4px 0 0 18px;">' +
              state.feedback.receipt.digitalItems.map(function (d) {
                // Server-gated URL: /api/paystack-download only releases the file
                // when the order is paid and contains this product.
                var href = window.StorePaystack && state.feedback.receipt.reference
                  ? window.StorePaystack.downloadUrl(state.feedback.receipt.reference, d.product_id)
                  : "";
                return '<li>' + esc(d.name) + (href ? ' &mdash; <a href="' + esc(href) + '" target="_blank" rel="noopener">Download Link</a>' : ' (no download URL on file \u2014 contact support)') + '</li>';
              }).join("") + '</ul></div>'
            : "") +
        '</div>';
    }

    // After a successful order the cart is empty: show the confirmation on its
    // own instead of an empty checkout form (which would also hide the alert
    // above the fold).
    if (state.feedback && state.feedback.type === "success" && !summary.items.length) {
      bodyEl.innerHTML = feedbackHtml;
      bodyEl.scrollTop = 0;
      footerEl.innerHTML =
        '<button type="button" id="checkoutDoneBtn" class="btn btn-primary checkout-pay-btn">Continue Shopping</button>';
      var doneBtn = document.getElementById("checkoutDoneBtn");
      if (doneBtn) {
        doneBtn.addEventListener("click", function () {
          state.feedback = null;
          close();
        });
      }
      return;
    }

    var itemsHtml = summary.items.length
      ? summary.items.map(function (item) {
          // Icon image path is stored site-root-relative ("imgs/..."); the drawer
          // is only ever mounted inside /pages/*.html, so one level up.
          var thumb = item.iconImage
            ? '<img class="cart-thumb-img" src="../' + esc(item.iconImage) + '" alt="" data-icon-fallback="' + esc(item.icon) + '" />'
            : esc(item.icon);
          return (
            '<div class="cart-row">' +
              '<div class="cart-thumb ' + esc(item.banner) + '">' + thumb + '</div>' +
              '<div class="cart-meta">' +
                '<div class="cart-title">' + esc(item.name) + '</div>' +
                '<div class="cart-type">' + (item.isDigital ? "Digital Solution" : "Physical Equipment") + ' &bull; Unit: ' + esc(fmt(item.price)) +
                  (item.originalPrice ? ' <del>' + esc(fmt(item.originalPrice)) + '</del>' : '') +
                  (item.preOrder ? ' <span class="preorder-tag">Pre-Order</span>' : '') +
                '</div>' +
                '<div class="cart-actions">' +
                  (item.isDigital
                    ? '<span class="cart-qty-fixed">Qty: 1</span>'
                    : '<div class="qty-stepper">' +
                        '<button type="button" data-qty-dec="' + esc(item.id) + '" aria-label="Decrease quantity">&minus;</button>' +
                        '<span>' + item.qty + '</span>' +
                        '<button type="button" data-qty-inc="' + esc(item.id) + '" aria-label="Increase quantity">+</button>' +
                      '</div>') +
                  '<button type="button" class="cart-remove" data-remove="' + esc(item.id) + '">Remove</button>' +
                '</div>' +
              '</div>' +
              '<div class="cart-line-total">' + esc(fmt(item.lineTotal)) + '</div>' +
            '</div>'
          );
        }).join("")
      : '<p style="color:#6b7280;padding:12px 0;">No items in cart. Add an instrument or paid solution to continue.</p>';

    var c = state.customer;
    var shippingReq = summary.hasPhysical ? "required" : "";
    var shippingLabel = summary.hasPhysical
      ? "Delivery Address *"
      : "Delivery Address (Optional for digital solutions)";

    var pm = state.paymentMethod;
    var isMomo = pm === "mtn_momo" || pm === "telecel_cash" || pm === "at_money";

    var signedIn = !!(window.StoreAccount && window.StoreAccount.hasAccount());
    var accountBoxHtml = window.StoreAccount
      ? '<div class="checkout-account-box">' +
          (signedIn
            ? '<div class="ca-main"><span class="account-avatar" aria-hidden="true">' + esc(window.StoreAccount.initials()) + '</span>' +
                '<span>Signed in as <strong>' + esc(c.email || window.StoreAccount.getProfile().email) + '</strong> \u2014 details filled from your account.</span></div>' +
                '<a class="checkout-account-link" href="' + esc(accountHref()) + '">Edit profile</a>'
            : '<div class="ca-main"><span>Have an account? Sign in and your details fill in automatically.</span></div>' +
                '<a class="checkout-account-link" href="' + esc(accountHref()) + '">Sign in</a>') +
        '</div>'
      : '';

    // Payment method -> logo file in imgs/payment (site-root-relative).
    var PAY_LOGO = {
      mtn_momo: "imgs/payment/mtn-momo.svg",
      telecel_cash: "imgs/payment/telecel-cash.svg",
      at_money: "imgs/payment/at-money.svg",
      visa: "imgs/payment/visa.svg",
      mastercard: "imgs/payment/mastercard.svg",
    };

    var paymentButton = function (method, label) {
      return '<button type="button" class="pay-option ' + (pm === method ? "active" : "") + '" data-pay="' + method + '" aria-pressed="' + (pm === method ? "true" : "false") + '" title="' + esc(label) + '">' +
        '<img class="pay-option-logo" src="' + esc(assetUrl(PAY_LOGO[method])) + '" alt="' + esc(label) + '" />' +
      '</button>';
    };

    bodyEl.innerHTML =
      feedbackHtml +
      '<section class="checkout-section">' +
        '<h3>A. Cart Summary</h3>' +
        '<div class="cart-items">' + itemsHtml + '</div>' +
        '<div class="totals-box">' +
          '<div class="totals-row"><span>Subtotal</span><span>' + esc(fmt(summary.subtotal)) + '</span></div>' +
          (summary.discountTotal > 0
            ? '<div class="totals-row"><span>Discount</span><span style="color:#15803d;">&minus;' + esc(fmt(summary.discountTotal)) + '</span></div>'
            : '') +
          '<div class="totals-row grand"><span>Grand Total</span><span>' + esc(fmt(summary.grandTotal)) + '</span></div>' +
        '</div>' +
      '</section>' +
      '<section class="checkout-section">' +
        '<h3>B. Customer &amp; Shipping Details</h3>' +
        accountBoxHtml +
        '<div class="form-group"><label>Full Name *</label><input type="text" class="form-control" data-field="fullName" value="' + esc(c.fullName) + '" placeholder="Kwame Mensah" required /></div>' +
        '<div class="form-group"><label>Email Address * (receipts &amp; digital links)</label><input type="email" class="form-control" data-field="email" value="' + esc(c.email) + '" placeholder="kwame@example.com" required /></div>' +
        '<div class="form-group"><label>Telephone Number *</label><input type="tel" class="form-control" data-field="phone" value="' + esc(c.phone) + '" placeholder="+233 24 000 0000" required /></div>' +
        '<div class="form-group"><label>' + esc(shippingLabel) + '</label><input type="text" class="form-control" data-field="address" value="' + esc(c.address) + '" placeholder="Street, suburb, city" ' + shippingReq + ' /></div>' +
        '<div class="form-group"><label>Additional Notes (optional)</label><textarea rows="2" class="form-control" data-field="notes" placeholder="Site access, calibration notes...">' + esc(c.notes) + '</textarea></div>' +
      '</section>' +
      '<section class="checkout-section">' +
        '<h3>C. Payment Options</h3>' +
        '<div class="payment-group-label">Mobile Money</div>' +
        '<div class="payment-grid payment-grid-3">' +
          paymentButton("mtn_momo", "MTN Mobile Money") +
          paymentButton("telecel_cash", "Telecel Cash") +
          paymentButton("at_money", "AT Money") +
        '</div>' +
        '<div class="payment-group-label" style="margin-top:10px;">Bank Cards</div>' +
        '<div class="payment-grid">' +
          paymentButton("visa", "Visa") +
          paymentButton("mastercard", "Mastercard") +
        '</div>' +
        (isMomo
          ? '<div class="momo-same-switch">' +
              '<label class="switch" for="momoSameSwitch">' +
                '<input type="checkbox" id="momoSameSwitch" data-momo-same ' + (state.momoSameAsPhone ? "checked" : "") + ' />' +
                '<span class="switch-track" aria-hidden="true"></span>' +
                '<span class="switch-label">Use my telephone number for payment</span>' +
              '</label>' +
            '</div>' +
            (state.momoSameAsPhone
              ? '<div class="momo-using-phone" id="momoUsingPhone">' +
                  (c.phone.trim()
                    ? 'Your telephone number <strong>' + esc(c.phone.trim()) + '</strong> will be shown as the Mobile Money number in the Paystack prompt' +
                      (momoNetworkOf(c.phone) && momoNetworkOf(c.phone) !== pm
                        ? ' <span class="momo-network">(' + esc(MOMO_LABEL[momoNetworkOf(c.phone)]) + ')</span>'
                        : '')
                    : 'Enter your telephone number above — it will be shown as the Mobile Money number in the Paystack prompt.') +
                '</div>' +
                (momoNetworkMismatch()
                  ? '<div class="momo-warn" id="momoWarn" role="alert">' + esc(momoNetworkMismatch()) + '</div>'
                  : '')
              : '<div class="form-group" style="margin-top:12px;"><label>Mobile Money Number *</label><input type="tel" class="form-control" data-field="momoNumber" value="' + esc(c.momoNumber) + '" placeholder="024 / 055 / 020 / 026 number" /></div>') +
            '<div class="pay-note" style="margin-top:12px;">You will confirm the Mobile Money payment in Paystack\u2019s secure prompt. Your MoMo PIN is never entered on this site.</div>'
          : '<div class="pay-note" style="margin-top:12px;">You will be redirected to a PCI-compliant card checkout prompt. Card numbers are never stored in this browser.</div>') +
      '</section>';

    // The Paystack popup asks for the Mobile Money number itself, so the
    // number above is only a hint/prefill — a network mismatch warns but
    // does not block payment.
    var payDisabled = state.submitting || !summary.items.length;
    footerEl.innerHTML =
      '<button type="button" id="checkoutPayBtn" class="btn btn-primary checkout-pay-btn" ' + (payDisabled ? "disabled" : "") + '>' +
        (state.submitting ? "Processing Payment\u2026" : "Pay (" + esc(fmt(summary.grandTotal)) + ")") +
      '</button>';

    bodyEl.querySelectorAll("[data-qty-dec]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-qty-dec");
        var row = summary.items.find(function (x) { return x.id === id; });
        if (row) window.StoreCart.setQty(id, row.qty - 1);
      });
    });
    bodyEl.querySelectorAll("[data-qty-inc]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-qty-inc");
        var row = summary.items.find(function (x) { return x.id === id; });
        if (row) window.StoreCart.setQty(id, row.qty + 1);
      });
    });
    bodyEl.querySelectorAll("[data-remove]").forEach(function (b) {
      b.addEventListener("click", function () {
        window.StoreCart.removeItem(b.getAttribute("data-remove"));
      });
    });
    bodyEl.querySelectorAll(".cart-thumb-img[data-icon-fallback]").forEach(function (img) {
      img.addEventListener("error", function () {
        var span = document.createElement("span");
        span.textContent = img.getAttribute("data-icon-fallback") || "";
        img.replaceWith(span);
      });
    });
    bodyEl.querySelectorAll("[data-field]").forEach(function (inp) {
      inp.addEventListener("input", function () {
        var field = inp.getAttribute("data-field");
        state.customer[field] = inp.value;
        if (field === "phone") {
          var hint = document.getElementById("momoUsingPhone");
          var network = momoNetworkOf(inp.value);
          if (hint) {
            var p = inp.value.trim();
            hint.innerHTML = p
              ? 'Your telephone number <strong>' + esc(p) + '</strong> will be shown as the Mobile Money number in the Paystack prompt' +
                (network && network !== pm ? ' <span class="momo-network">(' + esc(MOMO_LABEL[network]) + ')</span>' : '')
              : 'Enter your telephone number above — it will be shown as the Mobile Money number in the Paystack prompt.';
          }
          // Show/hide the network-mismatch warning live as the user types.
          var warn = document.getElementById("momoWarn");
          var mismatch = momoNetworkMismatch();
          if (mismatch) {
            if (!warn) {
              warn = document.createElement("div");
              warn.id = "momoWarn";
              warn.className = "momo-warn";
              warn.setAttribute("role", "alert");
              var phoneGroup = bodyEl.querySelector('[data-field="phone"]');
              if (phoneGroup && phoneGroup.parentNode) phoneGroup.parentNode.appendChild(warn);
            }
            warn.textContent = mismatch;
          } else if (warn) {
            warn.remove();
          }
          var payBtnNow = document.getElementById("checkoutPayBtn");
          if (payBtnNow && !state.submitting) payBtnNow.disabled = !window.StoreCart.getSummary().items.length;
        }
      });
    });
    var sameSwitch = bodyEl.querySelector("[data-momo-same]");
    if (sameSwitch) {
      sameSwitch.addEventListener("change", function () {
        state.momoSameAsPhone = sameSwitch.checked;
        render();
      });
    }
    bodyEl.querySelectorAll("[data-pay]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var next = btn.getAttribute("data-pay");
        state.paymentMethod = next;
        // Picking a MoMo wallet that doesn't match the telephone number's
        // network: switch off "use my telephone number" and offer the phone
        // number as a starting point for the wallet number instead.
        if (MOMO_LABEL[next] && state.momoSameAsPhone) {
          var detected = momoNetworkOf(state.customer.phone);
          if (detected && detected !== next) {
            state.momoSameAsPhone = false;
            if (!state.customer.momoNumber) state.customer.momoNumber = state.customer.phone.trim();
          }
        }
        render();
      });
    });

    var payBtn = document.getElementById("checkoutPayBtn");
    if (payBtn) {
      payBtn.addEventListener("click", function () {
        processPayment(window.StoreCart.getSummary());
      });
    }
  }

  window.CheckoutDrawer = {
    open: open,
  };
})();
