// ---------------------------------------------------------------------------
// Store account (Supabase Auth + profiles + orders).
//
// Authentication is real: the account lives in Supabase Auth (email + password,
// WebAuthn passkeys and TOTP two-factor), and the profile / order history live
// in the public.profiles and public.orders tables with Row Level Security.
// The browser only holds the Supabase session token (localStorage), never the
// password and never the profile data.
//
// Passkeys use Supabase's **Passkeys** feature (a separate feature from the
// MFA WebAuthn factor path, which the project has disabled):
//   list      GET    /passkeys
//   register  POST   /passkeys/registration/options -> {challenge_id, options}
//             POST   /passkeys/registration/verify  {challenge_id, credential}
//   remove    DELETE /passkeys/{id}
//   sign-in   POST   /passkeys/authentication/options -> {challenge_id, options}
//             POST   /passkeys/authentication/verify {challenge_id, credential}
// TOTP two-factor uses the MFA factor endpoints: POST /factors, then
// POST /factors/{id}/challenge and /verify with {challenge_id, code}.
// Auth REST calls go straight to <project>/auth/v1 — no SDK needed.
//
// Exposed as window.StoreAccount (async where a request is involved).
// ---------------------------------------------------------------------------
(function () {
  "use strict";

  var listeners = [];
  var state = {
    session: null, // { access_token, refresh_token, expires_at, user }
    user: null, // the Supabase auth user (with .factors)
    profile: emptyProfile(),
    orders: null, // array once loaded
    verified: false, // true once Supabase has accepted the session (/user answered)
    profileError: null, // last profiles request error (e.g. missing GRANT), shown to the user
    passkeys: [], // cached list from GET /auth/v1/passkeys
  };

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

  function cfg() {
    var c = window.SUPABASE_CONFIG || {};
    return {
      url: String(c.url || "").replace(/\/+$/, ""),
      key: c.publishableKey || "",
    };
  }

  function authHeaders(extra) {
    var c = cfg();
    var h = {
      apikey: c.key,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
    if (state.session && state.session.access_token)
      h.Authorization = "Bearer " + state.session.access_token;
    return Object.assign(h, extra || {});
  }

  async function authFetch(path, opts) {
    var c = cfg();
    if (!c.url || !c.key)
      throw new Error("Auth is not configured (missing Supabase url/key).");
    opts = opts || {};
    // Never let a hung request freeze the page: abort after 15s.
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 15000);
    try {
      var res = await fetch(c.url + "/auth/v1" + path, {
        method: opts.method || "GET",
        headers: authHeaders(opts.headers),
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: controller.signal,
      });
      var text = await res.text();
      var data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch (_) {
        data = null;
      }
      if (!res.ok) {
        var msg =
          (data &&
            (data.msg || data.error_description || data.message || data.error)) ||
          "HTTP " + res.status;
        var code = data && (data.error_code || data.code);
        // Supabase's raw rate-limit wording ("email rate limit exceeded") means
        // nothing to a customer, so say what happened and what to do.
        if (code === "over_email_send_rate_limit" || /email rate limit/i.test(String(msg))) {
          msg = "We can't send any more emails right now. Please wait about an hour and try again, or contact us and we'll help you get set up.";
        } else if (res.status === 429 || code === "over_request_rate_limit") {
          msg = "Too many attempts. Please wait a minute and try again.";
        }
        var err = new Error(String(msg));
        err.status = res.status;
        err.code = code;
        throw err;
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  // --- Session persistence ------------------------------------------------------
  function readSession() {
    try {
      var raw = localStorage.getItem("fd_store_session_v1");
      var s = raw ? JSON.parse(raw) : null;
      if (!s || !s.access_token) return null;
      return s;
    } catch (_) {
      return null;
    }
  }

  function writeSession(session) {
    try {
      if (session && session.access_token)
        localStorage.setItem("fd_store_session_v1", JSON.stringify(session));
      else localStorage.removeItem("fd_store_session_v1");
    } catch (_) {}
    state.session = session && session.access_token ? session : null;
    state.user =
      state.session && state.session.user ? state.session.user : null;
    if (!state.user) {
      state.profile = emptyProfile();
      state.verified = false;
    }
  }

  function sessionFrom(data) {
    if (!data || !data.access_token) return null;
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token || "",
      expires_at:
        data.expires_at ||
        Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
      user: data.user || null,
    };
  }

  async function refreshSession() {
    var s = state.session;
    if (!s || !s.refresh_token) return false;
    try {
      var data = await authFetch("/token?grant_type=refresh_token", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: { refresh_token: s.refresh_token },
      });
      var next = sessionFrom(data);
      if (!next) return false;
      next.user = next.user || data.user || s.user;
      writeSession(next);
      return true;
    } catch (_) {
      writeSession(null);
      return false;
    }
  }

  // The old local-only profile is migrated the first time that user signs in.
  function legacyProfile() {
    try {
      var raw = localStorage.getItem("fd_store_account_v1");
      var p = raw ? JSON.parse(raw) : null;
      return p && typeof p === "object" ? p : null;
    } catch (_) {
      return null;
    }
  }

  function forgetLegacyProfile() {
    try {
      localStorage.removeItem("fd_store_account_v1");
    } catch (_) {}
  }

  // --- Profile + orders (PostgREST with the user's access token) ------------
  function restHeaders(extra) {
    var c = cfg();
    return Object.assign(
      {
        apikey: c.key,
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization:
          "Bearer " + (state.session ? state.session.access_token : ""),
      },
      extra || {},
    );
  }

  async function rest(path, opts) {
    var c = cfg();
    opts = opts || {};
    var res = await fetch(c.url + "/rest/v1/" + path, {
      method: opts.method || "GET",
      headers: restHeaders(opts.headers),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    var text = await res.text();
    var data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      var err = new Error(
        (data && (data.message || data.hint || data.error)) ||
          "HTTP " + res.status,
      );
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function profileFromRow(row, user) {
    var p = emptyProfile();
    p.fullName = (row && row.full_name) || "";
    p.email = (row && row.email) || (user && user.email) || "";
    p.phone = (row && row.phone) || "";
    p.address = (row && row.address) || "";
    p.momoNumber = (row && row.momo_number) || "";
    p.momoSameAsPhone = row ? row.momo_same_as_phone !== false : true;
    p.notes = (row && row.notes) || "";
    return p;
  }

  function profileToRow(userId, profile) {
    var p = Object.assign(emptyProfile(), profile || {});
    return {
      id: userId,
      full_name: String(p.fullName || "").trim(),
      email: String(p.email || "")
        .trim()
        .toLowerCase(),
      phone: String(p.phone || "").trim(),
      address: String(p.address || "").trim(),
      momo_number: String(p.momoNumber || "").trim(),
      momo_same_as_phone: p.momoSameAsPhone !== false,
      notes: String(p.notes || "").trim(),
    };
  }

  async function loadProfile() {
    if (!state.user) return emptyProfile();
    try {
      var rows = await rest(
        "profiles?id=eq." + encodeURIComponent(state.user.id) + "&select=*",
      );
      state.profileError = null;
      if (rows && rows.length) return profileFromRow(rows[0], state.user);
    } catch (e) {
      // Keep the technical cause (401/500/permission denied) so the page can
      // tell the owner what to fix instead of silently showing blank fields.
      state.profileError = (e && e.message) || "profile request failed";
    }
    return emptyProfile();
  }

  async function loadProfileIntoState() {
    state.profile = await loadProfile();
    emit();
  }

  // --- Orders -------------------------------------------------------------------
  function orderToRow(order) {
    return {
      user_id: state.user.id,
      order_ref: order.orderRef || "",
      items: (order.items || []).map(function (i) {
        return {
          name: i.name || "",
          qty: i.qty || 1,
          is_digital: !!i.isDigital,
          download_url: i.downloadUrl || "",
          pre_order: !!i.preOrder,
        };
      }),
      total: Number(order.total || 0),
      currency: order.currency || "GHS",
      total_label: order.totalLabel || "",
      payment_method: order.method || "",
      has_physical: !!order.hasPhysical,
      address: order.address || "",
      notes: order.notes || "",
    };
  }

  function normalizeOrderRow(r) {
    var status = r.status || "paid";
    return {
      orderRef: r.order_ref || "",
      reference: r.paystack_reference || "",
      status: status,
      paid: status === "paid",
      date: (r.created_at || "").slice(0, 10),
      totalLabel: r.total_label || "",
      method: r.payment_method || "",
      address: r.address || "",
      items: (r.items || []).map(function (i) {
        return {
          productId: i.product_id || "",
          name: i.name,
          qty: i.qty,
          isDigital: !!i.is_digital,
          // downloadUrl is only meaningful for a PAID order; the actual file
          // is served by /api/paystack-download which checks the order status.
          downloadUrl: i.download_url || "",
          preOrder: !!i.pre_order,
        };
      }),
    };
  }

  async function loadOrders() {
    if (!state.user) return [];
    try {
      var rows = await rest(
        "orders?user_id=eq." +
          encodeURIComponent(state.user.id) +
          "&select=*&order=created_at.desc&limit=100",
      );
      state.orders = (rows || []).map(normalizeOrderRow);
      emit();
      return state.orders;
    } catch (_) {
      state.orders = [];
      return [];
    }
  }

  async function saveProfile(patch) {
    if (!state.user) return { ok: false, error: "Not signed in." };
    var merged = Object.assign({}, state.profile, patch || {});
    try {
      await rest("profiles?on_conflict=id", {
        method: "POST",
        headers: {
          Prefer: "resolution=merge-duplicates,return=representation",
        },
        body: profileToRow(state.user.id, merged),
      });
      state.profile = profileFromRow(merged, state.user);
      state.profileError = null;
      emit();
      return { ok: true, profile: state.profile };
    } catch (e) {
      return { ok: false, error: e.message || "Could not save the profile." };
    }
  }

  // Orders are now written by the SERVER (Netlify Function with the service
  // role) during the Paystack flow; the browser can no longer insert orders.
  // Kept as a no-op so older callers don't break.
  async function saveOrder() {
    return { ok: false, skipped: true, serverSide: true };
  }

  // The current Supabase access token (used to attach a Paystack order to the
  // signed-in user). Null when signed out.
  function getAccessToken() {
    return state.session && state.session.access_token ? state.session.access_token : null;
  }

  // --- Assurance level (aal1 = password/passkey only, aal2 = second factor done) --
  function readAal() {
    var token = state.session && state.session.access_token;
    var currentLevel = null;
    if (token && token.split(".").length === 3) {
      try {
        var payload = JSON.parse(
          atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
        );
        currentLevel = payload.aal || null;
      } catch (_) {}
    }
    var verified = verifiedFactors();
    return {
      currentLevel: currentLevel,
      nextLevel: verified.length ? "aal2" : currentLevel,
    };
  }

  function verifiedFactors() {
    var factors = (state.user && state.user.factors) || [];
    return factors.filter(function (f) {
      return f && f.status === "verified";
    });
  }

  function refreshUser() {
    if (!state.session) return Promise.resolve(null);
    return authFetch("/user")
      .then(function (user) {
        if (state.session && user) {
          state.session.user = user;
          state.user = user;
          state.verified = true;
          try {
            localStorage.setItem(
              "fd_store_session_v1",
              JSON.stringify(state.session),
            );
          } catch (_) {}
        }
        return user;
      })
      .catch(function () {
        // The stored session was rejected (expired / signed out elsewhere):
        // drop it so the visitor sees the sign-in form, not a ghost account.
        state.verified = false;
        return null;
      });
  }

  function needsMfa() {
    var aal = readAal();
    return !!(aal.currentLevel === "aal1" && aal.nextLevel === "aal2");
  }

  // --- Auth actions ---------------------------------------------------------------

  // Create an account with email + password. Supabase may require email
  // confirmation: then `needsConfirm` is true (no session yet) and the user
  // types the 6-digit code shown in the email via verifyOtp().
  async function signUp(payload) {
    var p = (payload && payload.profile) || payload || {};
    var email = String(p.email || "")
      .trim()
      .toLowerCase();
    var password = String((payload && payload.password) || "");
    if (!String(p.fullName || "").trim())
      return { ok: false, error: "Please enter your full name." };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
      return { ok: false, error: "Please enter a valid email address." };
    if (password.length < 8)
      return { ok: false, error: "Password must be at least 8 characters." };
    if (!/^\+?[0-9][0-9\s()-]{6,}$/.test(String(p.phone || "").trim())) {
      return { ok: false, error: "Please enter a valid telephone number." };
    }
    try {
      var data = await authFetch("/signup", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: {
          email: email,
          password: password,
          data: {
            full_name: String(p.fullName || "").trim(),
            phone: String(p.phone || "").trim(),
          },
        },
      });
      if (data && data.access_token) {
        writeSession(sessionFrom(data));
        await saveProfile(p);
        await refreshUser();
        await loadOrders();
        return { ok: true, needsConfirm: false, user: state.user };
      }
      return { ok: true, needsConfirm: true, email: email };
    } catch (e) {
      return { ok: false, error: e.message || "Could not create the account." };
    }
  }

  // Sign in with email + password. If the account has a second factor, the
  // result is `needsMfa: true`; the account page then verifies the factor.
  async function signIn(payload) {
    var email = String((payload && payload.email) || "")
      .trim()
      .toLowerCase();
    var password = String((payload && payload.password) || "");
    if (!email || !password)
      return { ok: false, error: "Enter your email and password." };
    try {
      var data = await authFetch("/token?grant_type=password", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: { email: email, password: password },
      });
      writeSession(sessionFrom(data));
      await refreshUser();
      var row = await loadProfile();
      var legacy = legacyProfile();
      var hasRow = row.fullName || row.phone || row.address;
      if (
        !hasRow &&
        legacy &&
        String(legacy.email || "").toLowerCase() === email
      ) {
        await saveProfile(legacy);
      }
      forgetLegacyProfile();
      if (needsMfa()) return { ok: true, needsMfa: true, user: state.user };
      await loadProfileIntoState();
      await loadOrders();
      await loadPasskeys();
      return { ok: true, needsMfa: false, user: state.user };
    } catch (e) {
      var wrong = e.status === 400 || e.status === 401;
      return {
        ok: false,
        error: wrong
          ? "Incorrect email or password."
          : e.message || "Sign-in failed.",
      };
    }
  }

  async function signOut() {
    try {
      if (state.session)
        await authFetch("/logout", { method: "POST", body: {} });
    } catch (_) {}
    writeSession(null);
    state.profile = emptyProfile();
    state.orders = null;
    state.passkeys = [];
    state.verified = false;
    emit();
  }

  async function verifyOtp(payload) {
    var email = String((payload && payload.email) || "")
      .trim()
      .toLowerCase();
    var token = String((payload && payload.token) || "").trim();
    if (!email || token.length < 6)
      return { ok: false, error: "Enter the code from your email." };
    try {
      var data = await authFetch("/verify", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: { type: "signup", email: email, token: token },
      });
      if (data && data.access_token) {
        writeSession(sessionFrom(data));
        await refreshUser();
        var row = await loadProfile();
        if (!row.fullName && data.user && data.user.user_metadata) {
          await saveProfile({
            fullName: data.user.user_metadata.full_name || "",
            phone: data.user.user_metadata.phone || "",
          });
        }
        await loadProfileIntoState();
        await loadOrders();
        await loadPasskeys();
        return { ok: true, user: state.user };
      }
      return { ok: false, error: "That code is not valid or has expired." };
    } catch (e) {
      return { ok: false, error: e.message || "Verification failed." };
    }
  }

  async function resendOtp(email) {
    try {
      await authFetch("/resend", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: {
          type: "signup",
          email: String(email || "")
            .trim()
            .toLowerCase(),
        },
      });
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || "Could not resend the code." };
    }
  }

  async function resetPassword(email) {
    var target = String(email || "")
      .trim()
      .toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target))
      return { ok: false, error: "Enter a valid email address." };
    var redirect = window.location.origin + "/pages/account.html";
    try {
      await authFetch("/recover", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: { email: target, redirect_to: redirect },
      });
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        error: e.message || "Could not send the reset email.",
      };
    }
  }

  function recoveryTokensFromUrl() {
    var hash = String(window.location.hash || "").replace(/^#/, "");
    if (!hash) return null;
    var params = {};
    hash.split("&").forEach(function (kv) {
      var i = kv.indexOf("=");
      if (i > -1)
        params[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(
          kv.slice(i + 1),
        );
    });
    if (params.type === "recovery" && params.access_token) return params;
    return null;
  }

  // Finish a password reset after the user opens the email link.
  async function completeRecovery() {
    var t = recoveryTokensFromUrl();
    if (!t) return false;
    writeSession({
      access_token: t.access_token,
      refresh_token: t.refresh_token || "",
      expires_at: Math.floor(Date.now() / 1000) + Number(t.expires_in || 3600),
      user: null,
    });
    try {
      await refreshUser();
      if (!state.verified) return false;
      try {
        history.replaceState(null, "", window.location.pathname);
      } catch (_) {}
      await loadProfileIntoState();
      return true;
    } catch (_) {
      return false;
    }
  }

  async function changePassword(newPassword) {
    var pw = String(newPassword || "");
    if (pw.length < 8)
      return { ok: false, error: "Password must be at least 8 characters." };
    try {
      await authFetch("/user", { method: "PUT", body: { password: pw } });
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        error: e.message || "Could not change the password.",
      };
    }
  }

  // --- WebAuthn helpers -----------------------------------------------------------
  function b64urlToBuf(s) {
    s = String(s || "")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out.buffer;
  }

  // Native JSON parsers when the browser has them (WebAuthn Level 3), with a
  // manual fallback for older browsers.
  function toCreationOptions(json) {
    if (
      typeof PublicKeyCredential !== "undefined" &&
      typeof PublicKeyCredential.parseCreationOptionsFromJSON === "function"
    ) {
      return PublicKeyCredential.parseCreationOptionsFromJSON(json);
    }
    var out = Object.assign({}, json, {
      challenge: b64urlToBuf(json.challenge),
    });
    if (json.user && typeof json.user.id === "string") {
      out.user = Object.assign({}, json.user, {
        id: b64urlToBuf(json.user.id),
      });
    }
    if (Array.isArray(json.excludeCredentials)) {
      out.excludeCredentials = json.excludeCredentials.map(function (c) {
        return Object.assign({}, c, { id: b64urlToBuf(c.id) });
      });
    }
    return out;
  }

  function toRequestOptions(json) {
    if (
      typeof PublicKeyCredential !== "undefined" &&
      typeof PublicKeyCredential.parseRequestOptionsFromJSON === "function"
    ) {
      return PublicKeyCredential.parseRequestOptionsFromJSON(json);
    }
    var out = Object.assign({}, json, {
      challenge: b64urlToBuf(json.challenge),
    });
    if (Array.isArray(json.allowCredentials)) {
      out.allowCredentials = json.allowCredentials.map(function (c) {
        return Object.assign({}, c, { id: b64urlToBuf(c.id) });
      });
    }
    return out;
  }

  function serializedCredential(cred) {
    if (cred && typeof cred.toJSON === "function") return cred.toJSON();
    var r = cred.response;
    function toB64(value) {
      if (!value) return undefined;
      var bytes = new Uint8Array(value);
      var bin = "";
      for (var i = 0; i < bytes.length; i++)
        bin += String.fromCharCode(bytes[i]);
      return btoa(bin)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
    }
    if (r.attestationObject) {
      return {
        id: cred.id,
        rawId: cred.id,
        type: "public-key",
        authenticatorAttachment: cred.authenticatorAttachment || undefined,
        clientExtensionResults: cred.getClientExtensionResults
          ? cred.getClientExtensionResults()
          : {},
        response: {
          attestationObject: toB64(r.attestationObject),
          clientDataJSON: toB64(r.clientDataJSON),
        },
      };
    }
    return {
      id: cred.id,
      rawId: cred.id,
      type: "public-key",
      authenticatorAttachment: cred.authenticatorAttachment || undefined,
      clientExtensionResults: cred.getClientExtensionResults
        ? cred.getClientExtensionResults()
        : {},
      response: {
        authenticatorData: toB64(r.authenticatorData),
        clientDataJSON: toB64(r.clientDataJSON),
        signature: toB64(r.signature),
        userHandle: r.userHandle ? toB64(r.userHandle) : undefined,
      },
    };
  }

  // --- Passkeys (dedicated Supabase Passkeys API) ----------------------------------
  // Note: Supabase's MFA WebAuthn FACTOR path (/factors with factor_type
  // "webauthn") is a different, separately-gated feature ("MFA enroll is
  // disabled for WebAuthn"). The store uses the Passkeys feature instead:
  //   list      GET   /passkeys
  //   register  POST  /passkeys/registration/options  -> {challenge_id, options}
  //             POST  /passkeys/registration/verify   {challenge_id, credential}
  //   remove    DELETE /passkeys/{id}
  //   sign in   POST  /passkeys/authentication/options -> {challenge_id, options}
  //             POST  /passkeys/authentication/verify {challenge_id, credential}

  function listPasskeys() {
    // Cached list, refreshed by loadPasskeys().
    return state.passkeys || [];
  }

  async function loadPasskeys() {
    if (!state.session) {
      state.passkeys = [];
      return [];
    }
    try {
      var data = await authFetch("/passkeys");
      var list = Array.isArray(data) ? data : [];
      state.passkeys = list.map(function (p) {
        return {
          id: p.id,
          friendlyName: p.friendly_name || "Passkey",
          createdAt: p.created_at || "",
          lastUsedAt: p.last_used_at || null,
        };
      });
      emit();
      return state.passkeys;
    } catch (_) {
      state.passkeys = [];
      return [];
    }
  }

  // Register this device / browser as a passkey for the signed-in account.
  async function registerPasskey(friendlyName) {
    if (!state.session) return { ok: false, error: "Sign in first." };
    if (!window.PublicKeyCredential)
      return { ok: false, error: "This browser does not support passkeys." };
    var name = String(friendlyName || "").trim() || "Passkey";
    try {
      var challenge = await authFetch("/passkeys/registration/options", {
        method: "POST",
        body: {},
      });
      var publicKey = toCreationOptions(challenge.options);
      if (publicKey.user) {
        if (!publicKey.user.name)
          publicKey.user.name =
            (state.user && state.user.email) || (state.user && state.user.id) || "user";
        if (!publicKey.user.displayName)
          publicKey.user.displayName = publicKey.user.name;
      }
      var cred = await navigator.credentials.create({ publicKey: publicKey });
      await authFetch("/passkeys/registration/verify", {
        method: "POST",
        body: {
          challenge_id: challenge.challenge_id,
          credential: serializedCredential(cred),
        },
      });
      await loadPasskeys();
      return { ok: true };
    } catch (e) {
      var msg =
        e && e.name === "NotAllowedError"
          ? "Passkey registration was cancelled."
          : (e && (e.message || e.code)) || "Could not register the passkey.";
      return { ok: false, error: msg };
    }
  }

  async function removePasskey(passkeyId) {
    try {
      await authFetch("/passkeys/" + encodeURIComponent(passkeyId), {
        method: "DELETE",
      });
      await loadPasskeys();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || "Could not remove the passkey." };
    }
  }

  // Sign in with a passkey — discoverable login, no email or password needed.
  // The passkey itself identifies the account (userHandle in the assertion).
  async function signInWithPasskey() {
    if (!window.PublicKeyCredential)
      return { ok: false, error: "This browser does not support passkeys." };
    try {
      var challenge = await authFetch("/passkeys/authentication/options", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: {},
      });
      var cred = await navigator.credentials.get({
        publicKey: toRequestOptions(challenge.options),
      });
      var data = await authFetch("/passkeys/authentication/verify", {
        method: "POST",
        headers: { Authorization: "Bearer " + cfg().key },
        body: {
          challenge_id: challenge.challenge_id,
          credential: serializedCredential(cred),
        },
      });
      var session = sessionFrom(data);
      if (!session) return { ok: false, error: "Passkey sign-in failed." };
      writeSession(session);
      await refreshUser();
      if (state.verified) {
        await loadProfileIntoState();
        await loadOrders();
        await loadPasskeys();
      }
      if (needsMfa()) return { ok: true, needsMfa: true };
      return { ok: true, needsMfa: false };
    } catch (e) {
      var msg =
        e && e.name === "NotAllowedError"
          ? "Passkey sign-in was cancelled."
          : (e && (e.message || e.code)) || "Passkey sign-in failed.";
      return { ok: false, error: msg };
    }
  }

  // --- Two-factor (TOTP) ------------------------------------------------------------

  function totpFactors() {
    return verifiedFactors().filter(function (f) {
      return f.factor_type === "totp";
    });
  }

  // Start enrolling an authenticator app. Returns the QR (SVG data URI) and the
  // secret to display; verifyTotpEnroll() completes the enrolment.
  async function enrollTotp() {
    if (!state.session) return { ok: false, error: "Sign in first." };
    try {
      var data = await authFetch("/factors", {
        method: "POST",
        body: { factor_type: "totp", friendly_name: "Authenticator app" },
      });
      var qr = data.totp && data.totp.qr_code;
      if (qr && qr.indexOf("data:") !== 0)
        qr = "data:image/svg+xml;utf-8," + qr;
      return {
        ok: true,
        id: data.id,
        qrCode: qr,
        secret: (data.totp && data.totp.secret) || "",
      };
    } catch (e) {
      return {
        ok: false,
        error:
          e.message ||
          "Could not start two-factor setup. Is MFA enabled in Supabase?",
      };
    }
  }

  async function verifyTotpEnroll(factorId, code) {
    var c = String(code || "").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(c))
      return {
        ok: false,
        error: "Enter the 6-digit code from your authenticator app.",
      };
    try {
      var challenge = await authFetch(
        "/factors/" + encodeURIComponent(factorId) + "/challenge",
        { method: "POST", body: {} },
      );
      var data = await authFetch(
        "/factors/" + encodeURIComponent(factorId) + "/verify",
        {
          method: "POST",
          body: { challenge_id: challenge.id, code: c },
        },
      );
      if (data && data.access_token) writeSession(sessionFrom(data));
      await refreshUser();
      emit();
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        error:
          e.code === "mfa_code_invalid"
            ? "That code is not valid. Check your authenticator app and try again."
            : e.message || "Verification failed.",
      };
    }
  }

  // After a password sign-in that needs 2FA: challenge the TOTP factor, verify
  // the code, and swap the session for an aal2 one.
  async function verifyTotpSignIn(factorId, code) {
    var c = String(code || "").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(c))
      return { ok: false, error: "Enter the 6-digit code." };
    try {
      var challenge = await authFetch(
        "/factors/" + encodeURIComponent(factorId) + "/challenge",
        { method: "POST", body: {} },
      );
      var data = await authFetch(
        "/factors/" + encodeURIComponent(factorId) + "/verify",
        {
          method: "POST",
          body: { challenge_id: challenge.id, code: c },
        },
      );
      if (data && data.access_token) writeSession(sessionFrom(data));
      await refreshUser();
      await loadProfileIntoState();
      await loadOrders();
      await loadPasskeys();
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        error:
          e.code === "mfa_code_invalid"
            ? "That code is not valid."
            : e.message || "Verification failed.",
      };
    }
  }

  async function unenrollFactor(factorId) {
    try {
      await authFetch("/factors/" + encodeURIComponent(factorId), {
        method: "DELETE",
      });
      await refreshUser();
      emit();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message || "Could not remove the factor." };
    }
  }

  // --- Public helpers --------------------------------------------------------------
  function hasSession() {
    return !!(state.session && state.session.access_token);
  }

  // Signed in AND past any second factor.
  function hasAccount() {
    return hasSession() && state.verified && !needsMfa();
  }

  function getProfile() {
    return Object.assign(emptyProfile(), state.profile);
  }

  function getOrders() {
    return state.orders || [];
  }

  function initials() {
    var p = state.profile || {};
    var source = p.fullName || (state.user && state.user.email) || "";
    var parts = String(source).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (
      parts[0].charAt(0) + parts[parts.length - 1].charAt(0)
    ).toUpperCase();
  }

  function displayName() {
    var p = state.profile || {};
    var first = String(p.fullName || "")
      .trim()
      .split(/\s+/)[0];
    return first || (state.user && state.user.email) || "";
  }

  function getAuthState() {
    return {
      passkeys: listPasskeys(),
      totp: totpFactors().map(function (f) {
        return {
          id: f.id,
          friendlyName: f.friendly_name || "Authenticator app",
        };
      }),
      email: (state.user && state.user.email) || "",
    };
  }

  // --- Header control --------------------------------------------------------------
  function headerPrefix() {
    return /\/pages\//.test(window.location.pathname) ? "" : "pages/";
  }

  function mountHeaderAccount() {
    var nav = document.querySelector(".nav-links");
    if (
      !nav ||
      !window.StoreCart ||
      document.getElementById("headerAccountBtn")
    )
      return;
    var btn = document.createElement("a");
    btn.id = "headerAccountBtn";
    btn.className = "account-btn";
    btn.href = headerPrefix() + "account.html";
    btn.setAttribute("aria-label", "Account");
    nav.appendChild(btn);
    paintHeaderButton(btn);
    subscribe(function () {
      paintHeaderButton(btn);
    });
  }

  function paintHeaderButton(btn) {
    if (hasAccount()) {
      btn.classList.add("signed-in");
      btn.innerHTML =
        '<span class="account-avatar" aria-hidden="true">' +
        escapeHtml(initials()) +
        "</span>" +
        '<span class="account-btn-label">' +
        escapeHtml(displayName()) +
        "</span>";
      btn.title = "Account — " + (state.user && state.user.email);
    } else {
      btn.classList.remove("signed-in");
      btn.innerHTML =
        '<svg class="account-btn-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>' +
        '<circle cx="12" cy="7" r="4"></circle>' +
        "</svg>" +
        '<span class="account-btn-label">Sign in</span>';
      btn.title = "Sign in to your account";
    }
  }

  function escapeHtml(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function subscribe(fn) {
    listeners.push(fn);
    try {
      fn(getProfile());
    } catch (_) {}
    return function () {
      listeners = listeners.filter(function (l) {
        return l !== fn;
      });
    };
  }

  function emit() {
    var p = getProfile();
    listeners.forEach(function (fn) {
      try {
        fn(p);
      } catch (_) {}
    });
  }

  // --- Boot ---------------------------------------------------------------------------
  async function boot() {
    var s = readSession();
    if (!s) {
      emit();
      return;
    }
    writeSession(s);
    var now = Math.floor(Date.now() / 1000);
    if (!s.expires_at || s.expires_at - 60 < now) {
      var ok = await refreshSession();
      if (!ok) {
        emit();
        return;
      }
    }
    await refreshUser();
    if (!state.user || !state.verified) {
      // Stored session was rejected: forget it so the sign-in form shows.
      writeSession(null);
      emit();
      return;
    }
    if (needsMfa()) {
      emit();
      return;
    }
    // Profile, orders and passkeys are independent — fetch them together
    // instead of one after another (one round-trip instead of three).
    await Promise.all([loadProfileIntoState(), loadOrders(), loadPasskeys()]);
    emit();
  }

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", mountHeaderAccount);
  else mountHeaderAccount();

  window.StoreAccount = {
    ready: boot(),
    getProfile: getProfile,
    saveProfile: saveProfile,
    hasAccount: hasAccount,
    needsMfa: needsMfa,
    initials: initials,
    getOrders: getOrders,
    loadOrders: loadOrders,
    saveOrder: saveOrder,
    getAccessToken: getAccessToken,
    getAuthState: getAuthState,
    loadPasskeys: loadPasskeys,
    getProfileError: function () {
      return state.profileError;
    },
    // auth
    signUp: signUp,
    signIn: signIn,
    signOut: signOut,
    verifyOtp: verifyOtp,
    resendOtp: resendOtp,
    resetPassword: resetPassword,
    completeRecovery: completeRecovery,
    changePassword: changePassword,
    // passkeys
    registerPasskey: registerPasskey,
    removePasskey: removePasskey,
    signInWithPasskey: signInWithPasskey,
    // two-factor
    enrollTotp: enrollTotp,
    verifyTotpEnroll: verifyTotpEnroll,
    verifyTotpSignIn: verifyTotpSignIn,
    unenrollFactor: unenrollFactor,
    subscribe: subscribe,
  };
})();
