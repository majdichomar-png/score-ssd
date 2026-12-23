/* SCORE: penyambung Firebase.
   Menyediakan window.claude.use("db" | "user" | "downloads") seperti dalam Claude,
   menggunakan Firebase Authentication (Google) dan Cloud Firestore. */
(function () {
  "use strict";
  var V = "10.12.2", CDN = "https://www.gstatic.com/firebasejs/" + V + "/";
  var CFG = window.SCORE_FIREBASE || {}, OWNER = String(window.SCORE_OWNER || "").trim().toLowerCase();
  var fs = null, auth = null, me = null, role = { admin: false, owner: false }, ACC = { admins: [], pengguna: [], domain: "" };

  function load(src) {
    return new Promise(function (ok, no) {
      var s = document.createElement("script"); s.src = src; s.onload = ok;
      s.onerror = function () { no(new Error("Gagal memuatkan " + src)); }; document.head.appendChild(s);
    });
  }
  var sdk = null;
  function sdkReady() {
    if (!sdk) sdk = load(CDN + "firebase-app-compat.js")
      .then(function () { return Promise.all([load(CDN + "firebase-auth-compat.js"), load(CDN + "firebase-firestore-compat.js")]); })
      .then(function () {
        var app = firebase.apps.length ? firebase.app() : firebase.initializeApp(CFG);
        auth = app.auth(); fs = app.firestore();
        try { fs.settings({ ignoreUndefinedProperties: true, merge: true }); } catch (e) {}
      });
    return sdk;
  }

  /* ---------- simpan nilai bersarang sebagai JSON (Firestore tidak terima array dalam array) ---------- */
  function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
  function enc(d) {
    var o = {};
    Object.keys(d || {}).forEach(function (k) {
      var v = d[k]; if (v === undefined) return;
      o[k] = (v !== null && typeof v === "object") ? { __j: JSON.stringify(v) } : v;
    });
    return o;
  }
  function dec(d) {
    if (!d) return d; var o = {};
    Object.keys(d).forEach(function (k) {
      var v = d[k];
      o[k] = (isObj(v) && typeof v.__j === "string" && Object.keys(v).length === 1) ? JSON.parse(v.__j) : v;
    });
    return o;
  }
  function deep(a, b) {
    if (!isObj(a) || !isObj(b)) return b;
    var o = Object.assign({}, a);
    Object.keys(b).forEach(function (k) { o[k] = (isObj(a[k]) && isObj(b[k])) ? deep(a[k], b[k]) : b[k]; });
    return o;
  }
  var CODES = { "permission-denied": "permission_denied", "resource-exhausted": "quota_exceeded", "invalid-argument": "invalid_argument", "unauthenticated": "permission_denied" };
  function err(e) {
    var x = new Error((e && e.message) || String(e)); x.code = CODES[e && e.code] || (e && e.code) || "unknown";
    if (x.code === "invalid_argument" && /exceeds the maximum|too large|1048576/i.test(x.message)) x.code = "quota_exceeded";
    return x;
  }
  function wrapDoc(s) {
    return { id: s.id, exists: s.exists, ref: s.ref, metadata: s.metadata,
      data: function () { return s.exists ? dec(s.data()) : undefined; } };
  }
  function wrapQS(q) {
    var docs = q.docs.map(wrapDoc);
    return { docs: docs, empty: q.empty, size: q.size, metadata: q.metadata,
      forEach: function (f) { docs.forEach(f); },
      docChanges: function () { return q.docChanges().map(function (c) { return { type: c.type, doc: wrapDoc(c.doc), oldIndex: c.oldIndex, newIndex: c.newIndex }; }); } };
  }
  function listen(ref, w, a, b) {
    var next = typeof a === "function" ? a : (a && a.next), bad = typeof a === "function" ? b : (a && a.error);
    return ref.onSnapshot(function (s) { next && next(w(s)); }, function (e) { if (bad) bad(err(e)); else console.warn(e); });
  }
  function wrapQuery(q) {
    var o = {
      where: function (f, op, v) { return wrapQuery(q.where(f, op, v)); },
      orderBy: function (f, d) { return wrapQuery(q.orderBy(f, d)); },
      limit: function (n) { return wrapQuery(q.limit(n)); },
      limitToLast: function (n) { return wrapQuery(q.limitToLast(n)); },
      startAfter: function () { return wrapQuery(q.startAfter.apply(q, arguments)); },
      get: function () { return q.get().then(wrapQS, function (e) { throw err(e); }); },
      onSnapshot: function (a, b) { return listen(q, wrapQS, a, b); }
    };
    if (q.doc) {
      o.doc = function (id) { return wrapRef(id ? q.doc(id) : q.doc()); };
      o.add = function (d) { return q.add(enc(d)).then(function (r) { return wrapRef(r); }, function (e) { throw err(e); }); };
      o.id = q.id; o.path = q.path;
    }
    return o;
  }
  function wrapRef(r) {
    return { id: r.id, path: r.path,
      get: function () { return r.get().then(wrapDoc, function (e) { throw err(e); }); },
      set: function (d, opt) {
        if (opt && opt.merge) return o_update(r, d, true);
        return r.set(enc(d)).catch(function (e) { throw err(e); });
      },
      update: function (d) { return o_update(r, d, false); },
      delete: function () { return r.delete().catch(function (e) { throw err(e); }); },
      onSnapshot: function (a, b) { return listen(r, wrapDoc, a, b); },
      collection: function (c) { return wrapQuery(r.collection(c)); } };
  }
  /* kemas kini separa = gabung mendalam, dalam transaksi */
  function o_update(r, d, allowMissing) {
    return fs.runTransaction(function (t) {
      return t.get(r).then(function (s) {
        if (!s.exists && !allowMissing) { var x = new Error("Dokumen tiada"); x.code = "not-found"; throw x; }
        t.set(r, enc(deep(s.exists ? dec(s.data()) : {}, d)));
      });
    }).catch(function (e) { throw err(e); });
  }
  var DB = {
    collection: function (c) { return wrapQuery(fs.collection(c)); },
    doc: function (p) { return wrapRef(fs.doc(p)); }
  };

  /* ---------- pengguna dan peranan ---------- */
  function email() { return String((me && me.email) || "").toLowerCase(); }
  function lower(a) { return (Array.isArray(a) ? a : []).map(function (x) { return String(x).trim().toLowerCase(); }).filter(Boolean); }
  function computeRole() {
    var e = email(); role.owner = !!OWNER && e === OWNER;
    role.admin = role.owner || lower(ACC.admins).indexOf(e) > -1;
  }
  var USER = {
    id: function () { return Promise.resolve(me ? me.uid : null); },
    canEdit: function () { return Promise.resolve(role.admin); },
    isOwner: function () { return Promise.resolve(role.owner); },
    can: function () { return Promise.resolve(role.admin); },
    me: function () { return Promise.resolve(me ? { id: me.uid, name: me.displayName || me.email, email: me.email } : null); },
    profile: function () { return USER.me(); },
    profiles: function (ids) {
      ids = (ids || []).filter(Boolean);
      return Promise.all(ids.map(function (id) { return fs.doc("pengguna/" + id).get().then(function (s) { return s.exists ? s.data() : null; }, function () { return null; }); }))
        .then(function (l) { var o = {}; ids.forEach(function (id, i) { if (l[i]) o[id] = { id: id, name: l[i].name || l[i].email || "Pengguna", email: l[i].email || "" }; }); return o; });
    },
    search: function (q) {
      q = String(q || "").trim().toLowerCase();
      return fs.collection("pengguna").limit(1000).get().then(function (s) {
        return s.docs.map(function (d) { var v = d.data(); return { id: d.id, name: v.name || v.email, email: v.email || "" }; })
          .filter(function (h) { return !q || (h.name + " " + h.email).toLowerCase().indexOf(q) > -1; }).slice(0, 20);
      }, function () { return []; });
    }
  };
  var DOWNLOADS = {
    save: function (o) {
      var blob = o.data instanceof Blob ? o.data : new Blob([o.data == null ? "" : o.data], { type: o.mimeType || "application/octet-stream" });
      var a = document.createElement("a"), u = URL.createObjectURL(blob);
      a.href = u; a.download = o.filename || "fail"; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000);
      return Promise.resolve();
    }
  };

  /* ---------- skrin log masuk dan panel akses ---------- */
  var CSS = "#sfb{position:fixed;inset:0;z-index:99999;background:#0b1a4a;color:#fff;display:flex;align-items:center;justify-content:center;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:24px;box-sizing:border-box}" +
    "#sfb .bx{max-width:380px;width:100%;text-align:center}#sfb h1{font-size:30px;margin:0 0 4px;letter-spacing:.5px}#sfb p{color:#c9d5ff;margin:8px 0}" +
    "#sfb button,.sfbb{font:600 16px system-ui,sans-serif;border:0;border-radius:12px;padding:13px 18px;cursor:pointer;min-height:44px}" +
    "#sfb .pri{background:#fff;color:#0b1a4a;width:100%;margin-top:18px}#sfb .sec{background:transparent;color:#c9d5ff;text-decoration:underline;margin-top:8px}" +
    "#sfbk{position:fixed;left:8px;bottom:calc(env(safe-area-inset-bottom,0px) + 66px);opacity:.92;box-shadow:0 2px 8px rgba(0,0,0,.25);z-index:99990;background:rgba(11,26,74,.85);color:#fff;font-size:12px;padding:6px 10px;border-radius:999px;min-height:0;border:0;cursor:pointer}" +
    "#sfbp{position:fixed;inset:0;z-index:99995;background:rgba(5,10,30,.6);display:flex;align-items:flex-start;justify-content:center;padding:20px;box-sizing:border-box;overflow:auto;font:15px/1.45 system-ui,sans-serif}" +
    "#sfbp .bx{background:#fff;color:#0d1226;border-radius:16px;max-width:520px;width:100%;padding:20px;box-sizing:border-box}#sfbp h2{margin:0 0 6px;font-size:20px}" +
    "#sfbp label{display:block;font-weight:600;margin-top:12px}#sfbp textarea,#sfbp input{width:100%;box-sizing:border-box;border:1px solid #c7cfe8;border-radius:10px;padding:10px;font:14px ui-monospace,monospace;margin-top:4px}" +
    "#sfbp small{color:#525a78}#sfbp .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}#sfbp .pri{background:#1240e0;color:#fff}#sfbp .sec{background:#e8eeff;color:#0b1a4a}";
  function css() { if (document.getElementById("sfbcss")) return; var s = document.createElement("style"); s.id = "sfbcss"; s.textContent = CSS; document.head.appendChild(s); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function screen(html) {
    css(); var el = document.getElementById("sfb");
    if (!el) { el = document.createElement("div"); el.id = "sfb"; document.body.appendChild(el); }
    el.innerHTML = '<div class="bx"><h1>SCORE SSD</h1><p>Smart Centralized Operational Reporting</p>' + html + "</div>"; return el;
  }
  function closeScreen() { var el = document.getElementById("sfb"); if (el) el.remove(); }
  function bodyReady() { return document.body ? Promise.resolve() : new Promise(function (ok) { document.addEventListener("DOMContentLoaded", ok); }); }

  function signIn() {
    var p = new firebase.auth.GoogleAuthProvider(); p.setCustomParameters({ prompt: "select_account" });
    /* Pop-up di semua peranti: redirect gagal di pelayar yang menyekat simpanan pihak ketiga
       (GitHub Pages dan firebaseapp.com ialah domain berbeza). Redirect hanya jika pop-up disekat. */
    return auth.signInWithPopup(p).then(function () { location.reload(); }, function (e) {
      if (e && e.code === "auth/popup-blocked") return auth.signInWithRedirect(p);
      if (e && (e.code === "auth/popup-closed-by-user" || e.code === "auth/cancelled-popup-request")) { loginScreen("Log masuk dibatalkan. Cuba lagi."); return; }
      throw e;
    });
  }
  function loginScreen(msg) {
    var el = screen('<p>Log masuk dengan akaun Google yang telah didaftarkan oleh admin.</p>' + (msg ? '<p style="color:#ffd000">' + esc(msg) + "</p>" : "") + '<button class="pri" id="sfbgo">Log masuk dengan Google</button>');
    el.querySelector("#sfbgo").onclick = function () { this.disabled = true; this.textContent = "Membuka log masuk…"; signIn().catch(function (e) { loginScreen("Log masuk gagal: " + (e.message || e.code)); }); };
  }
  function deniedScreen() {
    var el = screen('<p>Akaun <b>' + esc(me.email) + '</b> belum dibenarkan menggunakan SCORE.</p><p>Minta admin menambah e-mel ini dalam senarai akses, kemudian cuba lagi.</p>' +
      '<button class="pri" id="sfbre">Cuba lagi</button><button class="sec" id="sfbout">Log masuk dengan akaun lain</button>');
    el.querySelector("#sfbre").onclick = function () { location.reload(); };
    el.querySelector("#sfbout").onclick = function () { auth.signOut().then(function () { location.reload(); }); };
  }
  function chip() {
    css(); if (document.getElementById("sfbk")) return;
    var b = document.createElement("button"); b.id = "sfbk"; b.type = "button"; b.textContent = role.admin ? "Akses · Akaun" : "Akaun";
    b.setAttribute("aria-label", "Akaun dan akses pengguna"); b.onclick = panel; document.body.appendChild(b);
  }
  function panel() {
    css(); var w = document.createElement("div"); w.id = "sfbp";
    var adm = role.admin;
    w.innerHTML = '<div class="bx" role="dialog" aria-label="Akaun"><h2>Akaun</h2><p>' + esc(me.displayName || "") + "<br><small>" + esc(me.email) + " · " + (role.owner ? "Pemilik" : adm ? "Admin" : "Pengguna") + "</small></p>" +
      (adm ? '<h2 style="margin-top:16px">Akses pengguna</h2><small>Satu e-mel Google setiap baris. Pengguna mesti log masuk sekali sebelum boleh dipilih dalam tetapan tab aplikasi.</small>' +
        '<label for="sfba">Admin (boleh ubah Tetapan)</label><textarea id="sfba" rows="3"' + (role.owner ? "" : " readonly") + ">" + esc(lower(ACC.admins).join("\n")) + "</textarea>" +
        (role.owner ? "" : "<small>Hanya pemilik boleh mengubah senarai admin.</small>") +
        '<label for="sfbu">Pengguna biasa</label><textarea id="sfbu" rows="6">' + esc(lower(ACC.pengguna).join("\n")) + "</textarea>" +
        '<label for="sfbd">Benarkan semua e-mel domain ini (pilihan)</label><input id="sfbd" placeholder="contoh: syarikat.com.my" value="' + esc(ACC.domain || "") + '">' +
        '<p id="sfbm" style="min-height:1.2em"></p>' : "") +
      '<div class="row">' + (adm ? '<button class="sfbb pri" id="sfbs">Simpan akses</button>' : "") + '<button class="sfbb sec" id="sfbx">Tutup</button><button class="sfbb sec" id="sfbo">Log keluar</button></div></div>';
    document.body.appendChild(w);
    w.onclick = function (e) { if (e.target === w) w.remove(); };
    w.querySelector("#sfbx").onclick = function () { w.remove(); };
    w.querySelector("#sfbo").onclick = function () { auth.signOut().then(function () { location.reload(); }); };
    var sv = w.querySelector("#sfbs");
    if (sv) sv.onclick = function () {
      var m = w.querySelector("#sfbm"), split = function (id) { return lower(w.querySelector(id).value.split(/[\s,;]+/)); };
      var v = { admins: role.owner ? split("#sfba") : lower(ACC.admins), pengguna: split("#sfbu"), domain: w.querySelector("#sfbd").value.trim().toLowerCase().replace(/^@/, ""), at: Date.now(), oleh: email() };
      m.textContent = "Menyimpan…";
      fs.doc("akses/peranan").set(v).then(function () { ACC = v; m.textContent = "Disimpan."; }, function (e) { m.textContent = "Gagal: " + (e.message || e.code); });
    };
  }

  /* ---------- permulaan ---------- */
  var ready = null;
  function start() {
    if (ready) return ready;
    ready = Promise.all([sdkReady(), bodyReady()]).then(function () {
      if (!CFG.projectId || /^ISI_/.test(CFG.projectId)) { screen("<p>Tetapan Firebase belum diisi. Buka fail <b>firebase-config.js</b> dan isi konfigurasi projek anda.</p>"); throw new Error("Tetapan Firebase belum diisi"); }
      return auth.getRedirectResult().catch(function (e) { loginScreen("Log masuk gagal: " + (e.message || e.code)); });
    }).then(function () {
      return new Promise(function (ok) {
        var first = true;
        auth.onAuthStateChanged(function (u) {
          if (!u) { if (first) loginScreen(); first = false; return; }
          if (me && me.uid === u.uid) return; me = u; first = false; ok();
        });
      });
    }).then(function () {
      return fs.doc("akses/peranan").get().then(function (s) { ACC = s.exists ? Object.assign({ admins: [], pengguna: [], domain: "" }, s.data()) : ACC; return true; },
        function (e) { return !(e && e.code === "permission-denied") || (OWNER && email() === OWNER); });
    }).then(function (ok) {
      computeRole();
      if (!ok) { deniedScreen(); return new Promise(function () {}); }
      closeScreen(); chip();
      fs.doc("pengguna/" + me.uid).set({ name: me.displayName || me.email, email: email(), at: Date.now() }).catch(function () {});
    });
    return ready;
  }
  window.claude = {
    use: function (name) {
      if (name !== "db" && name !== "user" && name !== "downloads") return Promise.reject(new Error("Tidak tersedia: " + name));
      return start().then(function () { return name === "db" ? DB : name === "user" ? USER : DOWNLOADS; });
    }
  };
})();
