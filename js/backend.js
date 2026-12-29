// Pokladna baru Kino Čas — datová vrstva.
// Veškerá komunikace jde přes RPC funkce pos_* na Supabase (PostgREST).
// Offline: prodeje se ukládají do fronty v zařízení (localStorage) a po obnovení
// spojení se samy odešlou — server je idempotentní přes client_uuid, nic se
// neztratí ani nezduplikuje.
window.POSBackend = (function () {
  "use strict";
  let cfg = { url: window.POS_CONFIG.SUPABASE_URL, key: window.POS_CONFIG.SUPABASE_ANON_KEY };
  try {
    const o = JSON.parse(localStorage.getItem("pos_cfg") || "null");
    if (o && o.url && o.key) cfg = o;
  } catch (e) {}
  const restPrefix = cfg.rest_prefix !== undefined ? cfg.rest_prefix : "/rest/v1";
  const base = cfg.url.replace(/\/$/, "") + restPrefix + "/rpc/";
  const headers = {
    "apikey": cfg.key,
    "Authorization": "Bearer " + cfg.key,
    "Content-Type": "application/json"
  };
  let online = navigator.onLine !== false;

  async function rpc(name, args) {
    let r;
    try {
      r = await fetch(base + name, { method: "POST", headers: headers, body: JSON.stringify(args || {}) });
    } catch (e) {
      online = false;
      return { error: "network", message: "Žádné spojení se serverem." };
    }
    online = true;
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) {}
    if (!r.ok) {
      const msg = (data && (data.message || data.hint)) || ("Server vrátil chybu " + r.status);
      return { error: "server", message: msg.replace(/^ERROR:\s*/i, "") };
    }
    if (data && data.error) return { error: "app", message: data.error };
    return data;
  }

  // ── Offline fronta prodejů ────────────────────────────────────────────────
  const QKEY = "pos_outbox";
  function outbox() { try { return JSON.parse(localStorage.getItem(QKEY) || "[]"); } catch (e) { return []; } }
  function saveOutbox(q) { try { localStorage.setItem(QKEY, JSON.stringify(q)); } catch (e) {} }
  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0, v = c === "x" ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
  function queueSale(token, payload) {
    const q = outbox();
    payload.client_uuid = payload.client_uuid || uuid();
    q.push({ token: token, payload: payload, queued_at: Date.now() });
    saveOutbox(q);
    return payload.client_uuid;
  }
  let syncing = false;
  async function syncOutbox() {
    if (syncing || !online) return { sent: 0 };
    syncing = true;
    let sent = 0;
    try {
      let q = outbox();
      while (q.length) {
        const item = q[0];
        const res = await rpc("pos_create_sale", { p_token: item.token, p_payload: item.payload });
        if (res && !res.error && res.ok) {
          q = outbox(); q.shift(); saveOutbox(q); sent++;
        } else { break; }
      }
    } finally { syncing = false; }
    return { sent: sent, pending: outbox().length };
  }
  window.addEventListener("online", function () { online = true; syncOutbox(); });
  window.addEventListener("offline", function () { online = false; });

  return {
    rpc: rpc,
    isOnline: function () { return online; },
    setOnline: function (v) { online = v; },
    queueSale: queueSale,
    syncOutbox: syncOutbox,
    outboxCount: function () { return outbox().length; },
    config: cfg
  };
})();
