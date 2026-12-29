// Pokladna baru Kino Čas — aplikace.
// Režimy: pokladna (po přihlášení PINem), zákaznický displej (?rezim=displej),
// menu board (?rezim=menu), objednávka ze stolu (?stul=TOKEN).
(function () {
  "use strict";
  const B = window.POSBackend, PHOTOS = window.POS_PHOTOS || {}, ICON = window.POS_ICONS, NAV = window.POS_NAV;
  const $app = document.getElementById("app");
  const $modal = document.getElementById("modal-root");
  const $toast = document.getElementById("toast-root");
  const qs = new URLSearchParams(location.search);

  // ── Pomůcky ──────────────────────────────────────────────────────────────
  function fmt(hal) {
    if (hal == null) return "";
    const neg = hal < 0; hal = Math.abs(hal);
    const kc = Math.floor(hal / 100), h = hal % 100;
    const s = h === 0 ? String(kc) : kc + "," + String(h).padStart(2, "0");
    return (neg ? "−" : "") + s + " Kč";
  }
  function fmt2(hal) { // vždy na haléře (účtenky, exporty)
    const neg = hal < 0; hal = Math.abs(hal);
    return (neg ? "−" : "") + Math.floor(hal / 100) + "," + String(hal % 100).padStart(2, "0") + " Kč";
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function h(html) { const d = document.createElement("div"); d.innerHTML = html; return d.firstElementChild; }
  function toast(msg, kind) {
    const t = h('<div class="toast ' + (kind || "") + '">' + esc(msg) + "</div>");
    $toast.appendChild(t);
    setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 300); }, kind === "err" ? 4200 : 2600);
  }
  function errMsg(r, fallback) { return (r && r.message) || fallback || "Něco se nepovedlo. Zkus to znovu."; }
  function todayRange() {
    const a = new Date(); a.setHours(0, 0, 0, 0);
    const b = new Date(a); b.setDate(b.getDate() + 1);
    return { from: a.toISOString(), to: b.toISOString() };
  }
  function timeAgo(ts) {
    const m = Math.max(0, Math.round((Date.now() - new Date(ts).getTime()) / 60000));
    if (m < 1) return "právě teď"; if (m < 60) return "před " + m + " min";
    return "před " + Math.floor(m / 60) + " h " + (m % 60) + " min";
  }
  function applyTheme() {
    const t = localStorage.getItem("pos_theme") || "mid";
    document.documentElement.setAttribute("data-theme", t);
  }
  applyTheme();

  // ── Zvuk upozornění na objednávky ────────────────────────────────────────
  const Sound = (function () {
    let ctx = null, timer = null;
    function ac() { if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } if (ctx && ctx.state === "suspended") ctx.resume(); return ctx; }
    function tone(freq, t0, dur, type) {
      const c = ac(); if (!c) return;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, c.currentTime + t0);
      g.gain.exponentialRampToValueAtTime(0.5, c.currentTime + t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
      o.connect(g); g.connect(c.destination); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + dur + 0.05);
    }
    function play(kind) {
      if (kind === "alarm") { tone(660, 0, 0.22, "square"); tone(660, 0.3, 0.22, "square"); tone(880, 0.6, 0.3, "square"); }
      else if (kind === "chime") { tone(880, 0, 0.25); tone(1174, 0.22, 0.35); }
      else { tone(1046, 0, 0.18); tone(1046, 0.26, 0.18); tone(1318, 0.52, 0.3); }
    }
    return {
      unlock: function () { ac(); },
      play: play,
      startAlarm: function () { if (timer) return; const k = localStorage.getItem("pos_tone") || "bell"; play(k); timer = setInterval(() => play(k), 2600); },
      stopAlarm: function () { if (timer) { clearInterval(timer); timer = null; } }
    };
  })();

  // ── Stav aplikace ────────────────────────────────────────────────────────
  let S = {
    token: null, user: null, boot: null, screen: "sell", ownerTab: "prehled",
    cat: null, cart: [], billOpen: false, tabDetail: null, orders: [],
    statsRange: null, receiptsRange: null
  };
  try {
    const s = JSON.parse(localStorage.getItem("pos_session") || "null");
    if (s && s.token) { S.token = s.token; S.user = s.user; }
    S.cart = JSON.parse(localStorage.getItem("pos_cart") || "[]");
  } catch (e) {}
  function saveSession() { try { localStorage.setItem("pos_session", JSON.stringify({ token: S.token, user: S.user })); } catch (e) {} }
  function saveCart() { try { localStorage.setItem("pos_cart", JSON.stringify(S.cart)); } catch (e) {} }

  async function rpc(name, args) { return B.rpc(name, args); }
  async function refreshBoot() {
    const r = await rpc("pos_bootstrap", { p_token: S.token });
    if (r && !r.error) { S.boot = r; S.user = r.user; }
    return r;
  }
  function prodById(id) { return (S.boot.products || []).find(p => p.id === id); }
  function posById(id) { return (S.boot.positions || []).find(p => p.id === id); }
  function cartTotal() {
    return S.cart.reduce((a, it) => {
      if (it.quick) return a + it.price_hal * it.qty;
      const p = prodById(it.product_id); return a + (p ? p.price_hal * it.qty : 0);
    }, 0);
  }
  function cartLinesForDisplay() {
    return S.cart.map(it => {
      if (it.quick) return { name: it.name, price_hal: it.price_hal, qty: it.qty };
      const p = prodById(it.product_id);
      return { name: p ? p.name : "?", price_hal: p ? p.price_hal : 0, qty: it.qty };
    });
  }
  let displayTimer = null;
  function pushDisplay() {
    clearTimeout(displayTimer);
    displayTimer = setTimeout(() => {
      if (!S.token) return;
      rpc("pos_display_set", { p_token: S.token, p_mode: S.cart.length ? "cart" : "idle", p_cart: cartLinesForDisplay(), p_total_hal: cartTotal() });
    }, 350);
  }

  // ── Modální okna ─────────────────────────────────────────────────────────
  function closeModal() { $modal.innerHTML = ""; }
  function modal(html) {
    closeModal();
    const bg = h('<div class="modal-bg"><div class="modal">' + html + "</div></div>");
    bg.addEventListener("click", e => { if (e.target === bg) closeModal(); });
    $modal.appendChild(bg);
    return bg.querySelector(".modal");
  }
  function ownerPinModal(title) {
    return new Promise(resolve => {
      const m = modal("<h2>" + esc(title) + '</h2><p class="muted">Zadej PIN majitele:</p>' +
        '<div class="pin-dots"></div><div class="pinpad"></div>' +
        '<div class="acts"><button class="btn ghost" data-x="cancel">Zrušit</button></div>');
      const dots = m.querySelector(".pin-dots"), pad = m.querySelector(".pinpad");
      let pin = "";
      function draw() { dots.innerHTML = [0, 1, 2, 3, 4, 5].map(i => '<span class="' + (i < pin.length ? "on" : "") + '"></span>').join(""); }
      ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].forEach(k => {
        const b = document.createElement("button"); b.textContent = k;
        b.onclick = () => {
          Sound.unlock();
          if (k === "⌫") pin = pin.slice(0, -1);
          else if (k && pin.length < 8) pin += k;
          draw();
          if (pin.length >= 4) { /* čeká na potvrzení níže */ }
        };
        pad.appendChild(b);
      });
      const ok = h('<button class="btn red">Potvrdit</button>');
      ok.onclick = () => { if (pin.length >= 4) { closeModal(); resolve(pin); } };
      m.querySelector(".acts").prepend(ok);
      m.querySelector('[data-x="cancel"]').onclick = () => { closeModal(); resolve(null); };
      draw();
    });
  }
  function reasonModal(title) {
    return new Promise(resolve => {
      const m = modal("<h2>" + esc(title) + '</h2><label class="f">Důvod (povinné, zapíše se do historie)</label>' +
        '<input class="in" id="rsn" placeholder="např. chyba obsluhy, rozbité sklo…">' +
        '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Potvrdit</button></div>');
      m.querySelector('[data-x="c"]').onclick = () => { closeModal(); resolve(null); };
      m.querySelector('[data-x="ok"]').onclick = () => {
        const v = m.querySelector("#rsn").value.trim();
        if (!v) { toast("Nejdřív napiš důvod.", "err"); return; }
        closeModal(); resolve(v);
      };
      setTimeout(() => m.querySelector("#rsn").focus(), 50);
    });
  }

  // ── Přihlášení ───────────────────────────────────────────────────────────
  function renderLogin(msg) {
    Sound.stopAlarm();
    $app.innerHTML = "";
    const wrap = h('<div class="login">' +
      '<img class="logo" alt="Kino Čas" src="' + (PHOTOS.__logo || "") + '">' +
      "<h1>Pokladna baru</h1>" +
      '<div class="err">' + esc(msg || "") + "</div>" +
      '<div class="pin-dots"></div><div class="pinpad"></div>' +
      '<p class="muted small">Přihlas se svým PINem. Obsluha vidí jen prodej a svou směnu, majitel všechno.</p>' +
      '<div class="mode-links"><button data-m="displej">Zákaznický displej</button><button data-m="menu">Menu board</button></div>' +
      "</div>");
    $app.appendChild(wrap);
    const dots = wrap.querySelector(".pin-dots"), pad = wrap.querySelector(".pinpad");
    let pin = "", busy = false;
    function draw() { dots.innerHTML = [0, 1, 2, 3, 4, 5].map(i => '<span class="' + (i < pin.length ? "on" : "") + '"></span>').join(""); }
    async function tryLogin() {
      if (busy || pin.length < 4) return;
      busy = true;
      const r = await rpc("pos_login", { p_pin: pin });
      busy = false;
      if (r && !r.error && r.token) {
        S.token = r.token; S.user = r.user; saveSession();
        await refreshBoot();
        if (S.user && S.user.role === "owner" && pin === "1234") {
          toast("Jsi přihlášený s dočasným PINem 1234 — změň si ho v Majitel → Účty.", "err");
        }
        renderApp();
        B.syncOutbox();
      } else {
        pin = ""; draw();
        wrap.querySelector(".err").textContent = errMsg(r, "Špatný PIN.");
      }
    }
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].forEach(k => {
      const b = document.createElement("button"); b.textContent = k;
      b.onclick = () => {
        Sound.unlock();
        if (k === "⌫") pin = pin.slice(0, -1);
        else if (k && pin.length < 8) { pin += k; if (pin.length >= 4) setTimeout(tryLogin, 120); }
        draw();
      };
      pad.appendChild(b);
    });
    wrap.querySelector('[data-m="displej"]').onclick = () => { location.search = "?rezim=displej"; };
    wrap.querySelector('[data-m="menu"]').onclick = () => { location.search = "?rezim=menu"; };
    draw();
    if (B.outboxCount() > 0) toast("Ve frontě čeká " + B.outboxCount() + " offline prodejů na odeslání.");
  }

  // ── Hlavní aplikace po přihlášení ────────────────────────────────────────
  let ordersTimer = null;
  function renderApp() {
    if (!S.boot) { renderLogin(); return; }
    const b = S.boot;
    const newOrders = S.orders.filter(o => o.status === "new").length;
    $app.innerHTML = "";
    const top = h('<div class="topbar">' +
      '<img class="logo" alt="" src="' + (PHOTOS.__logo || "") + '">' +
      '<span class="venue">' + esc(b.settings.venue_name) + " · bar</span>" +
      '<span class="spacer"></span>' +
      '<span class="chip" id="net-chip"><span class="dot"></span><span id="net-txt">Online</span></span>' +
      (b.my_shift ? '<span class="chip shiftc">Směna běží</span>' : '<span class="chip shiftc" style="border-color:var(--danger)">Bez směny</span>') +
      '<span class="chip userc">' + esc(S.user.name) + (S.user.role === "owner" ? " · majitel" : "") + "</span>" +
      '<span class="chip"><button id="logout">Odhlásit</button></span>' +
      "</div>");
    $app.appendChild(top);
    const main = h('<div class="main"></div>');
    $app.appendChild(main);
    const nav = h('<nav class="bottomnav">' +
      '<button data-s="sell" class="' + (S.screen === "sell" ? "active" : "") + '"><span class="nic">' + NAV("sell", 23) + "</span>Prodej</button>" +
      '<button data-s="tables" class="' + (S.screen === "tables" ? "active" : "") + '"><span class="nic">' + NAV("tables", 23) + "</span>Stoly</button>" +
      '<button data-s="orders" class="' + (S.screen === "orders" ? "active" : "") + '"><span class="nic">' + NAV("bell", 23) + "</span>Objednávky" + (newOrders ? '<span class="badge">' + newOrders + "</span>" : "") + "</button>" +
      '<button data-s="shift" class="' + (S.screen === "shift" ? "active" : "") + '"><span class="nic">' + NAV("clock", 23) + "</span>Směna</button>" +
      (S.user.role === "owner" ? '<button data-s="owner" class="' + (S.screen === "owner" ? "active" : "") + '"><span class="nic">' + NAV("crown", 23) + "</span>Majitel</button>" : "") +
      "</nav>");
    $app.appendChild(nav);
    nav.querySelectorAll("button").forEach(btn => btn.onclick = () => { S.screen = btn.dataset.s; S.tabDetail = null; renderApp(); });
    top.querySelector("#logout").onclick = async () => { await rpc("pos_logout", { p_token: S.token }); S.token = null; S.user = null; S.boot = null; saveSession(); renderLogin(); };
    function net() {
      const c = top.querySelector("#net-chip"), t = top.querySelector("#net-txt");
      const off = !B.isOnline() || B.outboxCount() > 0;
      c.classList.toggle("off", !B.isOnline());
      t.textContent = !B.isOnline() ? "Offline" + (B.outboxCount() ? " · fronta " + B.outboxCount() : "") : (B.outboxCount() ? "Synchronizuji…" : "Online");
    }
    net(); clearInterval(renderApp._netT); renderApp._netT = setInterval(net, 3000);

    if (S.screen === "sell") renderSell(main);
    else if (S.screen === "tables") renderTables(main);
    else if (S.screen === "orders") renderOrders(main);
    else if (S.screen === "shift") renderShift(main);
    else if (S.screen === "owner") renderOwner(main);

    pollOrders(false);
    clearInterval(ordersTimer);
    ordersTimer = setInterval(() => pollOrders(true), 6000);
  }
  async function pollOrders(rerender) {
    if (!S.token) return;
    const r = await rpc("pos_orders_list", { p_token: S.token });
    if (r && !r.error && Array.isArray(r)) {
      const had = S.orders.filter(o => o.status === "new").length;
      S.orders = r;
      const now = r.filter(o => o.status === "new").length;
      if (now > 0) Sound.startAlarm(); else Sound.stopAlarm();
      if (rerender && (now !== had || S.screen === "orders")) renderApp();
      else if (now !== had) renderApp();
    }
  }

  // ── Prodejní obrazovka ───────────────────────────────────────────────────
  // Vzhled dlaždic: druhová ikona se upřesní podle názvu zboží, aby se stejný
  // hrnek neopakoval (espresso ≠ lungo ≠ cappuccino ≠ latte…). Jen prezentace.
  const ICON_BY_NAME = [
    [/doppio/i, "doppio"], [/lungo/i, "lungo"], [/cappuccino/i, "cappuccino"],
    [/flat white/i, "flatwhite"], [/americano/i, "mug"], [/latte/i, "latteglass"], [/espresso/i, "espresso"]
  ];
  function iconFor(p) {
    const ic = p.icon || "cup", n = p.name || "";
    if (ic === "coffee") { for (const [re, nm] of ICON_BY_NAME) if (re.test(n)) return nm; return "coffee"; }
    if (ic === "wine") { if (/láhev/i.test(n)) return "winebottle"; if (/prosecco 0,2|bardotky/i.test(n)) return "flute"; return "wine"; }
    if (ic === "cocktail") { if (/spritz/i.test(n)) return "spritz"; if (/mojito/i.test(n)) return "highball"; return "cocktail"; }
    if (ic === "combo") { if (/avengers/i.test(n)) return "tray"; return "combo"; }
    if (ic === "cake") { if (/koláč/i.test(n)) return "pie"; if (/zákusek/i.test(n)) return "cupcake"; return "cake"; }
    return ic;
  }
  function tilePic(p) {
    if (p.photo_key && PHOTOS[p.photo_key]) return '<img alt="" loading="lazy" src="' + PHOTOS[p.photo_key] + '">';
    return '<span class="ic">' + ICON(iconFor(p), 48) + "</span>";
  }
  function tileCls(p) { return "tile" + (p.photo_key && PHOTOS[p.photo_key] ? " has-photo" : ""); }
  function catColor(cats, id) { const c = (cats || []).find(x => x.id === id); return (c && c.color) || "#6B5A73"; }
  function renderSell(main) {
    const b = S.boot;
    if (!S.cat) S.cat = (b.categories.find(c => c.active) || {}).id;
    const wrap = h('<div style="display:flex;flex-direction:column;flex:1;min-height:0"></div>');
    wrap.appendChild(h('<div class="guide">1. Klepni na zboží &nbsp;→&nbsp; 2. Zkontroluj účet &nbsp;→&nbsp; 3. Hotově nebo Kartou</div>'));
    const sell = h('<div class="sell"></div>');
    const cats = h('<div class="cats"></div>');
    b.categories.filter(c => c.active).forEach(c => {
      const btn = h('<button class="' + (S.cat === c.id ? "active" : "") + '" style="--cat:' + (c.color || "#6B5A73") + '"><span class="cic">' + ICON(c.icon || "cup", 20) + "</span><span>" + esc(c.name) + "</span></button>");
      btn.onclick = () => { S.cat = c.id; renderApp(); };
      cats.appendChild(btn);
    });
    sell.appendChild(cats);
    const tw = h('<div class="tiles-wrap"><div class="tiles"></div></div>');
    const tiles = tw.querySelector(".tiles");
    b.products.filter(p => p.active && p.category_id === S.cat).forEach(p => {
      const inCart = S.cart.filter(i => i.product_id === p.id).reduce((a, i) => a + i.qty, 0);
      const t = h('<button class="' + tileCls(p) + '" style="--cat:' + catColor(b.categories, p.category_id) + '"><span class="pic">' + tilePic(p) + '</span>' +
        (inCart ? '<span class="qty">' + inCart + "</span>" : "") +
        '<span class="nm">' + esc(p.name) + '</span><span class="pr">' + fmt(p.price_hal) + '</span><span class="plus">+</span></button>');
      t.onclick = () => { addToCart({ product_id: p.id, qty: 1 }); };
      tiles.appendChild(t);
    });
    if (!tiles.children.length) tw.appendChild(h('<p class="muted" style="padding:10px">V téhle kategorii zatím nic není.</p>'));
    sell.appendChild(tw);
    wrap.appendChild(sell);
    // Účet: postranní panel (PC/tablet) / vysouvací (mobil)
    const bill = h('<div class="bill' + (S.billOpen ? " open" : "") + '"></div>');
    bill.innerHTML = billHtml();
    bindBill(bill, null);
    sell.appendChild(bill);
    const bar = h('<button class="billbar"><span>Účet: ' + S.cart.reduce((a, i) => a + i.qty, 0) + ' položek</span><span>' + fmt(cartTotal()) + " ›</span></button>");
    bar.onclick = () => { S.billOpen = true; renderApp(); };
    wrap.appendChild(bar);
    main.appendChild(wrap);
  }
  function billHtml() {
    const lines = S.cart.map((it, idx) => {
      const p = it.quick ? null : prodById(it.product_id);
      const name = it.quick ? it.name : (p ? p.name : "?");
      const price = it.quick ? it.price_hal : (p ? p.price_hal : 0);
      return '<div class="row"><span class="nm">' + esc(name) + (it.quick ? ' <span class="small muted">(rychlý)</span>' : "") + "</span>" +
        '<span class="q"><button data-a="dec" data-i="' + idx + '">−</button><b>' + it.qty + '</b><button data-a="inc" data-i="' + idx + '">+</button></span>' +
        '<span class="sum">' + fmt(price * it.qty) + "</span></div>";
    }).join("");
    return '<div class="rowflex" style="justify-content:space-between"><b style="font-size:1.1rem">Účet</b>' +
      '<button class="btn ghost" data-a="close-bill" style="padding:6px 10px">Zavřít</button></div>' +
      '<div class="rows">' + (lines || '<p class="muted">Zatím prázdný. Klepni na zboží vlevo.</p>') + "</div>" +
      '<div class="total"><span>CELKEM</span><span class="amt">' + fmt(cartTotal()) + "</span></div>" +
      '<div class="payrow">' +
      '<button class="btn green" data-a="pay-cash">Hotově</button>' +
      '<button class="btn blue" data-a="pay-card">Kartou</button>' +
      '<button class="btn" data-a="pay-mix">Kombi</button>' +
      '<button class="btn" data-a="pay-voucher">Poukaz</button>' +
      '<button class="btn wide" data-a="to-tab">Připsat na stůl</button>' +
      '<button class="btn wide" data-a="quick">＋ Rychlý prodej (vlastní název a cena)</button>' +
      (S.cart.length ? '<button class="btn ghost wide" data-a="clear">Vyprázdnit účet</button>' : "") +
      "</div>";
  }
  function bindBill(bill, tabCtx) {
    bill.querySelectorAll("button").forEach(btn => {
      btn.onclick = async () => {
        const a = btn.dataset.a, i = +btn.dataset.i;
        if (a === "inc") { S.cart[i].qty++; saveCart(); pushDisplay(); renderApp(); }
        else if (a === "dec") { S.cart[i].qty--; if (S.cart[i].qty <= 0) S.cart.splice(i, 1); saveCart(); pushDisplay(); renderApp(); }
        else if (a === "clear") { S.cart = []; saveCart(); pushDisplay(); renderApp(); }
        else if (a === "close-bill") { S.billOpen = false; renderApp(); }
        else if (a === "quick") quickSaleModal();
        else if (a === "to-tab") chooseTabModal();
        else if (a === "pay-cash") payModal("cash");
        else if (a === "pay-card") payModal("card");
        else if (a === "pay-mix") payModal("mix");
        else if (a === "pay-voucher") payModal("voucher");
      };
    });
  }
  function addToCart(item) {
    const ex = S.cart.find(i => i.product_id && i.product_id === item.product_id);
    if (ex && item.product_id) ex.qty += item.qty; else S.cart.push(item);
    saveCart(); pushDisplay(); renderApp();
  }
  function quickSaleModal() {
    const m = modal("<h2>Rychlý prodej</h2>" +
      '<label class="f">Název (uvidí se na účtence)</label><input class="in" id="q-name" placeholder="např. Vstupné, Šatna…">' +
      '<label class="f">Cena v Kč</label><input class="in" id="q-price" inputmode="decimal" placeholder="např. 150">' +
      '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Přidat na účet</button></div>');
    m.querySelector('[data-x="c"]').onclick = closeModal;
    m.querySelector('[data-x="ok"]').onclick = () => {
      const name = m.querySelector("#q-name").value.trim();
      const price = Math.round(parseFloat((m.querySelector("#q-price").value || "").replace(",", ".")) * 100);
      if (!name || !(price > 0)) { toast("Vyplň název a cenu.", "err"); return; }
      S.cart.push({ quick: true, name: name, price_hal: price, qty: 1, vat_rate: 21 });
      saveCart(); pushDisplay(); closeModal(); renderApp();
    };
  }
  async function chooseTabModal() {
    if (!S.cart.length) { toast("Účet je prázdný.", "err"); return; }
    const b = S.boot;
    const m = modal("<h2>Připsat na stůl</h2><div class='grid2'>" +
      b.positions.filter(p => p.active && p.kind !== "staff").map(p =>
        '<button class="btn" data-p="' + p.id + '">' + esc(p.name) + "</button>").join("") +
      '</div><div class="acts"><button class="btn ghost" data-x="c">Zrušit</button></div>');
    m.querySelector('[data-x="c"]').onclick = closeModal;
    m.querySelectorAll("[data-p]").forEach(btn => btn.onclick = async () => {
      const open = await rpc("pos_tab_open", { p_token: S.token, p_position_id: btn.dataset.p });
      if (!open || open.error) { toast(errMsg(open), "err"); return; }
      const items = S.cart.map(it => it.quick ? it : { product_id: it.product_id, qty: it.qty });
      const r = await rpc("pos_tab_add", { p_token: S.token, p_tab_id: open.tab_id, p_items: items });
      if (r && !r.error && r.ok) {
        S.cart = []; saveCart(); pushDisplay(); closeModal();
        toast("Připsáno na účet stolu " + esc(posById(btn.dataset.p).name) + ".", "ok");
        await refreshBoot(); S.screen = "tables"; renderApp();
      } else toast(errMsg(r), "err");
    });
  }

  // ── Platba ───────────────────────────────────────────────────────────────
  async function payModal(mode, tabCtx) {
    const items = tabCtx ? null : S.cart.map(it => it.quick ? it : { product_id: it.product_id, qty: it.qty });
    let total, lines;
    if (tabCtx) {
      lines = tabCtx.items.map(ti => ({ name: ti.name, price_hal: ti.price_hal, list_price_hal: ti.price_hal, qty: ti.qty, quick: ti.quick }));
      total = lines.reduce((a, l) => a + l.price_hal * l.qty, 0);
    } else {
      if (!S.cart.length) { toast("Účet je prázdný.", "err"); return; }
      const prev = await rpc("pos_price_preview", { p_token: S.token, p_items: items });
      if (!prev || prev.error) {
        // offline: cenu spočítáme z ceníku, akce dopočítá server po synchronizaci
        lines = cartLinesForDisplay().map(l => ({ name: l.name, price_hal: l.price_hal, list_price_hal: l.price_hal, qty: l.qty }));
        total = cartTotal();
      } else { lines = prev.lines; total = prev.total_hal; }
    }
    let tip = 0, voucherCode = "", voucherHal = 0;
    const m = modal("<h2>Zaplacení účtu</h2>" +
      '<div class="total" style="display:flex;justify-content:space-between;font-size:1.4rem;font-weight:800"><span>K úhradě</span><span>' + fmt(total) + "</span></div>" +
      '<div id="pay-body"></div>');
    const body = m.querySelector("#pay-body");
    if (!mode) {
      // z účtu stolu se nejdřív volí způsob platby
      body.innerHTML = '<div class="payrow" style="margin-top:10px">' +
        '<button class="btn green" data-m="cash">Hotově</button>' +
        '<button class="btn blue" data-m="card">Kartou</button>' +
        '<button class="btn" data-m="mix">Kombi</button>' +
        '<button class="btn" data-m="voucher">Poukaz</button></div>' +
        '<div class="acts"><button class="btn ghost" data-x="c">Zpět</button></div>';
      body.querySelector('[data-x="c"]').onclick = closeModal;
      body.querySelectorAll("[data-m]").forEach(x => x.onclick = () => { closeModal(); payModal(x.dataset.m, tabCtx); });
      return;
    }
    function finishSale(pay) {
      doSale({ lines: lines, total: total, pay: pay, tip: tip, tabCtx: tabCtx, voucherHal: voucherHal });
    }
    if (mode === "cash") {
      body.innerHTML = '<label class="f">Přijato hotově (Kč)</label><input class="in" id="recv" inputmode="decimal" style="font-size:1.4rem">' +
        '<div class="money-keys">' + [50, 100, 200, 500, 1000, 2000].map(v => '<button data-v="' + v + '">' + v + " Kč</button>").join("") +
        '<button data-v="exact">Přesně</button><button data-v="clear">Smazat</button></div>' +
        '<div class="total" style="display:flex;justify-content:space-between;font-size:1.25rem;font-weight:800"><span>Vrátit zákazníkovi</span><span id="chg">0 Kč</span></div>' +
        tipHtml() +
        '<div class="acts"><button class="btn ghost" data-x="c">Zpět</button><button class="btn green" data-x="ok">Zaplaceno hotově</button></div>';
      const inp = body.querySelector("#recv");
      let recv = 0;
      function upd() { recv = Math.round(parseFloat((inp.value || "0").replace(",", ".")) * 100) || 0; body.querySelector("#chg").textContent = fmt(Math.max(0, recv - total - tip)); }
      inp.oninput = upd;
      body.querySelectorAll("[data-v]").forEach(b2 => b2.onclick = () => {
        const v = b2.dataset.v;
        if (v === "exact") inp.value = ((total + tip) / 100).toString();
        else if (v === "clear") inp.value = "";
        else inp.value = ((recv + (+v) * 100) / 100).toString();
        upd();
      });
      bindTip(body, v => { tip = v; upd(); });
      body.querySelector('[data-x="c"]').onclick = closeModal;
      body.querySelector('[data-x="ok"]').onclick = () => {
        if (recv < total + tip) { toast("Přijatá částka nestačí.", "err"); return; }
        finishSale({ cash_hal: total + tip, card_hal: 0 });
      };
      setTimeout(() => inp.focus(), 50);
    } else if (mode === "card") {
      body.innerHTML = '<p class="muted">Celá částka kartou přes terminál.</p>' + tipHtml() +
        '<div class="acts"><button class="btn ghost" data-x="c">Zpět</button><button class="btn blue" data-x="ok">Zaplaceno kartou ' + fmt(total) + "</button></div>";
      bindTip(body, v => { tip = v; body.querySelector('[data-x="ok"]').textContent = "Zaplaceno kartou " + fmt(total + tip); });
      body.querySelector('[data-x="c"]').onclick = closeModal;
      body.querySelector('[data-x="ok"]').onclick = () => finishSale({ cash_hal: 0, card_hal: total + tip });
    } else if (mode === "mix") {
      body.innerHTML = '<label class="f">Hotově (Kč)</label><input class="in" id="mx-cash" inputmode="decimal" value="0">' +
        '<label class="f">Kartou (Kč)</label><input class="in" id="mx-card" inputmode="decimal" value="' + (total / 100) + '">' +
        tipHtml() +
        '<p class="muted small" id="mx-info"></p>' +
        '<div class="acts"><button class="btn ghost" data-x="c">Zpět</button><button class="btn red" data-x="ok">Zaplaceno kombi</button></div>';
      const ci = body.querySelector("#mx-cash"), ki = body.querySelector("#mx-card"), info = body.querySelector("#mx-info");
      function upd() {
        const c = Math.round(parseFloat((ci.value || "0").replace(",", ".")) * 100) || 0;
        const k = Math.round(parseFloat((ki.value || "0").replace(",", ".")) * 100) || 0;
        info.textContent = "Součet " + fmt(c + k) + " z " + fmt(total + tip) + (c + k === total + tip ? " — sedí." : " — musí se rovnat účtu.");
        return { c: c, k: k };
      }
      ci.oninput = upd; ki.oninput = upd; bindTip(body, v => { tip = v; upd(); }); upd();
      body.querySelector('[data-x="c"]').onclick = closeModal;
      body.querySelector('[data-x="ok"]').onclick = () => { const s = upd(); if (s.c + s.k === total + tip && (s.c > 0 || s.k > 0)) finishSale({ cash_hal: s.c, card_hal: s.k }); else toast("Součet plateb musí sedět s účtem.", "err"); };
    } else if (mode === "voucher") {
      body.innerHTML = '<label class="f">Kód dárkového poukazu</label><input class="in" id="v-code" style="text-transform:uppercase">' +
        '<p class="muted small" id="v-info">Poukaz se uplatní až do výše účtu. Zbytek se doplatí další platbou v Kombi.</p>' +
        '<div class="acts"><button class="btn ghost" data-x="c">Zpět</button><button class="btn" data-x="chk">Ověřit poukaz</button><button class="btn red hidden" data-x="ok">Uplatnit poukaz</button></div>';
      body.querySelector('[data-x="c"]').onclick = closeModal;
      body.querySelector('[data-x="chk"]').onclick = async () => {
        const code = body.querySelector("#v-code").value.trim().toUpperCase();
        const r = await rpc("pos_voucher_check", { p_token: S.token, p_code: code });
        if (r && !r.error && r.status === "issued") {
          voucherCode = code; voucherHal = Math.min(r.value_hal, total);
          body.querySelector("#v-info").textContent = "Poukaz na " + fmt(r.value_hal) + " — uplatní se " + fmt(voucherHal) + ".";
          body.querySelector('[data-x="ok"]').classList.remove("hidden");
        } else toast(errMsg(r, "Poukaz není platný."), "err");
      };
      body.querySelector('[data-x="ok"]').onclick = () => {
        if (voucherHal >= total) finishSale({ cash_hal: 0, card_hal: 0, voucher_code: voucherCode });
        else { toast("Poukaz nepokryje celý účet — zbytek doplať přes Kombi (hotově/kartou) a poukaz uplatníme příště, nebo účet rozděl.", "err"); }
      };
    }
    function tipHtml() {
      return '<label class="f">Spropitné (Kč, nepovinné)</label><input class="in" id="tip" inputmode="decimal" value="0">';
    }
    function bindTip(root, cb) {
      const t = root.querySelector("#tip");
      if (t) t.oninput = () => cb(Math.max(0, Math.round(parseFloat((t.value || "0").replace(",", ".")) * 100) || 0));
    }
  }

  async function doSale(ctx) {
    const payload = {
      pay: { cash_hal: ctx.pay.cash_hal || 0, card_hal: ctx.pay.card_hal || 0, voucher_code: ctx.pay.voucher_code || undefined },
      tip_hal: ctx.tip || 0
    };
    if (ctx.tabCtx) {
      payload.tab_id = ctx.tabCtx.tabId;
      if (ctx.tabCtx.itemIds) payload.settle_item_ids = ctx.tabCtx.itemIds;
    } else {
      payload.items = S.cart.map(it => it.quick ? it : { product_id: it.product_id, qty: it.qty });
    }
    closeModal();
    if (!B.isOnline()) {
      if (ctx.tabCtx) { toast("Účet stolu nejde offline zaplatit — počkej na spojení.", "err"); return; }
      B.queueSale(S.token, payload);
      const change = 0;
      showPaidFeedback(ctx, null, true);
      S.cart = []; saveCart(); pushDisplay();
      renderApp();
      return;
    }
    const r = await rpc("pos_create_sale", { p_token: S.token, p_payload: payload });
    if (r && !r.error && r.ok) {
      if (!ctx.tabCtx) { S.cart = []; saveCart(); }
      showReceipt({
        number: r.number, lines: ctx.lines, total: r.total_hal, pay: ctx.pay, tip: ctx.tip || 0,
        eet_status: r.eet_status, eet_code: r.eet_code
      });
      await refreshBoot(); renderApp();
    } else {
      // spojení spadlo během odeslání — prodej zachráníme do offline fronty
      if (!ctx.tabCtx && r && r.error === "network") {
        B.queueSale(S.token, payload);
        S.cart = []; saveCart(); pushDisplay();
        toast("Spojení spadlo — prodej je uložený ve frontě a odešle se sám.", "err");
        renderApp();
      } else toast(errMsg(r), "err");
    }
  }
  function showPaidFeedback(ctx, changeHal, offline) {
    const m = modal('<div style="text-align:center;padding:10px 0"><div style="font-size:2.2rem">✓</div>' +
      "<h2>Zaplaceno " + fmt(ctx.total + (ctx.tip || 0)) + "</h2>" +
      (offline ? '<p class="muted">Offline — účtenka se odešle po obnovení spojení.</p>' : "") +
      '<div class="acts"><button class="btn green" data-x="ok">Další prodej</button></div></div>');
    m.querySelector('[data-x="ok"]').onclick = closeModal;
    setTimeout(() => { if (document.body.contains(m)) closeModal(); }, 5000);
  }

  // ── Účtenka: náhled a tisk (58/80 mm) ────────────────────────────────────
  function receiptHtml(rc) {
    const st = S.boot.settings, w = st.printer_width === 58 ? "w58" : "w80";
    const payer = st.vat_payer_now;
    const lines = rc.lines.map(l =>
      "<tr><td>" + esc(l.name) + (l.qty > 1 ? " ×" + l.qty : "") + "</td><td class='n'>" + fmt2(l.price_hal * l.qty) + "</td></tr>").join("");
    let vat = "";
    if (payer) {
      const byRate = {};
      rc.lines.forEach(l => { const r = l.vat_rate || 21; byRate[r] = (byRate[r] || 0) + l.price_hal * l.qty; });
      vat = Object.keys(byRate).map(r => {
        const g = byRate[r], base = Math.round(g / (1 + r / 100));
        return "<tr><td>DPH " + r + " % — základ</td><td class='n'>" + fmt2(base) + "</td></tr>" +
               "<tr><td>DPH " + r + " % — daň</td><td class='n'>" + fmt2(g - base) + "</td></tr>";
      }).join("");
    }
    const payTxt = [];
    if (rc.pay.cash_hal) payTxt.push("Hotově " + fmt2(rc.pay.cash_hal));
    if (rc.pay.card_hal) payTxt.push("Kartou " + fmt2(rc.pay.card_hal));
    if (rc.pay.voucher_code) payTxt.push("Poukaz " + esc(rc.pay.voucher_code));
    const ev = st.daily_event || {};
    const evHtml = ev.title ? "<hr><div class='c'><b>" + esc(ev.title) + "</b>" +
      (ev.date ? "<br>" + esc(ev.date) + (ev.time ? " · " + esc(ev.time) : "") : "") +
      (ev.note ? "<br>" + esc(ev.note) : "") + "</div>" : "";
    let eet = "";
    if (rc.eet_code) eet = "<div class='c'>EET: " + esc(rc.eet_code) + "</div>";
    else if (rc.eet_status === "queued") eet = "<div class='c'>EET: tržba čeká ve frontě na odeslání</div>";
    return "<div class='receipt " + w + "'>" +
      "<div class='c'><img class='logo' src='" + (PHOTOS.__logo || "") + "' alt=''></div>" +
      "<div class='c'><b>" + esc(st.venue_name) + "</b><br>" + esc(st.address) + "<br>" +
      esc(st.operator_name) + " · IČO " + esc(st.ico) + (payer ? "<br>DIČ " + esc(st.dic) : "") + "</div><hr>" +
      "<div>Účtenka č. " + (rc.number || "—") + " · " + new Date().toLocaleString("cs-CZ") + "<br>Obsluha: " + esc(S.user ? S.user.name : "") + "</div><hr>" +
      "<table>" + lines + "</table><hr>" +
      (rc.tip ? "<div>Spropitné: " + fmt2(rc.tip) + "</div>" : "") +
      "<div class='tot'>CELKEM " + fmt2(rc.total + (rc.tip || 0)) + "</div>" +
      "<div>" + payTxt.join(" · ") + "</div>" + vat + eet + evHtml +
      "<hr><div class='c'>" + esc(st.receipt_footer) + "</div>" +
      "<div class='c'><canvas class='qr' width='120' height='120'></canvas><br>kinocas.eu</div>" +
      "<div class='c'>Děkujeme za návštěvu!</div></div>";
  }
  function drawReceiptQr(root) {
    const cv = root.querySelector("canvas.qr");
    if (!cv || typeof qrcode === "undefined") return;
    try {
      const qr = qrcode(0, "M"); qr.addData("https://kinocas.eu"); qr.make();
      const ctx = cv.getContext("2d"), n = qr.getModuleCount(), cell = Math.floor(120 / n);
      cv.width = cell * n; cv.height = cell * n;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = "#000";
      for (let r2 = 0; r2 < n; r2++) for (let c2 = 0; c2 < n; c2++) if (qr.isDark(r2, c2)) ctx.fillRect(c2 * cell, r2 * cell, cell, cell);
    } catch (e) {}
  }
  function showReceipt(rc) {
    const html = receiptHtml(rc);
    const m = modal("<h2>Účtenka č. " + (rc.number || "—") + "</h2><div style='background:#fff;border-radius:8px;overflow:auto;max-height:52dvh'>" + html + "</div>" +
      '<div class="acts"><button class="btn ghost" data-x="c">Zavřít</button><button class="btn green" data-x="p">Vytisknout účtenku</button></div>');
    drawReceiptQr(m);
    m.querySelector('[data-x="c"]').onclick = closeModal;
    m.querySelector('[data-x="p"]').onclick = () => {
      const pr = document.getElementById("print-root");
      pr.innerHTML = html; drawReceiptQr(pr); window.print();
    };
  }

  // ── Stoly a otevřené účty ────────────────────────────────────────────────
  function tabOf(positionId) { return (S.boot.open_tabs || []).find(t => t.position_id === positionId); }
  function tabTotal(tab) { return (tab ? tab.items : []).reduce((a, i) => a + i.price_hal * i.qty, 0); }
  function renderTables(main) {
    if (S.tabDetail) { renderTabDetail(main, S.tabDetail); return; }
    const b = S.boot;
    const wrap = h('<div class="screen"></div>');
    const seg = h('<div class="seg"><button class="' + (S.tablesView !== "map" ? "active" : "") + '" data-v="grid">Přehled stolů</button>' +
      '<button class="' + (S.tablesView === "map" ? "active" : "") + '" data-v="map">Mapa baru</button></div>');
    seg.querySelectorAll("button").forEach(x => x.onclick = () => { S.tablesView = x.dataset.v; renderApp(); });
    wrap.appendChild(seg);
    const positions = b.positions.filter(p => p.active && p.kind !== "staff");
    if (S.tablesView === "map") {
      const map = h('<div class="map"></div>');
      positions.filter(p => p.map_x != null).forEach(p => {
        const tab = tabOf(p.id);
        const d = h('<button class="mp' + (tab ? " busy" : "") + '" style="left:' + p.map_x + "%;top:" + p.map_y + '%">' +
          esc(p.name) + (tab ? "<br>" + fmt(tabTotal(tab)) : "<br><span class='small'>volný</span>") + "</button>");
        d.onclick = () => openPosition(p.id);
        map.appendChild(d);
      });
      if (!positions.some(p => p.map_x != null)) map.appendChild(h('<p class="muted" style="padding:12px">Zatím žádné stoly na mapě. Majitel je rozmístí v Majitel → Zboží a stoly → Mapa baru.</p>'));
      wrap.appendChild(map);
    } else {
      const grid = h('<div class="posgrid"></div>');
      positions.forEach(p => {
        const tab = tabOf(p.id);
        const t = h('<button class="pos-tile' + (tab ? " busy" : "") + '"><span class="nm">' + esc(p.name) + "</span><br>" +
          (tab ? '<span class="amt">' + fmt(tabTotal(tab)) + '</span><br><span class="small">otevřeno ' + timeAgo(tab.opened_at) + " · " + tab.items.length + " položek</span>"
               : '<span class="small">volný — klepni pro otevření účtu</span>') + "</button>");
        t.onclick = () => openPosition(p.id);
        grid.appendChild(t);
      });
      wrap.appendChild(grid);
    }
    main.appendChild(wrap);
  }
  async function openPosition(positionId) {
    let tab = tabOf(positionId);
    if (!tab) {
      const r = await rpc("pos_tab_open", { p_token: S.token, p_position_id: positionId });
      if (!r || r.error) { toast(errMsg(r), "err"); return; }
      await refreshBoot(); tab = tabOf(positionId);
      toast("Účet otevřen: " + esc(posById(positionId).name), "ok");
    }
    S.tabDetail = positionId; renderApp();
  }
  function renderTabDetail(main, positionId) {
    const p = posById(positionId), tab = tabOf(positionId);
    const wrap = h('<div class="screen"></div>');
    if (!tab) { wrap.innerHTML = '<button class="btn ghost" id="bk">‹ Zpět na stoly</button><p class="muted">Účet je zavřený.</p>'; main.appendChild(wrap); wrap.querySelector("#bk").onclick = () => { S.tabDetail = null; renderApp(); }; return; }
    const head = h('<div class="card"><div class="rowflex" style="justify-content:space-between">' +
      "<h2>Účet — " + esc(p.name) + "</h2><b style='font-size:1.3rem'>" + fmt(tabTotal(tab)) + "</b></div>" +
      '<p class="muted small">Otevřel ' + esc(tab.opened_by) + " · " + timeAgo(tab.opened_at) + "</p>" +
      tab.items.map(i => '<div class="row" style="display:flex;gap:6px;padding:5px 0;border-bottom:1px dashed var(--border)"><span style="flex:1;font-weight:600">' +
        esc(i.name) + " ×" + i.qty + '</span><span class="bold">' + fmt(i.price_hal * i.qty) + '</span>' +
        '<button class="btn ghost" style="padding:4px 10px" data-rm="' + i.id + '">Odebrat</button></div>').join("") +
      '<div class="rowflex" style="margin-top:10px">' +
      '<button class="btn" id="td-add">＋ Přidat zboží</button>' +
      '<button class="btn green" id="td-pay">Zaplatit vše</button>' +
      '<button class="btn" id="td-paypart">Zaplatit vybrané</button>' +
      '<button class="btn ghost" id="td-discard">Zrušit účet…</button>' +
      '<button class="btn ghost" id="td-back">‹ Zpět</button></div></div>');
    wrap.appendChild(head);
    main.appendChild(wrap);
    head.querySelectorAll("[data-rm]").forEach(b2 => b2.onclick = async () => {
      const reason = await reasonModal("Odebrání položky z účtu");
      if (!reason) return;
      const r = await rpc("pos_tab_remove_item", { p_token: S.token, p_item_id: b2.dataset.rm, p_reason: reason });
      if (r && !r.error && r.ok) { await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
    });
    head.querySelector("#td-back").onclick = () => { S.tabDetail = null; renderApp(); };
    head.querySelector("#td-add").onclick = () => tabAddModal(tab);
    head.querySelector("#td-pay").onclick = () => payModal(null, { tabId: tab.id, items: tab.items });
    head.querySelector("#td-paypart").onclick = () => tabPayPartModal(tab);
    head.querySelector("#td-discard").onclick = async () => {
      const reason = await reasonModal("Zrušení celého účtu stolu " + p.name);
      if (!reason) return;
      const pin = await ownerPinModal("Zrušení účtu — PIN majitele");
      if (!pin) return;
      const r = await rpc("pos_tab_discard", { p_token: S.token, p_tab_id: tab.id, p_reason: reason, p_owner_pin: pin });
      if (r && !r.error && r.ok) { toast("Účet zrušen a zapsán do historie.", "ok"); S.tabDetail = null; await refreshBoot(); renderApp(); }
      else toast(errMsg(r), "err");
    };
  }
  function tabAddModal(tab) {
    const b = S.boot;
    const m = modal("<h2>Přidat na účet</h2><div class='seg' id='ta-cats'>" +
      b.categories.filter(c => c.active).map((c, i) => '<button data-c="' + c.id + '" class="' + (i === 0 ? "active" : "") + '">' + esc(c.name) + "</button>").join("") + "</div>" +
      "<div class='tiles' id='ta-tiles' style='margin-top:10px'></div>" +
      '<div class="acts"><button class="btn green" data-x="ok">Hotovo</button></div>');
    const tiles = m.querySelector("#ta-tiles");
    function draw(catId) {
      tiles.innerHTML = "";
      b.products.filter(p => p.active && p.category_id === catId).forEach(p => {
        const t = h('<button class="' + tileCls(p) + '" style="--cat:' + catColor(b.categories, p.category_id) + '"><span class="pic">' + tilePic(p) + '</span><span class="nm">' + esc(p.name) + '</span><span class="pr">' + fmt(p.price_hal) + '</span><span class="plus">+</span></button>');
        t.onclick = async () => {
          const r = await rpc("pos_tab_add", { p_token: S.token, p_tab_id: tab.id, p_items: [{ product_id: p.id, qty: 1 }] });
          if (r && !r.error && r.ok) { toast("Přidáno: " + esc(p.name), "ok"); await refreshBoot(); }
          else toast(errMsg(r), "err");
        };
        tiles.appendChild(t);
      });
    }
    m.querySelectorAll("[data-c]").forEach(x => x.onclick = () => { m.querySelectorAll("[data-c]").forEach(y => y.classList.remove("active")); x.classList.add("active"); draw(x.dataset.c); });
    const first = b.categories.find(c => c.active);
    if (first) draw(first.id);
    m.querySelector('[data-x="ok"]').onclick = () => { closeModal(); renderApp(); };
  }
  function tabPayPartModal(tab) {
    const m = modal("<h2>Zaplatit vybrané položky</h2>" +
      tab.items.map(i => '<label style="display:flex;gap:8px;padding:6px 0;border-bottom:1px dashed var(--border)"><input type="checkbox" data-id="' + i.id + '" style="width:22px;height:22px"><span style="flex:1">' + esc(i.name) + " ×" + i.qty + "</span><b>" + fmt(i.price_hal * i.qty) + "</b></label>").join("") +
      '<div class="acts"><button class="btn ghost" data-x="c">Zpět</button><button class="btn green" data-x="ok">K platbě</button></div>');
    m.querySelector('[data-x="c"]').onclick = closeModal;
    m.querySelector('[data-x="ok"]').onclick = () => {
      const ids = Array.from(m.querySelectorAll("input:checked")).map(x => x.dataset.id);
      if (!ids.length) { toast("Nic není vybrané.", "err"); return; }
      const items = tab.items.filter(i => ids.includes(i.id));
      closeModal();
      payModal(null, { tabId: tab.id, items: items, itemIds: ids });
    };
  }

  // ── Objednávky ze stolu ──────────────────────────────────────────────────
  function renderOrders(main) {
    const wrap = h('<div class="orders"></div>');
    const act = S.orders.filter(o => ["new", "accepted", "preparing", "ready"].includes(o.status));
    if (!act.length) wrap.appendChild(h('<p class="muted" style="padding:8px">Žádné aktivní objednávky. Nová objednávka ze stolu se ozve zvukem a objeví se tady.</p>'));
    act.forEach(o => {
      const total = (o.items || []).reduce((a, i) => a + i.price_hal * i.qty, 0);
      const card = h('<div class="order-card ' + (o.status === "new" ? "new" : "") + '">' +
        '<div class="head"><span>' + (o.kind === "call" ? "🔔 Přivolání obsluhy" : "Objednávka") + " — " + esc(o.position_name) + "</span><span>" + timeAgo(o.created_at) + "</span></div>" +
        (o.items || []).map(i => '<div>' + esc(i.name) + " ×" + i.qty + " — " + fmt(i.price_hal * i.qty) + "</div>").join("") +
        (o.note ? '<div class="alert" style="margin-top:6px">Přání hosta: ' + esc(o.note) + "</div>" : "") +
        (o.kind === "order" ? '<div class="bold" style="margin-top:4px">Celkem na účet stolu: ' + fmt(total) + "</div>" : "") +
        '<div class="small muted">Stav: ' + { new: "nová", accepted: "přijatá", preparing: "připravuje se", ready: "hotovo k donesení", done: "vydáno", rejected: "odmítnutá" }[o.status] + "</div>" +
        '<div class="acts">' +
        (o.status === "new" ? '<button class="btn green" data-s="accepted">Přijmout</button><button class="btn ghost" data-s="rejected">Odmítnout…</button>' : "") +
        (o.status === "accepted" ? '<button class="btn" data-s="preparing">Připravuje se</button><button class="btn green" data-s="ready">Hotovo</button>' : "") +
        (o.status === "preparing" ? '<button class="btn green" data-s="ready">Hotovo</button>' : "") +
        (o.status === "ready" ? '<button class="btn green" data-s="done">Vydáno / doneseno</button>' : "") +
        "</div></div>");
      card.querySelectorAll("[data-s]").forEach(b2 => b2.onclick = async () => {
        let msg = null;
        if (b2.dataset.s === "rejected") { msg = prompt("Důvod odmítnutí pro hosta (např. vyprodáno):", ""); if (msg === null) return; }
        const r = await rpc("pos_order_update", { p_token: S.token, p_order_id: o.id, p_status: b2.dataset.s, p_message: msg });
        if (r && !r.error && r.ok) { if (b2.dataset.s === "accepted") Sound.stopAlarm(); await pollOrders(false); renderApp(); }
        else toast(errMsg(r), "err");
      });
      wrap.appendChild(card);
    });
    main.appendChild(wrap);
  }

  // ── Směna ────────────────────────────────────────────────────────────────
  function renderShift(main) {
    const b = S.boot, sh = b.my_shift;
    const wrap = h('<div class="screen"></div>');
    if (!sh) {
      const c = h('<div class="card"><h2>Otevření směny</h2>' +
        '<label class="f">Počáteční hotovost v kase (Kč)</label><input class="in" id="float" inputmode="decimal" value="1500">' +
        '<div class="acts" style="margin-top:12px"><button class="btn green" id="open" style="width:100%">Otevřít směnu a začít prodávat</button></div>' +
        '<p class="muted small">Otevřením směny se zároveň aktivuje zvuk upozornění na objednávky.</p></div>');
      wrap.appendChild(c);
      c.querySelector("#open").onclick = async () => {
        Sound.unlock();
        const fl = Math.round(parseFloat((c.querySelector("#float").value || "0").replace(",", ".")) * 100) || 0;
        const r = await rpc("pos_shift_open", { p_token: S.token, p_float_hal: fl });
        if (r && !r.error && r.ok) { toast("Směna otevřená. Hezký prodej!", "ok"); await refreshBoot(); renderApp(); }
        else toast(errMsg(r), "err");
      };
    } else {
      const c = h('<div class="card"><h2>Moje směna</h2>' +
        '<p>Otevřena ' + new Date(sh.opened_at).toLocaleString("cs-CZ") + " · počáteční hotovost " + fmt(sh.float_hal) + "</p>" +
        '<div class="rowflex"><button class="btn" id="dep">Vklad do kasy</button><button class="btn" id="wd">Výběr z kasy</button></div></div>');
      wrap.appendChild(c);
      const cashModal = kind => {
        const m = modal("<h2>" + (kind === "deposit" ? "Vklad do kasy" : "Výběr z kasy") + "</h2>" +
          '<label class="f">Částka (Kč)</label><input class="in" id="cm-a" inputmode="decimal">' +
          '<label class="f">Důvod</label><input class="in" id="cm-r" placeholder="např. drobné, odvod do trezoru…">' +
          '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Zapsat</button></div>');
        m.querySelector('[data-x="c"]').onclick = closeModal;
        m.querySelector('[data-x="ok"]').onclick = async () => {
          const amt = Math.round(parseFloat((m.querySelector("#cm-a").value || "0").replace(",", ".")) * 100) || 0;
          const r = await rpc("pos_cash_move", { p_token: S.token, p_kind: kind, p_amount_hal: amt, p_reason: m.querySelector("#cm-r").value.trim() });
          if (r && !r.error && r.ok) { closeModal(); toast("Zapsáno. V kase má být " + fmt(r.expected_hal) + ".", "ok"); }
          else toast(errMsg(r), "err");
        };
      };
      c.querySelector("#dep").onclick = () => cashModal("deposit");
      c.querySelector("#wd").onclick = () => cashModal("withdrawal");
      const close = h('<div class="card"><h2>Uzavření směny</h2>' +
        '<p class="muted">1. Spočítej hotovost v kase. &nbsp;2. Napiš ji sem. &nbsp;3. Pokladna ukáže, jestli sedí s očekávanou částkou.</p>' +
        '<label class="f">Napocítaná hotovost (Kč)</label><input class="in" id="counted" inputmode="decimal">' +
        '<label class="f">Poznámka (nepovinné)</label><input class="in" id="cnote">' +
        '<div class="rowflex" style="margin-top:12px"><button class="btn red" id="doclose">Uzavřít směnu</button>' +
        '<button class="btn" id="handover">Předat směnu dalšímu</button></div><div id="close-res"></div></div>');
      wrap.appendChild(close);
      close.querySelector("#doclose").onclick = async () => {
        const cnt = Math.round(parseFloat((close.querySelector("#counted").value || "0").replace(",", ".")) * 100) || 0;
        const r = await rpc("pos_shift_close", { p_token: S.token, p_counted_hal: cnt, p_note: close.querySelector("#cnote").value.trim() });
        if (r && !r.error && r.ok) {
          close.querySelector("#close-res").innerHTML = '<div class="alert" style="margin-top:10px">Očekávaná hotovost ' + fmt(r.expected_hal) +
            " · napočítáno " + fmt(r.counted_hal) + " · rozdíl <b>" + fmt(r.diff_hal) + "</b>" +
            (r.warnings && r.warnings.length ? "<br>" + r.warnings.map(esc).join("<br>") : "") + "</div>";
          toast("Směna uzavřená.", "ok"); await refreshBoot(); setTimeout(renderApp, 2500);
        } else toast(errMsg(r), "err");
      };
      close.querySelector("#handover").onclick = async () => {
        const users = (b.users && b.users.length ? b.users : [{ id: S.user.id, name: S.user.name }]).filter(u => u.id !== S.user.id && u.active !== false);
        if (!users.length) { toast("Není komu předat — majitel musí nejdřív založit účet obsluhy.", "err"); return; }
        const cnt = Math.round(parseFloat((close.querySelector("#counted").value || "0").replace(",", ".")) * 100) || 0;
        const m = modal("<h2>Předání směny</h2><p>Předáváš s napočítanou hotovostí " + fmt(cnt) + ".</p>" +
          users.map(u => '<button class="btn" style="width:100%;margin-top:8px" data-u="' + u.id + '">' + esc(u.name) + "</button>").join("") +
          '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button></div>');
        m.querySelector('[data-x="c"]').onclick = closeModal;
        m.querySelectorAll("[data-u]").forEach(x => x.onclick = async () => {
          const r = await rpc("pos_shift_handover", { p_token: S.token, p_to_user: x.dataset.u, p_counted_hal: cnt, p_note: close.querySelector("#cnote").value.trim() });
          if (r && !r.error && r.ok) { closeModal(); toast("Směna předána. Rozdíl: " + fmt(r.diff_hal), "ok"); await rpc("pos_logout", { p_token: S.token }); S.token = null; S.boot = null; saveSession(); renderLogin("Směna předána — další se přihlásí svým PINem."); }
          else toast(errMsg(r), "err");
        });
      };
    }
    main.appendChild(wrap);
  }

  // ── Majitel ──────────────────────────────────────────────────────────────
  const OWNER_TABS = [
    ["prehled", "Přehled"], ["uctenky", "Účtenky"], ["statistiky", "Statistiky"],
    ["uzaverky", "Uzávěrky"], ["zbozi", "Zboží a stoly"], ["akce", "Akce a poukazy"],
    ["ucty", "Účty"], ["historie", "Historie"], ["nastaveni", "Nastavení"]
  ];
  function renderOwner(main) {
    const wrap = h('<div class="screen"></div>');
    const seg = h('<div class="seg"></div>');
    OWNER_TABS.forEach(([id, name]) => {
      const b2 = h('<button class="' + (S.ownerTab === id ? "active" : "") + '">' + name + "</button>");
      b2.onclick = () => { S.ownerTab = id; renderApp(); };
      seg.appendChild(b2);
    });
    wrap.appendChild(seg);
    const body = h('<div style="display:flex;flex-direction:column;gap:12px"></div>');
    wrap.appendChild(body);
    main.appendChild(wrap);
    ({ prehled: ownerDashboard, uctenky: ownerReceipts, statistiky: ownerStats, uzaverky: ownerClosings,
       zbozi: ownerCatalog, akce: ownerPromos, ucty: ownerUsers, historie: ownerHistory, nastaveni: ownerSettings }
    )[S.ownerTab](body);
  }
  async function ownerDashboard(el) {
    const tr = todayRange();
    const [stats, alerts, receipts] = await Promise.all([
      rpc("pos_stats", { p_token: S.token, p_from: tr.from, p_to: tr.to }),
      rpc("pos_alerts", { p_token: S.token }),
      rpc("pos_receipts_list", { p_token: S.token, p_from: tr.from, p_to: tr.to, p_limit: 8 })
    ]);
    const t = (stats && stats.totals) || {};
    const eet = S.boot.settings.eet || {};
    el.innerHTML =
      (Array.isArray(alerts) ? alerts.map(a => '<div class="alert' + (a.level === "high" ? " high" : "") + '">' + esc(a.text) + "</div>").join("") : "") +
      '<div class="grid2">' +
      '<div class="card"><h2>Dnešní tržba</h2><div class="kpi">' + fmt(t.revenue_hal || 0) + '</div>' +
      '<p class="muted">Hotově ' + fmt(t.cash_hal || 0) + " · Kartou " + fmt(t.card_hal || 0) + " · Poukazy " + fmt(t.voucher_hal || 0) + "<br>" +
      (t.receipts || 0) + " účtenek · průměr " + fmt(t.avg_hal || 0) + " · spropitné " + fmt(t.tips_hal || 0) + "<br>" +
      "Storna: " + (t.voids || 0) + " (" + fmt(t.voids_hal || 0) + ")</p></div>" +
      '<div class="card"><h2>Právě teď</h2><p>Směn běží: ' + (S.boot.open_shifts || []).length + "<br>" +
      (S.boot.open_shifts || []).map(s => "• " + esc(s.user_name) + " od " + new Date(s.opened_at).toLocaleTimeString("cs-CZ", { hour: "2-digit", minute: "2-digit" })).join("<br>") +
      "<br>Otevřených účtů: " + (S.boot.open_tabs || []).length + " za " + fmt((S.boot.open_tabs || []).reduce((a, x) => a + tabTotal(x), 0)) + "</p></div>" +
      '<div class="card"><h2>EET 2.0</h2><p>Režim: <b>' + esc({ off: "vypnuto", test: "testovací", live: "ostrý" }[eet.mode] || eet.mode) + "</b>" +
      (eet.mode !== "off" ? "<br>Ve frontě: " + (S.boot.eet_counts.queued || 0) + " · test: " + (S.boot.eet_counts.test || 0) + " · odesláno: " + (S.boot.eet_counts.sent || 0) + " · chyby: " + (S.boot.eet_counts.failed || 0) : "<br>Nastavíš v Nastavení → EET 2.0.") + "</p></div>" +
      '<div class="card"><h2>Poslední účtenky</h2>' +
      (Array.isArray(receipts) && receipts.length ? receipts.map(r =>
        '<div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px dashed var(--border)"><span>č. ' + r.number + " · " + esc(r.user_name) + "</span><b" + (r.status === "void" ? ' style="text-decoration:line-through"' : "") + ">" + fmt(r.total_hal) + "</b></div>").join("")
        : '<p class="muted">Dnes zatím žádné.</p>') + "</div></div>";
  }
  async function ownerReceipts(el) {
    const tr = S.receiptsRange || todayRange();
    const list = await rpc("pos_receipts_list", { p_token: S.token, p_from: tr.from, p_to: tr.to, p_limit: 200 });
    el.innerHTML = '<div class="card"><h2>Účtenky</h2>' + rangeSeg(tr, v => { S.receiptsRange = v; renderApp(); }) +
      '<div style="overflow-x:auto"><table class="tbl"><tr><th>Č.</th><th>Čas</th><th>Obsluha</th><th>Položky</th><th class="n">Celkem</th><th>Platba</th><th></th></tr>' +
      (Array.isArray(list) ? list.map(r => '<tr class="' + (r.status === "void" ? "void" : "") + '"><td>' + r.number + "</td><td>" +
        new Date(r.created_at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) + "</td><td>" + esc(r.user_name) + "</td><td>" +
        (r.items || []).map(i => esc(i.name) + " ×" + i.qty).join(", ") + '</td><td class="n">' + fmt(r.total_hal) + "</td><td>" +
        [r.pay_cash_hal ? "hotově" : "", r.pay_card_hal ? "kartou" : "", r.pay_voucher_hal ? "poukaz" : ""].filter(Boolean).join("+") +
        (r.status === "void" ? '<br><span class="small">STORNO: ' + esc(r.void_reason || "") + " (" + esc(r.void_by || "") + ")</span>" : "") +
        '</td><td>' + (r.status === "paid" ? '<button class="btn ghost" data-void="' + r.id + '" style="padding:6px 10px">Storno…</button>' : "") + "</td></tr>").join("") : "") +
      "</table></div></div>";
    el.querySelectorAll("[data-void]").forEach(b2 => b2.onclick = async () => {
      const reason = await reasonModal("Storno účtenky");
      if (!reason) return;
      const pin = await ownerPinModal("Storno účtenky — PIN majitele");
      if (!pin) return;
      const r = await rpc("pos_void_receipt", { p_token: S.token, p_receipt_id: b2.dataset.void, p_reason: reason, p_owner_pin: pin });
      if (r && !r.error && r.ok) { toast("Účtenka stornovaná, originál zůstává v historii.", "ok"); renderApp(); }
      else toast(errMsg(r), "err");
    });
  }
  function rangeSeg(cur, cb) {
    const id = "rs" + Math.random().toString(36).slice(2, 7);
    setTimeout(() => {
      document.querySelectorAll("#" + id + " button").forEach(b2 => b2.onclick = () => {
        const k = b2.dataset.k, a = new Date(); a.setHours(0, 0, 0, 0);
        let from = new Date(a), to = new Date(a); to.setDate(to.getDate() + 1);
        if (k === "yesterday") { from.setDate(from.getDate() - 1); to = new Date(a); }
        if (k === "week") from.setDate(from.getDate() - 6);
        if (k === "month") from.setDate(1);
        cb({ from: from.toISOString(), to: to.toISOString() });
      });
    }, 0);
    return '<div class="seg" id="' + id + '" style="margin-bottom:10px"><button data-k="today">Dnes</button><button data-k="yesterday">Včera</button><button data-k="week">7 dní</button><button data-k="month">Měsíc</button></div>';
  }
  async function ownerStats(el) {
    const tr = S.statsRange || todayRange();
    const st = await rpc("pos_stats", { p_token: S.token, p_from: tr.from, p_to: tr.to });
    if (!st || st.error) { el.innerHTML = '<div class="card">Statistiky se nenačetly.</div>'; return; }
    const t = st.totals;
    const vatAgg = {};
    (st.vat || []).forEach(v => { const k = v.rate; vatAgg[k] = vatAgg[k] || { base: 0, tax: 0, gross: 0 }; vatAgg[k].base += v.base_hal; vatAgg[k].tax += v.tax_hal; vatAgg[k].gross += v.gross_hal; });
    el.innerHTML = '<div class="card"><h2>Statistiky</h2>' + rangeSeg(tr, v => { S.statsRange = v; renderApp(); }) +
      '<div class="grid2"><div><div class="kpi">' + fmt(t.revenue_hal) + '</div><p class="muted">Tržba · ' + t.receipts + ' účtenek · průměr ' + fmt(t.avg_hal) +
      "<br>Hotově " + fmt(t.cash_hal) + " · Kartou " + fmt(t.card_hal) + " · Poukazy " + fmt(t.voucher_hal) + " · Spropitné " + fmt(t.tips_hal) +
      "<br>Storna " + t.voids + " (" + fmt(t.voids_hal) + ")</p></div>" +
      '<div><h3>DPH za období</h3>' + (Object.keys(vatAgg).length ?
        '<table class="tbl"><tr><th>Sazba</th><th class="n">Základ</th><th class="n">Daň</th><th class="n">Celkem</th></tr>' +
        Object.keys(vatAgg).map(k => "<tr><td>" + k + ' %</td><td class="n">' + fmt2(vatAgg[k].base) + '</td><td class="n">' + fmt2(vatAgg[k].tax) + '</td><td class="n">' + fmt2(vatAgg[k].gross) + "</td></tr>").join("") + "</table>"
        : '<p class="muted">Před 1. 1. 2027 běží pokladna bez DPH (neplátce), rozpad se ukáže po přepnutí.</p>') + "</div></div>" +
      '<div class="rowflex" style="margin-top:10px"><button class="btn" id="exp-xlsx">Export Excel (.xlsx)</button><button class="btn" id="exp-pdf">Export PDF (tisk)</button></div></div>' +
      '<div class="grid2"><div class="card"><h2>Podle zboží</h2><table class="tbl"><tr><th>Zboží</th><th class="n">Ks</th><th class="n">Tržba</th></tr>' +
      (st.by_product || []).map(p => "<tr><td>" + esc(typeof p === "string" ? p : p.name) + (p.quick ? ' <span class="small muted">(rychlý)</span>' : "") + '</td><td class="n">' + p.qty + '</td><td class="n">' + fmt(p.revenue_hal) + "</td></tr>").join("") + "</table></div>" +
      '<div class="card"><h2>Podle obsluhy</h2><table class="tbl"><tr><th>Jméno</th><th class="n">Účtenek</th><th class="n">Tržba</th><th class="n">Spropitné</th></tr>' +
      (st.by_user || []).map(p => "<tr><td>" + esc(p.name) + '</td><td class="n">' + p.receipts + '</td><td class="n">' + fmt(p.revenue_hal) + '</td><td class="n">' + fmt(p.tips_hal) + "</td></tr>").join("") + "</table>" +
      '<h2 style="margin-top:12px">Podle hodin</h2><table class="tbl"><tr><th>Hodina</th><th class="n">Tržba</th></tr>' +
      (st.by_hour || []).map(p => "<tr><td>" + p.hour + ':00</td><td class="n">' + fmt(p.revenue_hal) + "</td></tr>").join("") + "</table></div></div>";
    el.querySelector("#exp-xlsx").onclick = () => exportExcel(tr, st);
    el.querySelector("#exp-pdf").onclick = () => exportPdf(tr, st);
  }
  function exportExcel(range, stats) {
    rpc("pos_receipts_list", { p_token: S.token, p_from: range.from, p_to: range.to, p_limit: 1000 }).then(list => {
      const wb = XLSX.utils.book_new();
      const rows = [["Číslo", "Datum a čas", "Obsluha", "Položky", "Celkem (Kč)", "Hotově (Kč)", "Kartou (Kč)", "Poukaz (Kč)", "Spropitné (Kč)", "Stav", "Důvod storna"]];
      (list || []).forEach(r => rows.push([r.number, new Date(r.created_at).toLocaleString("cs-CZ"), r.user_name,
        (r.items || []).map(i => i.name + " ×" + i.qty).join(", "), r.total_hal / 100, r.pay_cash_hal / 100,
        r.pay_card_hal / 100, r.pay_voucher_hal / 100, r.tip_hal / 100, r.status === "void" ? "STORNO" : "zaplaceno", r.void_reason || ""]));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "Účtenky");
      const t = stats.totals;
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ["Souhrn za období", new Date(range.from).toLocaleDateString("cs-CZ") + " – " + new Date(range.to).toLocaleDateString("cs-CZ")],
        ["Tržba (Kč)", t.revenue_hal / 100], ["Hotově (Kč)", t.cash_hal / 100], ["Kartou (Kč)", t.card_hal / 100],
        ["Poukazy (Kč)", t.voucher_hal / 100], ["Spropitné (Kč)", t.tips_hal / 100],
        ["Počet účtenek", t.receipts], ["Storna", t.voids], ["Storna (Kč)", t.voids_hal / 100]
      ]), "Souhrn");
      XLSX.writeFile(wb, "pokladna-kinocas-export.xlsx");
      toast("Excel uložený.", "ok");
    });
  }
  function exportPdf(range, stats) {
    const t = stats.totals, st = S.boot.settings;
    const pr = document.getElementById("print-root");
    pr.innerHTML = '<div style="font-family:Arial,sans-serif;padding:24px;color:#000;background:#fff;max-width:760px">' +
      '<img src="' + (PHOTOS.__logo || "") + '" style="height:54px"><h1>Pokladna baru – ' + esc(st.venue_name) + "</h1>" +
      "<p>" + esc(st.operator_name) + " · IČO " + esc(st.ico) + " · DIČ " + esc(st.dic) + "<br>Období: " +
      new Date(range.from).toLocaleDateString("cs-CZ") + " – " + new Date(new Date(range.to).getTime() - 1).toLocaleDateString("cs-CZ") + "</p>" +
      '<table style="width:100%;border-collapse:collapse" border="1" cellpadding="6">' +
      "<tr><td>Tržba</td><td style='text-align:right'><b>" + fmt2(t.revenue_hal) + "</b></td></tr>" +
      "<tr><td>Hotově</td><td style='text-align:right'>" + fmt2(t.cash_hal) + "</td></tr>" +
      "<tr><td>Kartou</td><td style='text-align:right'>" + fmt2(t.card_hal) + "</td></tr>" +
      "<tr><td>Poukazy</td><td style='text-align:right'>" + fmt2(t.voucher_hal) + "</td></tr>" +
      "<tr><td>Spropitné</td><td style='text-align:right'>" + fmt2(t.tips_hal) + "</td></tr>" +
      "<tr><td>Účtenek</td><td style='text-align:right'>" + t.receipts + "</td></tr>" +
      "<tr><td>Storna</td><td style='text-align:right'>" + t.voids + " (" + fmt2(t.voids_hal) + ")</td></tr></table>" +
      "<h2>Podle zboží</h2><table style='width:100%;border-collapse:collapse' border='1' cellpadding='6'>" +
      (stats.by_product || []).map(p => "<tr><td>" + esc(p.name) + "</td><td style='text-align:right'>" + p.qty + " ks</td><td style='text-align:right'>" + fmt2(p.revenue_hal) + "</td></tr>").join("") +
      "</table><p style='color:#666'>Vygenerováno " + new Date().toLocaleString("cs-CZ") + " · " + esc(S.user.name) + "</p></div>";
    window.print();
  }
  async function ownerClosings(el) {
    const kind = S.closingKind || "day";
    const r = await rpc("pos_closings", { p_token: S.token, p_kind: kind });
    if (!r || r.error) { el.innerHTML = '<div class="card">Uzávěrky se nenačetly.</div>'; return; }
    el.innerHTML = '<div class="card"><h2>Uzávěrky</h2><div class="seg" style="margin-bottom:10px">' +
      [["day", "Denní"], ["month", "Měsíční"], ["year", "Roční"]].map(([k, n]) => '<button data-k="' + k + '" class="' + (kind === k ? "active" : "") + '">' + n + "</button>").join("") + "</div>" +
      '<table class="tbl"><tr><th>Období</th><th class="n">Tržba</th><th class="n">Hotově</th><th class="n">Kartou</th><th class="n">Účtenek</th><th class="n">Storen</th></tr>' +
      (r.periods || []).map(p => "<tr><td>" + new Date(p.period).toLocaleDateString("cs-CZ", kind === "day" ? { day: "numeric", month: "numeric", year: "numeric" } : kind === "month" ? { month: "long", year: "numeric" } : { year: "numeric" }) +
        '</td><td class="n">' + fmt(p.revenue_hal || 0) + '</td><td class="n">' + fmt(p.cash_hal || 0) + '</td><td class="n">' + fmt(p.card_hal || 0) +
        '</td><td class="n">' + (p.receipts || 0) + '</td><td class="n">' + (p.voids || 0) + "</td></tr>").join("") + "</table></div>" +
      '<div class="card"><h2>Uzavřené směny</h2><table class="tbl"><tr><th>Obsluha</th><th>Uzavřena</th><th class="n">Mělo být</th><th class="n">Napočítáno</th><th class="n">Rozdíl</th></tr>' +
      (r.shifts || []).map(s => "<tr><td>" + esc(s.user_name) + "</td><td>" + new Date(s.closed_at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) +
        '</td><td class="n">' + fmt(s.expected_hal) + '</td><td class="n">' + fmt(s.counted_hal) + '</td><td class="n">' + fmt(s.diff_hal) + "</td></tr>").join("") + "</table></div>";
    el.querySelectorAll("[data-k]").forEach(b2 => b2.onclick = () => { S.closingKind = b2.dataset.k; renderApp(); });
  }

  async function ownerCatalog(el) {
    const b = S.boot;
    const catName = id => (b.categories.find(c => c.id === id) || {}).name || "";
    el.innerHTML =
      '<div class="card"><h2>Zboží (' + b.products.length + ')</h2><p class="muted small">Zboží se nikdy nemaže — jen se deaktivuje a zůstává v historii. Ceny se mění tady, každá změna se zapíše.</p>' +
      '<div style="overflow-x:auto;max-height:46dvh;overflow-y:auto"><table class="tbl"><tr><th>Název</th><th>Kategorie</th><th class="n">Cena</th><th class="n">DPH %</th><th>Stav</th><th></th></tr>' +
      b.products.map(p => "<tr" + (p.active ? "" : ' style="opacity:.55"') + "><td>" + esc(p.name) + "</td><td>" + esc(catName(p.category_id)) +
        '</td><td class="n">' + fmt(p.price_hal) + '</td><td class="n">' + p.vat_rate + "</td><td>" + (p.active ? "aktivní" : "skryté") +
        '</td><td class="rowflex"><button class="btn ghost" data-edit="' + p.id + '" style="padding:5px 10px">Upravit</button>' +
        '<button class="btn ghost" data-act="' + p.id + '" data-v="' + (p.active ? "0" : "1") + '" style="padding:5px 10px">' + (p.active ? "Skrýt" : "Zobrazit") + "</button></td></tr>").join("") +
      '</table></div><button class="btn" id="np" style="margin-top:10px">＋ Nové zboží</button></div>' +
      '<div class="card"><h2>Kategorie</h2>' + b.categories.map(c =>
        '<div class="row" style="display:flex;gap:8px;padding:5px 0;border-bottom:1px dashed var(--border)"><span style="flex:1;font-weight:600">' + esc(c.name) + "</span><span class='muted'>" + (c.active ? "aktivní" : "skrytá") + '</span><button class="btn ghost" data-cat="' + c.id + '" style="padding:5px 10px">Upravit</button></div>').join("") +
      '<button class="btn" id="nc" style="margin-top:10px">＋ Nová kategorie</button></div>' +
      '<div class="card"><h2>Pozice a stoly</h2>' + b.positions.map(p =>
        '<div class="row" style="display:flex;gap:8px;padding:5px 0;border-bottom:1px dashed var(--border)"><span style="flex:1;font-weight:600">' + esc(p.name) + '</span><span class="muted">' + ({ table: "stůl", bar: "bar", staff: "obsluha" })[p.kind] + " · " + (p.active ? "aktivní" : "skrytá") + '</span><button class="btn ghost" data-pos="' + p.id + '" style="padding:5px 10px">Upravit</button></div>').join("") +
      '<button class="btn" id="npos" style="margin-top:10px">＋ Nová pozice</button>' +
      '<h3 style="margin-top:14px">Mapa baru — rozmístění stolů</h3><p class="muted small">Klepni na „umístit" u stolu mimo mapu, pak ho prstem přetáhni na místo. Puštěním se poloha sama uloží.</p><div id="mapedit"></div><div id="mapoff"></div></div>' +
      '<div class="card"><h2>Nabídky na zákaznický displej</h2><div id="offers"></div><button class="btn" id="noff" style="margin-top:10px">＋ Nová nabídka</button></div>';
    // zboží
    const productForm = p => {
      const m = modal("<h2>" + (p ? "Úprava zboží" : "Nové zboží") + "</h2>" +
        '<label class="f">Název</label><input class="in" id="pf-name" value="' + esc(p ? p.name : "") + '">' +
        '<label class="f">Kategorie</label><select class="in" id="pf-cat">' + b.categories.map(c => '<option value="' + c.id + '"' + (p && p.category_id === c.id ? " selected" : "") + ">" + esc(c.name) + "</option>").join("") + "</select>" +
        '<label class="f">Cena (Kč)</label><input class="in" id="pf-price" inputmode="decimal" value="' + (p ? p.price_hal / 100 : "") + '">' +
        '<label class="f">Sazba DPH (%) — ověř s účetní</label><select class="in" id="pf-vat">' + [21, 12, 0].map(v => '<option' + (p && +p.vat_rate === v ? " selected" : "") + ">" + v + "</option>").join("") + "</select>" +
        '<label class="f">Ikona (když není fotka značky)</label><input class="in" id="pf-icon" value="' + esc(p ? p.icon : "cup") + '">' +
        '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Uložit</button></div>');
      m.querySelector('[data-x="c"]').onclick = closeModal;
      m.querySelector('[data-x="ok"]').onclick = async () => {
        const payload = { name: m.querySelector("#pf-name").value.trim(), category_id: m.querySelector("#pf-cat").value,
          price_hal: Math.round(parseFloat((m.querySelector("#pf-price").value || "0").replace(",", ".")) * 100),
          vat_rate: +m.querySelector("#pf-vat").value, icon: m.querySelector("#pf-icon").value.trim() || "cup" };
        if (p) payload.id = p.id;
        const r = await rpc("pos_product_save", { p_token: S.token, p: payload });
        if (r && !r.error && r.ok) { closeModal(); await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
      };
    };
    el.querySelectorAll("[data-edit]").forEach(x => x.onclick = () => productForm(b.products.find(p => p.id === x.dataset.edit)));
    el.querySelectorAll("[data-act]").forEach(x => x.onclick = async () => {
      const r = await rpc("pos_product_active", { p_token: S.token, p_id: x.dataset.act, p_active: x.dataset.v === "1" });
      if (r && !r.error) { await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
    });
    el.querySelector("#np").onclick = () => productForm(null);
    el.querySelectorAll("[data-cat]").forEach(x => x.onclick = () => {
      const c = b.categories.find(k => k.id === x.dataset.cat);
      const m = modal("<h2>Kategorie</h2><label class='f'>Název</label><input class='in' id='cf-name' value='" + esc(c.name) + "'>" +
        '<label class="f"><input type="checkbox" id="cf-act" ' + (c.active ? "checked" : "") + ' style="width:20px;height:20px"> Aktivní (zobrazuje se v prodeji)</label>' +
        '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Uložit</button></div>');
      m.querySelector('[data-x="c"]').onclick = closeModal;
      m.querySelector('[data-x="ok"]').onclick = async () => {
        const r = await rpc("pos_category_save", { p_token: S.token, p: { id: c.id, name: m.querySelector("#cf-name").value.trim(), active: m.querySelector("#cf-act").checked } });
        if (r && !r.error) { closeModal(); await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
      };
    });
    el.querySelector("#nc").onclick = async () => {
      const name = prompt("Název nové kategorie:");
      if (!name) return;
      const r = await rpc("pos_category_save", { p_token: S.token, p: { name: name } });
      if (r && !r.error) { await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
    };
    // pozice + mapa
    const posForm = p => {
      const m = modal("<h2>" + (p ? "Úprava pozice" : "Nová pozice") + "</h2>" +
        '<label class="f">Název</label><input class="in" id="ps-name" value="' + esc(p ? p.name : "") + '">' +
        '<label class="f">Druh</label><select class="in" id="ps-kind">' + [["table", "Stůl"], ["bar", "Bar"], ["staff", "Obsluha"]].map(([k, n]) => '<option value="' + k + '"' + (p && p.kind === k ? " selected" : "") + ">" + n + "</option>").join("") + "</select>" +
        (p ? '<label class="f"><input type="checkbox" id="ps-act" ' + (p.active ? "checked" : "") + ' style="width:20px;height:20px"> Aktivní</label>' : "") +
        (p && p.order_token ? '<p class="muted small">Odkaz pro objednávku z tohoto stolu (QR kód vytiskni a nalep na stůl):<br><b>' + location.origin + location.pathname + "?stul=" + p.order_token + "</b></p>" : "") +
        '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Uložit</button></div>');
      m.querySelector('[data-x="c"]').onclick = closeModal;
      m.querySelector('[data-x="ok"]').onclick = async () => {
        const payload = { name: m.querySelector("#ps-name").value.trim(), kind: m.querySelector("#ps-kind").value };
        if (p) { payload.id = p.id; payload.active = m.querySelector("#ps-act").checked; }
        const r = await rpc("pos_position_save", { p_token: S.token, p: payload });
        if (r && !r.error) { closeModal(); await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
      };
    };
    el.querySelectorAll("[data-pos]").forEach(x => x.onclick = () => posForm(b.positions.find(p => p.id === x.dataset.pos)));
    el.querySelector("#npos").onclick = () => posForm(null);
    // editor mapy
    const mapEl = el.querySelector("#mapedit"), offEl = el.querySelector("#mapoff");
    mapEl.innerHTML = '<div class="map" id="med"></div>';
    const med = mapEl.querySelector("#med");
    b.positions.filter(p => p.active && p.map_x != null).forEach(p => {
      const d = h('<div class="mp">' + esc(p.name) + "</div>");
      d.style.left = p.map_x + "%"; d.style.top = p.map_y + "%";
      let drag = false;
      d.addEventListener("pointerdown", e => { drag = true; d.setPointerCapture(e.pointerId); });
      d.addEventListener("pointermove", e => {
        if (!drag) return;
        const r = med.getBoundingClientRect();
        const x = Math.min(96, Math.max(4, (e.clientX - r.left) / r.width * 100));
        const y = Math.min(92, Math.max(8, (e.clientY - r.top) / r.height * 100));
        d.style.left = x + "%"; d.style.top = y + "%"; d.dataset.x = x; d.dataset.y = y;
      });
      d.addEventListener("pointerup", async () => {
        if (!drag) return; drag = false;
        if (d.dataset.x) {
          const r = await rpc("pos_position_save", { p_token: S.token, p: { id: p.id, map_x: +d.dataset.x, map_y: +d.dataset.y } });
          if (r && !r.error) { toast("✓ Uloženo automaticky", "ok"); await refreshBoot(); }
        }
      });
      med.appendChild(d);
    });
    const off = b.positions.filter(p => p.active && p.map_x == null && p.kind !== "staff");
    offEl.innerHTML = off.length ? '<p class="muted" style="margin-top:8px">Mimo mapu: ' + off.map(p => '<button class="btn ghost" data-place="' + p.id + '" style="padding:6px 12px">' + esc(p.name) + " — umístit</button>").join(" ") + "</p>" : "";
    offEl.querySelectorAll("[data-place]").forEach(x => x.onclick = async () => {
      const r = await rpc("pos_position_save", { p_token: S.token, p: { id: x.dataset.place, map_x: 50, map_y: 50 } });
      if (r && !r.error) { toast("✓ Uloženo automaticky — teď stůl přetáhni na místo.", "ok"); await refreshBoot(); renderApp(); }
    });
    // nabídky na displej
    const offWrap = el.querySelector("#offers");
    const menu = await rpc("pos_menu_get", {});
    const offers = (menu && menu.offers) || [];
    offWrap.innerHTML = offers.length ? offers.map(o => '<div class="row" style="display:flex;gap:8px;padding:5px 0;border-bottom:1px dashed var(--border)"><span style="flex:1"><b>' + esc(o.title) + "</b> " + esc(o.text) + '</span><b>' + (o.price_hal ? fmt(o.price_hal) : "") + '</b><button class="btn ghost" data-off="' + o.id + '" style="padding:5px 10px">Upravit</button></div>').join("") : '<p class="muted">Zatím žádné nabídky. Přidej první — objeví se na zákaznickém displeji a menu boardu.</p>';
    const offerForm = o => {
      const m = modal("<h2>" + (o ? "Úprava nabídky" : "Nová nabídka na displej") + "</h2>" +
        '<label class="f">Nadpis</label><input class="in" id="of-t" value="' + esc(o ? o.title : "") + '">' +
        '<label class="f">Text</label><input class="in" id="of-x" value="' + esc(o ? o.text : "") + '">' +
        '<label class="f">Cena (Kč, nepovinné)</label><input class="in" id="of-p" inputmode="decimal" value="' + (o && o.price_hal ? o.price_hal / 100 : "") + '">' +
        (o ? '<label class="f"><input type="checkbox" id="of-a" checked style="width:20px;height:20px"> Aktivní</label><p class="muted small">Pro skrytí nabídky ji uprav a zruš zaškrtnutí Aktivní přes Majitel → znovu ulož s active=false (viz pozn. v README).</p>' : "") +
        '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Uložit</button></div>');
      m.querySelector('[data-x="c"]').onclick = closeModal;
      m.querySelector('[data-x="ok"]').onclick = async () => {
        const payload = { title: m.querySelector("#of-t").value.trim(), text: m.querySelector("#of-x").value.trim(),
          price_hal: Math.round(parseFloat((m.querySelector("#of-p").value || "0").replace(",", ".")) * 100) || null };
        if (o) { payload.id = o.id; payload.active = m.querySelector("#of-a").checked; }
        const r = await rpc("pos_offer_save", { p_token: S.token, p: payload });
        if (r && !r.error) { closeModal(); renderApp(); } else toast(errMsg(r), "err");
      };
    };
    offWrap.querySelectorAll("[data-off]").forEach(x => x.onclick = () => offerForm(offers.find(o => o.id === x.dataset.off)));
    el.querySelector("#noff").onclick = () => offerForm(null);
  }
  async function ownerPromos(el) {
    const [promos, vouchers] = await Promise.all([rpc("pos_promos_list", { p_token: S.token }), rpc("pos_vouchers_list", { p_token: S.token })]);
    const b = S.boot;
    el.innerHTML =
      '<div class="card"><h2>Akční pravidla</h2><p class="muted small">Akce se uplatní samy při prodeji a jsou vidět na účtence. Pravidlo se nemaže, jen vypíná.</p>' +
      (Array.isArray(promos) ? promos.map(pr => '<div class="row" style="display:flex;gap:8px;padding:5px 0;border-bottom:1px dashed var(--border)"><span style="flex:1"><b>' + esc(pr.name) + '</b> <span class="muted">' +
        (pr.kind === "happy_hour" ? "happy hours −" + pr.percent_off + " % (" + (pr.from_time || "") + "–" + (pr.to_time || "") + ")" : "1+1 zdarma") + '</span></span><span>' + (pr.active ? "zapnuto" : "vypnuto") +
        '</span><button class="btn ghost" data-pr="' + pr.id + '" data-v="' + (pr.active ? "0" : "1") + '" style="padding:5px 10px">' + (pr.active ? "Vypnout" : "Zapnout") + "</button></div>").join("") : "") +
      '<div class="rowflex" style="margin-top:10px"><button class="btn" id="n-hh">＋ Happy hours</button><button class="btn" id="n-11">＋ Akce 1+1</button></div></div>' +
      '<div class="card"><h2>Dárkové poukazy</h2><div class="rowflex"><input class="in" id="v-val" inputmode="decimal" placeholder="Hodnota poukazu (Kč)" style="max-width:220px"><button class="btn" id="v-new">Vydat poukaz</button></div>' +
      '<table class="tbl" style="margin-top:10px"><tr><th>Kód</th><th class="n">Hodnota</th><th>Stav</th><th>Vydal</th><th></th></tr>' +
      (Array.isArray(vouchers) ? vouchers.map(v => "<tr><td><b>" + esc(v.code) + '</b></td><td class="n">' + fmt(v.value_hal) + "</td><td>" +
        ({ issued: "vydaný", redeemed: "uplatněný", cancelled: "zrušený" })[v.status] + "</td><td>" + esc(v.issued_by) + "</td><td>" +
        (v.status === "issued" ? '<button class="btn ghost" data-vc="' + v.id + '" style="padding:5px 10px">Zrušit…</button>' : "") + "</td></tr>").join("") : "") + "</table></div>";
    el.querySelectorAll("[data-pr]").forEach(x => x.onclick = async () => {
      const r = await rpc("pos_promo_save", { p_token: S.token, p: { id: x.dataset.pr, active: x.dataset.v === "1" } });
      if (r && !r.error) renderApp(); else toast(errMsg(r), "err");
    });
    const promoForm = kind => {
      const m = modal("<h2>" + (kind === "happy_hour" ? "Happy hours" : "Akce 1+1 zdarma") + "</h2>" +
        '<label class="f">Název akce</label><input class="in" id="pr-n" placeholder="např. Happy hours 17–19">' +
        '<label class="f">Platí pro</label><select class="in" id="pr-scope"><option value="all">Všechno zboží</option>' +
        b.categories.filter(c => c.active).map(c => '<option value="category:' + c.id + '">Kategorie: ' + esc(c.name) + "</option>").join("") +
        b.products.filter(p => p.active).map(p => '<option value="product:' + p.id + '">Zboží: ' + esc(p.name) + "</option>").join("") + "</select>" +
        (kind === "happy_hour" ? '<label class="f">Sleva (%)</label><input class="in" id="pr-off" inputmode="numeric" value="20">' +
          '<label class="f">Od (čas)</label><input class="in" id="pr-from" type="time" value="17:00">' +
          '<label class="f">Do (čas)</label><input class="in" id="pr-to" type="time" value="19:00">' : "") +
        '<div class="acts"><button class="btn ghost" data-x="c">Zrušit</button><button class="btn red" data-x="ok">Vytvořit akci</button></div>');
      m.querySelector('[data-x="c"]').onclick = closeModal;
      m.querySelector('[data-x="ok"]').onclick = async () => {
        const sc = m.querySelector("#pr-scope").value.split(":");
        const payload = { kind: kind, name: m.querySelector("#pr-n").value.trim() || (kind === "happy_hour" ? "Happy hours" : "1+1"),
          scope_type: sc[0], scope_id: sc[1] || null };
        if (kind === "happy_hour") { payload.percent_off = +m.querySelector("#pr-off").value; payload.from_time = m.querySelector("#pr-from").value; payload.to_time = m.querySelector("#pr-to").value; }
        const r = await rpc("pos_promo_save", { p_token: S.token, p: payload });
        if (r && !r.error) { closeModal(); renderApp(); } else toast(errMsg(r), "err");
      };
    };
    el.querySelector("#n-hh").onclick = () => promoForm("happy_hour");
    el.querySelector("#n-11").onclick = () => promoForm("one_plus_one");
    el.querySelector("#v-new").onclick = async () => {
      const val = Math.round(parseFloat((el.querySelector("#v-val").value || "0").replace(",", ".")) * 100);
      if (!(val > 0)) { toast("Nejdřív napiš hodnotu poukazu.", "err"); return; }
      const r = await rpc("pos_voucher_issue", { p_token: S.token, p_value_hal: val });
      if (r && !r.error && r.ok) { toast("Poukaz vydán. Kód: " + r.code, "ok"); renderApp(); } else toast(errMsg(r), "err");
    };
    el.querySelectorAll("[data-vc]").forEach(x => x.onclick = async () => {
      const reason = await reasonModal("Zrušení poukazu");
      if (!reason) return;
      const r = await rpc("pos_voucher_cancel", { p_token: S.token, p_id: x.dataset.vc, p_reason: reason });
      if (r && !r.error && r.ok) renderApp(); else toast(errMsg(r), "err");
    });
  }
  async function ownerUsers(el) {
    const users = S.boot.users || [];
    el.innerHTML = '<div class="card"><h2>Účty obsluhy a majitele</h2><p class="muted small">Každý má vlastní PIN. Účet se nikdy nemaže — jen deaktivuje, historie zůstává.</p>' +
      users.map(u => '<div class="row" style="display:flex;gap:8px;padding:6px 0;border-bottom:1px dashed var(--border)"><span style="flex:1"><b>' + esc(u.name) + '</b> <span class="muted">' + (u.role === "owner" ? "majitel" : "obsluha") + " · " + (u.active ? "aktivní" : "deaktivovaný") + '</span></span>' +
        '<button class="btn ghost" data-pin="' + u.id + '" style="padding:5px 10px">Nový PIN</button>' +
        (u.active && u.id !== S.user.id ? '<button class="btn ghost" data-deact="' + u.id + '" style="padding:5px 10px">Deaktivovat</button>' : "") + "</div>").join("") +
      '<h3 style="margin-top:14px">Nový účet</h3><label class="f">Jméno</label><input class="in" id="nu-name">' +
      '<label class="f">Role</label><select class="in" id="nu-role"><option value="staff">Obsluha</option><option value="owner">Majitel</option></select>' +
      '<label class="f">PIN (4–8 číslic, nesmí se shodovat s jiným účtem)</label><input class="in" id="nu-pin" inputmode="numeric">' +
      '<div class="acts" style="margin-top:10px"><button class="btn red" id="nu-add">Vytvořit účet</button></div>' +
      '<h3 style="margin-top:16px">Můj PIN</h3><div class="rowflex"><input class="in" id="my-old" placeholder="Starý PIN" inputmode="numeric" style="max-width:150px"><input class="in" id="my-new" placeholder="Nový PIN" inputmode="numeric" style="max-width:150px"><button class="btn" id="my-ch">Změnit můj PIN</button></div></div>';
    el.querySelectorAll("[data-pin]").forEach(x => x.onclick = async () => {
      const pin = prompt("Nový PIN pro tento účet (4–8 číslic):");
      if (!pin) return;
      const r = await rpc("pos_user_set_pin", { p_token: S.token, p_user_id: x.dataset.pin, p_pin: pin });
      if (r && !r.error && r.ok) toast("PIN změněn.", "ok"); else toast(errMsg(r), "err");
    });
    el.querySelectorAll("[data-deact]").forEach(x => x.onclick = async () => {
      if (!confirm("Deaktivovat tento účet? Historie jeho prodejů zůstane.")) return;
      const r = await rpc("pos_user_deactivate", { p_token: S.token, p_user_id: x.dataset.deact });
      if (r && !r.error && r.ok) { await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
    });
    el.querySelector("#nu-add").onclick = async () => {
      const r = await rpc("pos_user_create", { p_token: S.token, p_name: el.querySelector("#nu-name").value.trim(), p_role: el.querySelector("#nu-role").value, p_pin: el.querySelector("#nu-pin").value.trim() });
      if (r && !r.error && r.ok) { toast("Účet vytvořen.", "ok"); await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
    };
    el.querySelector("#my-ch").onclick = async () => {
      const r = await rpc("pos_change_pin", { p_token: S.token, p_old_pin: el.querySelector("#my-old").value.trim(), p_new_pin: el.querySelector("#my-new").value.trim() });
      if (r && !r.error && r.ok) toast("PIN změněn.", "ok"); else toast(errMsg(r), "err");
    };
  }
  async function ownerHistory(el) {
    const list = await rpc("pos_activity_list", { p_token: S.token, p_limit: 200 });
    const names = { login: "přihlášení", sale: "prodej", receipt_void: "STORNO účtenky", tab_open: "otevření účtu", tab_discard: "zrušení účtu", tab_item_remove: "odebrání položky", shift_open: "otevření směny", shift_close: "uzavření směny", shift_handover: "předání směny", cash_deposit: "vklad", cash_withdrawal: "výběr", voucher_issue: "vydání poukazu", voucher_cancel: "zrušení poukazu", settings_update: "změna nastavení", product_create: "nové zboží", backup_export: "export zálohy", eet_cert_upload: "nahrání certifikátu EET" };
    el.innerHTML = '<div class="card"><h2>Historie činnosti (neměnná)</h2><table class="tbl"><tr><th>Čas</th><th>Kdo</th><th>Akce</th><th>Detail</th></tr>' +
      (Array.isArray(list) ? list.map(a => "<tr><td>" + new Date(a.created_at).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }) + "</td><td>" + esc(a.user_name || "") + "</td><td>" + esc(names[a.action] || a.action) + "</td><td class='small'>" + esc(JSON.stringify(a.detail)) + "</td></tr>").join("") : "") + "</table></div>";
  }

  async function ownerSettings(el) {
    const st = S.boot.settings;
    const theme = localStorage.getItem("pos_theme") || "mid";
    const tone = localStorage.getItem("pos_tone") || "bell";
    el.innerHTML =
      '<div class="card"><h2>Provozovna a účetní údaje</h2>' +
      '<label class="f">Název provozovny</label><input class="in" id="s-venue" value="' + esc(st.venue_name) + '">' +
      '<label class="f">Provozovatel</label><input class="in" id="s-op" value="' + esc(st.operator_name) + '">' +
      '<label class="f">IČO</label><input class="in" id="s-ico" value="' + esc(st.ico) + '">' +
      '<label class="f">DIČ (zkontroluj před 1. 1. 2027)</label><input class="in" id="s-dic" value="' + esc(st.dic) + '">' +
      '<label class="f">Adresa</label><input class="in" id="s-addr" value="' + esc(st.address) + '">' +
      '<label class="f">Plátce DPH od</label><input class="in" id="s-vat" type="date" value="' + esc(st.vat_payer_from) + '">' +
      '<p class="muted small">Do ' + esc(st.vat_payer_from) + ' běží pokladna bez rozpisu DPH, od tohoto data sama přepne na režim plátce (účtenka = daňový doklad). Sazby u zboží ověř s účetní.</p>' +
      '<label class="f">Šířka papíru tiskárny</label><select class="in" id="s-print"><option value="80"' + (st.printer_width === 80 ? " selected" : "") + '>80 mm</option><option value="58"' + (st.printer_width === 58 ? " selected" : "") + '>58 mm</option></select>' +
      '<label class="f">Patička účtenky</label><input class="in" id="s-foot" value="' + esc(st.receipt_footer) + '">' +
      '<div class="acts" style="margin-top:10px"><button class="btn red" id="s-save">Uložit nastavení</button></div></div>' +
      '<div class="card"><h2>Denní nabídka akce Kina Čas (na účtence a displeji)</h2>' +
      '<label class="f">Název akce</label><input class="in" id="ev-t" value="' + esc(st.daily_event.title || "") + '" placeholder="např. LAJNA – předpremiéra">' +
      '<label class="f">Datum</label><input class="in" id="ev-d" value="' + esc(st.daily_event.date || "") + '" placeholder="např. pátek 9. 1. 2027">' +
      '<label class="f">Čas</label><input class="in" id="ev-h" value="' + esc(st.daily_event.time || "") + '" placeholder="19:30">' +
      '<label class="f">Poznámka / odkaz na vstupenky</label><input class="in" id="ev-n" value="' + esc(st.daily_event.note || "") + '" placeholder="Vstupenky na kinocas.eu">' +
      '<div class="acts" style="margin-top:10px"><button class="btn" id="ev-save">Uložit denní nabídku</button></div></div>' +
      '<div class="card"><h2>EET 2.0</h2>' +
      '<p class="muted">Stav: <b>' + ({ off: "vypnuto", test: "testovací režim", live: "ostrý režim" })[st.eet.mode] + "</b> · certifikát: " + (st.eet.cert_uploaded ? "nahraný (" + esc(st.eet.cert_filename || "") + ")" : "zatím nenahraný") + '</p>' +
      '<label class="f">Režim EET</label><select class="in" id="eet-mode"><option value="off"' + (st.eet.mode === "off" ? " selected" : "") + '>Vypnuto</option><option value="test"' + (st.eet.mode === "test" ? " selected" : "") + '>Testovací (kódy TEST-…)</option><option value="live"' + (st.eet.mode === "live" ? " selected" : "") + '>Ostrý (fronta, odeslání po aktivaci certifikátu)</option></select>' +
      '<label class="f">Číslo evidenční jednotky (z DIS+)</label><input class="in" id="eet-unit" value="' + esc(st.eet.unit_id || "") + '">' +
      '<label class="f">Označení pokladního zařízení</label><input class="in" id="eet-dev" value="' + esc(st.eet.device_id || "BAR1") + '">' +
      '<div class="acts" style="margin-top:10px"><button class="btn" id="eet-save">Uložit EET nastavení</button></div>' +
      '<label class="f">Pokladní certifikát (.p12 z DIS+) — ukládá se jen na serveru, nikdy se nezobrazuje</label>' +
      '<input class="in" id="eet-file" type="file" accept=".p12,.pfx">' +
      '<label class="f">Heslo k certifikátu</label><input class="in" id="eet-pass" type="password" autocomplete="off">' +
      '<div class="acts" style="margin-top:10px"><button class="btn red" id="eet-upload">Nahrát certifikát na server</button></div>' +
      '<p class="muted small">Certifikát ani heslo nikdy neposílej do chatu ani e-mailem. Ostré odesílání se aktivuje až po ověření podpisu zpráv s reálným certifikátem — do té doby tržby bezpečně drží fronta a prodej se nikdy nezablokuje.</p></div>' +
      '<div class="card"><h2>Upozornění a vzhled</h2>' +
      '<label class="f">Upozornit na storna dne nad (Kč)</label><input class="in" id="th-void" inputmode="numeric" value="' + ((st.thresholds.void_alert_hal || 0) / 100) + '">' +
      '<label class="f">Upozornit na rychlé prodeje dne nad (počet)</label><input class="in" id="th-quick" inputmode="numeric" value="' + (st.thresholds.quick_alert_count || 10) + '">' +
      '<div class="acts" style="margin-top:10px"><button class="btn" id="th-save">Uložit prahy</button></div>' +
      '<label class="f">Jas pokladny na tomto zařízení</label><div class="seg" id="theme-seg">' +
      [["light", "Světlá"], ["mid", "Tmavá prémiová"], ["dark", "Nejtemnější"]].map(([k, n]) => '<button data-t="' + k + '" class="' + (theme === k ? "active" : "") + '">' + n + "</button>").join("") + "</div>" +
      '<label class="f">Zvuk nové objednávky</label><div class="seg" id="tone-seg">' +
      [["bell", "Zvonek"], ["alarm", "Alarm"], ["chime", "Melodie"]].map(([k, n]) => '<button data-t="' + k + '" class="' + (tone === k ? "active" : "") + '">' + n + "</button>").join("") +
      '<button class="btn ghost" id="tone-test" style="padding:8px 14px">Přehrát zkušební tón</button></div></div>' +
      '<div class="card"><h2>Záloha dat</h2><p class="muted">Úplný export všech dat pokladny do souboru JSON. Databáze se navíc zálohuje automaticky (viz README) a nic se nikdy nemaže.</p>' +
      '<button class="btn" id="bk-exp">Stáhnout zálohu (JSON)</button></div>';
    el.querySelector("#s-save").onclick = async () => {
      const r = await rpc("pos_settings_update", { p_token: S.token, p_patch: {
        venue_name: el.querySelector("#s-venue").value.trim(), operator_name: el.querySelector("#s-op").value.trim(),
        ico: el.querySelector("#s-ico").value.trim(), dic: el.querySelector("#s-dic").value.trim(),
        address: el.querySelector("#s-addr").value.trim(), vat_payer_from: el.querySelector("#s-vat").value,
        printer_width: +el.querySelector("#s-print").value, receipt_footer: el.querySelector("#s-foot").value.trim() } });
      if (r && !r.error && r.ok) { toast("Nastavení uložené.", "ok"); await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
    };
    el.querySelector("#ev-save").onclick = async () => {
      const r = await rpc("pos_settings_update", { p_token: S.token, p_patch: { daily_event: {
        title: el.querySelector("#ev-t").value.trim(), date: el.querySelector("#ev-d").value.trim(),
        time: el.querySelector("#ev-h").value.trim(), note: el.querySelector("#ev-n").value.trim() } } });
      if (r && !r.error && r.ok) { toast("Denní nabídka uložená.", "ok"); await refreshBoot(); } else toast(errMsg(r), "err");
    };
    el.querySelector("#eet-save").onclick = async () => {
      const r = await rpc("pos_settings_update", { p_token: S.token, p_patch: { eet: {
        mode: el.querySelector("#eet-mode").value, unit_id: el.querySelector("#eet-unit").value.trim(),
        device_id: el.querySelector("#eet-dev").value.trim() || "BAR1" } } });
      if (r && !r.error && r.ok) { toast("EET nastavení uložené.", "ok"); await refreshBoot(); renderApp(); } else toast(errMsg(r), "err");
    };
    el.querySelector("#eet-upload").onclick = () => {
      const f = el.querySelector("#eet-file").files[0];
      if (!f) { toast("Nejdřív vyber soubor certifikátu.", "err"); return; }
      const rd = new FileReader();
      rd.onload = async () => {
        const b64 = String(rd.result).split(",")[1] || "";
        const r = await rpc("pos_eet_cert_upload", { p_token: S.token, p_b64: b64, p_filename: f.name, p_pass: el.querySelector("#eet-pass").value });
        if (r && !r.error && r.ok) { toast("Certifikát bezpečně uložený na serveru.", "ok"); await refreshBoot(); renderApp(); }
        else toast(errMsg(r), "err");
      };
      rd.readAsDataURL(f);
    };
    el.querySelector("#th-save").onclick = async () => {
      const r = await rpc("pos_settings_update", { p_token: S.token, p_patch: { thresholds: {
        void_alert_hal: Math.round(parseFloat(el.querySelector("#th-void").value || "0") * 100),
        quick_alert_count: +el.querySelector("#th-quick").value || 10 } } });
      if (r && !r.error && r.ok) toast("Prahy uložené.", "ok"); else toast(errMsg(r), "err");
    };
    el.querySelectorAll("#theme-seg button").forEach(x => x.onclick = () => {
      localStorage.setItem("pos_theme", x.dataset.t); applyTheme(); renderApp();
    });
    el.querySelectorAll("#tone-seg button[data-t]").forEach(x => x.onclick = () => {
      localStorage.setItem("pos_tone", x.dataset.t); Sound.play(x.dataset.t); renderApp();
    });
    el.querySelector("#tone-test").onclick = () => Sound.play(localStorage.getItem("pos_tone") || "bell");
    el.querySelector("#bk-exp").onclick = async () => {
      const r = await rpc("pos_backup_export", { p_token: S.token });
      if (r && !r.error) {
        const blob = new Blob([JSON.stringify(r, null, 1)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "pokladna-zaloha-" + new Date().toISOString().slice(0, 10) + ".json";
        a.click(); URL.revokeObjectURL(a.href);
        toast("Záloha stažená.", "ok");
      } else toast(errMsg(r), "err");
    };
  }

  // ── Zákaznický displej ───────────────────────────────────────────────────
  function renderDisplay() {
    $app.innerHTML = '<div class="display" id="dsp"></div>';
    const el = document.getElementById("dsp");
    let offerIdx = 0;
    async function tick() {
      const d = await rpc("pos_display_get", {});
      if (!d || d.error) { el.innerHTML = '<img class="logo" src="' + (PHOTOS.__logo || "") + '"><div class="big">Kino Čas</div>'; return; }
      if (d.mode === "cart") {
        el.innerHTML = "<h2 style='font-size:1.6rem'>Váš nákup</h2><table>" +
          (d.cart || []).map(i => "<tr><td>" + esc(i.name) + " ×" + i.qty + "</td><td class='n'>" + fmt(i.price_hal * i.qty) + "</td></tr>").join("") +
          "</table><div class='big'>Celkem " + fmt(d.total_hal) + "</div>";
      } else if (d.mode === "thanks") {
        el.innerHTML = '<img class="logo" src="' + (PHOTOS.__logo || "") + '"><div class="big">Děkujeme za návštěvu!</div><div class="big">' + fmt(d.total_hal) + "</div>";
      } else {
        const offers = d.offers || [];
        const ev = d.daily_event || {};
        let extra = "";
        if (offers.length) {
          const o = offers[offerIdx % offers.length]; offerIdx++;
          extra = '<div class="offer"><div class="t">' + esc(o.title) + "</div><div>" + esc(o.text) + "</div>" + (o.price_hal ? '<div class="p">' + fmt(o.price_hal) + "</div>" : "") + "</div>";
        }
        if (ev.title) extra += '<div class="offer"><div class="small muted">Z programu Kina Čas</div><div class="t">' + esc(ev.title) + "</div><div>" + esc(ev.date || "") + (ev.time ? " · " + esc(ev.time) : "") + "</div><div>" + esc(ev.note || "") + "</div></div>";
        const ready = (d.ready_orders || []).length;
        el.innerHTML = '<img class="logo" src="' + (PHOTOS.__logo || "") + '"><div class="big">Vítejte v Kině Čas</div>' + extra +
          (ready ? '<div class="offer"><div class="t">Hotové objednávky k vyzvednutí: ' + ready + "</div></div>" : "");
      }
    }
    tick(); setInterval(tick, 3000);
  }

  // ── Menu board ───────────────────────────────────────────────────────────
  function renderMenuBoard() {
    $app.innerHTML = '<div class="menuboard" id="mb"></div>';
    const el = document.getElementById("mb");
    async function tick() {
      const d = await rpc("pos_menu_get", {});
      if (!d || d.error) return;
      el.innerHTML = '<div style="text-align:center"><img src="' + (PHOTOS.__logo || "") + '" style="height:74px"></div>' +
        (d.offers || []).map(o => '<div class="offer" style="background:var(--surface);border:2px solid var(--border);border-radius:14px;padding:10px 16px;margin-top:10px"><b>' + esc(o.title) + "</b> " + esc(o.text) + (o.price_hal ? ' — <b>' + fmt(o.price_hal) + "</b>" : "") + "</div>").join("") +
        d.categories.map(c => "<h2>" + esc(c.name) + "</h2>" + d.products.filter(p => p.category_id === c.id).map(p =>
          '<div class="mi"><span>' + esc(p.name) + '</span><span class="p">' + fmt(p.price_hal) + "</span></div>").join("")).join("");
    }
    tick(); setInterval(tick, 60000);
  }

  // ── Objednávka ze stolu (tablet na stole / QR v telefonu hosta) ──────────
  function renderTableOrder(token) {
    let cart = [];
    let myOrderId = null, myStatus = null;
    $app.innerHTML = "";
    const wrap = h('<div style="display:flex;flex-direction:column;min-height:100dvh"></div>');
    wrap.appendChild(h('<div class="topbar"><img class="logo" alt="" src="' + (PHOTOS.__logo || "") + '"><span class="venue">Objednávka ze stolu</span><span class="spacer"></span><span class="chip" id="to-pos">…</span></div>'));
    const main = h('<div class="main" style="padding:10px;overflow-y:auto"></div>');
    const foot = h('<div style="background:var(--surface);border-top:2px solid var(--border);padding:10px"></div>');
    wrap.appendChild(main); wrap.appendChild(foot);
    $app.appendChild(wrap);
    async function drawMenu() {
      const d = await rpc("pos_menu_get", {});
      if (!d || d.error) { main.innerHTML = '<p class="muted">Menu se nenačetlo. Zkus to prosím za chvíli znovu.</p>'; return; }
      main.innerHTML = d.categories.map(c => "<h2 class='to-cat' style='--cat:" + (c.color || "#6B5A73") + "'>" + esc(c.name) + "</h2><div class='tiles'>" +
        d.products.filter(p => p.category_id === c.id).map(p => {
          const q = cart.filter(i => i.product_id === p.id).reduce((a, i) => a + i.qty, 0);
          return '<button class="' + tileCls(p) + '" style="--cat:' + (c.color || "#6B5A73") + '" data-p="' + p.id + '"><span class="pic">' + tilePic(p) + "</span>" +
            (q ? '<span class="qty">' + q + "</span>" : "") + '<span class="nm">' + esc(p.name) + '</span><span class="pr">' + fmt(p.price_hal) + '</span><span class="plus">+</span></button>';
        }).join("") + "</div>").join("");
      main.querySelectorAll("[data-p]").forEach(x => x.onclick = () => {
        const ex = cart.find(i => i.product_id === x.dataset.p);
        if (ex) ex.qty++; else cart.push({ product_id: x.dataset.p, qty: 1 });
        drawMenu(); drawFoot(d);
      });
      drawFoot(d);
    }
    function drawFoot(d) {
      const total = cart.reduce((a, i) => { const p = (d.products || []).find(x => x.id === i.product_id); return a + (p ? p.price_hal * i.qty : 0); }, 0);
      foot.innerHTML =
        (myStatus ? '<div class="alert" style="margin-bottom:8px">Stav vaší objednávky: <b>' + ({ new: "odeslaná — čeká na přijetí", accepted: "přijatá obsluhou", preparing: "připravuje se", ready: "hotovo — neseme vám ji", done: "doneseno. Dobrou chuť!", rejected: "bohužel odmítnutá" })[myStatus] + "</b></div>" : "") +
        '<div class="rowflex" style="justify-content:space-between"><b style="font-size:1.15rem">Váš výběr: ' + fmt(total) + '</b><span class="muted small">Platí se u obsluhy v rámci účtu stolu.</span></div>' +
        '<input class="in" id="to-note" placeholder="Přání pro obsluhu (nepovinné)" style="margin:8px 0">' +
        '<div class="rowflex"><button class="btn green" id="to-send" style="flex:2;padding:18px;font-size:1.2rem">Odeslat objednávku</button>' +
        '<button class="btn" id="to-call" style="flex:1;padding:18px">🔔 Přivolat obsluhu</button></div>';
      foot.querySelector("#to-send").onclick = async () => {
        if (!cart.length) { toast("Nejdřív si něco vyber z menu.", "err"); return; }
        const note = foot.querySelector("#to-note").value.trim();
        const r = await rpc("pos_order_place", { p_order_token: token, p_items: cart, p_note: note });
        if (r && !r.error && r.ok) {
          myOrderId = r.order_id; myStatus = "new"; cart = [];
          wrap.querySelector("#to-pos").textContent = r.position_name;
          toast("Objednávka odeslaná na bar.", "ok"); drawMenu();
        } else toast(errMsg(r), "err");
      };
      foot.querySelector("#to-call").onclick = async () => {
        const r = await rpc("pos_order_call", { p_order_token: token });
        if (r && !r.error && r.ok) toast("Obsluha je přivolaná.", "ok"); else toast(errMsg(r), "err");
      };
    }
    drawMenu();
    setInterval(async () => {
      if (!myOrderId) return;
      const s = await rpc("pos_order_status", { p_order_id: myOrderId });
      if (s && !s.error && s.status !== myStatus) { myStatus = s.status; const d = await rpc("pos_menu_get", {}); if (d && !d.error) drawFoot(d); }
    }, 5000);
  }

  // ── Start ────────────────────────────────────────────────────────────────
  function boot() {
    if (qs.get("stul")) { renderTableOrder(qs.get("stul")); return; }
    if (qs.get("rezim") === "displej") { renderDisplay(); return; }
    if (qs.get("rezim") === "menu") { renderMenuBoard(); return; }
    if (S.token) {
      refreshBoot().then(r => {
        if (r && !r.error) { renderApp(); B.syncOutbox(); }
        else renderLogin();
      });
    } else renderLogin();
  }
  if ("serviceWorker" in navigator && location.protocol === "https:" && !/appassets/.test(location.host)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  boot();
})();
