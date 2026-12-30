/* ============ Wadai na Wadaiwa — Debtors & Creditors System ============
   Plain HTML/CSS/JS, no build step. Data is stored in Firebase Firestore
   (cloud database) so every device sees the same data in real time.
   Deploy the whole folder to Netlify / GitHub Pages / any static host.
=========================================================================*/

/* ====================================================================
   STEP 1 — PASTE YOUR OWN FIREBASE CONFIG HERE.
   Get this from: Firebase Console → Project settings → Your apps → Web app
   Everything else in this file already knows what to do with it.
==================================================================== */
const firebaseConfig = {
  apiKey: "AIzaSyCgoZC_HGNZfcDgnyNRd6-rKdpZy1MIIiM",
  authDomain: "shem-rogart-motor-spair-parts.firebaseapp.com",
  projectId: "shem-rogart-motor-spair-parts",
  storageBucket: "shem-rogart-motor-spair-parts.firebasestorage.app",
  messagingSenderId: "94440416659",
  appId: "1:94440416659:web:73df8a204f7b86a016f466",
};

const CONFIG_IS_SET = firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("PASTE_");
let db = null;
let auth = null;
let docRef = null;
if (CONFIG_IS_SET) {
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  try { db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch (e) {}   // kazi inahifadhiwa kwenye kifaa mpaka ifike cloud
  auth = firebase.auth();
  docRef = db.collection("wadai_na_wadaiwa").doc("data");
}

const APP_VERSION = (() => { try { const m = (document.currentScript && document.currentScript.src || "").match(/\?v=(\d+)/); return m ? "v" + m[1] : "v130"; } catch (e) { return "v130"; } })();
let STATE = { posSales: [], entries: [], products: [], stockItems: [], stockMovements: [], sales: [], deliveries: [], settings: { appPassword: null, reportsPassword: "eric1234" } };
let STATE_LOADED = false;
let AUTH_READY = false;
let UI = {
  page: "dashboard",
  search: "",
  expandedOwed: null,
  expandedOwe: null,
  showHistoryOwed: false,
  showHistoryOwe: false,
  formOwed: null,
  formOwe: null,
  receiptEntryId: null,
  authError: null,
  changeMsg: null,
  userMsg: null,
  err: null,
  addChargeTo: null,
  editingChargeId: null,
  financialsUnlocked: false,
  mizigoUnlocked: false,
  mizigoPwError: null,
  finPasswordInput: "",
  finPasswordError: null,
  stockForm: null,
  dispatchForm: null,
  deliveryNoteId: null,
  editingLimitId: null,
  editingProductId: null,
  editingCategoryId: null,
  salesStore: "dukani",
  editingSaleId: null,
  editSaleForm: null,
  showProductTrash: false,
  showSalesReport: false,
  salesReportUnlocked: false,
  saleForm: null,
  saleMsg: null,
  plFrom: "",
  plTo: "",
  editingMovementId: null,
  stockDateFilter: "",
  dispatchDateFilter: "",
  stockSearch: "",
  receivedSearch: "",
  dispatchSearch: "",
  openStockCategories: {},
  openReceivedMonths: {},
  openDispatchMonths: {},
  logoMsg: null,
};
let notifiedKeys = new Set();
let charts = {};

/* ---------- helpers ---------- */
function fmt(n) { return "TSh " + Math.round(n || 0).toLocaleString("en-US"); }
// tarehe ya LEO kwa saa ya kifaa (Tanzania), si UTC — kabla ya saa 3 usiku ilikuwa inatoa tarehe ya jana
function todayStr() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
function getCharges(e) {
  if (e.charges && e.charges.length) return e.charges;
  // legacy entries stored amount/items/note at top level — treat as one charge
  return [{ id: "legacy-" + e.id, date: e.dateCreated, description: e.note || "", amount: e.amount || 0, items: e.items }];
}
function totalAmount(e) { return getCharges(e).reduce((s, c) => s + c.amount, 0); }
function balanceOf(e) { return totalAmount(e) - e.payments.reduce((s, p) => s + p.amount, 0); }
function migrateToCharges(e) {
  if (e.charges) return e;
  return { ...e, charges: getCharges(e) };
}
/* Names are compared loosely: "Ngira", "ngira ", "NGIRA" and "Ngira." are the same person. */
function accName(n) { return (n || "").toLowerCase().replace(/[.,'"`]/g, "").replace(/\s+/g, " ").trim(); }
// Finds the person's account — an open one first, otherwise a closed one in History.
function findExistingAccount(kind, name) {
  const n = accName(name);
  if (!n) return null;
  return STATE.entries.find((e) => e.kind === kind && !e.archived && accName(e.name) === n)
    || STATE.entries.find((e) => e.kind === kind && e.archived && accName(e.name) === n)
    || null;
}
// Groups of open accounts that share the same name (created before, or by mistake).
function duplicateGroups(kind) {
  const groups = {};
  STATE.entries.filter((e) => e.kind === kind && !e.archived).forEach((e) => {
    const k = accName(e.name);
    (groups[k] = groups[k] || []).push(e);
  });
  return Object.entries(groups).filter(([, list]) => list.length > 1);
}
// Puts all of one person's accounts into a single account: every charge and payment kept.
function mergeAccounts(kind, key) {
  const list = STATE.entries.filter((e) => e.kind === kind && !e.archived && accName(e.name) === key);
  if (list.length < 2) return;
  const sorted = [...list].sort((a, b) => (a.dateCreated < b.dateCreated ? -1 : 1));
  const main = migrateToCharges(sorted[0]);
  const totalBal = list.reduce((s, e) => s + balanceOf(e), 0);
  if (!confirm(`Unganisha accounts ${list.length} za "${main.name}" kuwa account MOJA?\n\nHesabu zote (madeni na malipo) zitabaki — hakuna kinachofutika.\nBalance ya jumla: ${fmt(totalBal)}`)) return;
  const charges = [], payments = [];
  sorted.forEach((e) => {
    migrateToCharges(e).charges.forEach((c) => charges.push(c));
    (e.payments || []).forEach((p) => payments.push(p));
  });
  charges.sort((a, b) => ((a.date || "") < (b.date || "") ? -1 : 1));
  payments.sort((a, b) => ((a.date || "") < (b.date || "") ? -1 : 1));
  const dues = sorted.map((e) => e.dueDate).filter(Boolean).sort();
  const merged = {
    ...main,
    charges, payments,
    phone: sorted.map((e) => (e.phone || "").trim()).find(Boolean) || "",
    dueDate: dues[0] || null,
  };
  const removeIds = new Set(sorted.slice(1).map((e) => e.id));
  STATE.entries = STATE.entries.filter((e) => !removeIds.has(e.id)).map((e) => (e.id === main.id ? merged : e));
  saveEntries();
  UI[kind === "owed_to_me" ? "expandedOwed" : "expandedOwe"] = main.id;
  rerender();
}
function mergeAllDuplicates(kind) {
  const groups = duplicateGroups(kind);
  if (!groups.length) return;
  if (!confirm(`Unganisha majina ${groups.length} yanayojirudia? Kila mtu atabaki na account moja yenye hesabu zake zote.`)) return;
  const realConfirm = window.confirm;
  window.confirm = () => true; // already confirmed once for all
  try { groups.forEach(([key]) => mergeAccounts(kind, key)); } finally { window.confirm = realConfirm; }
}
function dueStatus(e) {
  const bal = balanceOf(e);
  if (bal <= 0 || !e.dueDate) return null;
  const t = todayStr();
  if (e.dueDate < t) return "overdue";
  if (e.dueDate === t) return "today";
  return null;
}
function lineTotalOf(row, mode) {
  const price = Number(row.price || 0);
  const qty = Number(row.qty || 0);
  if (mode === "percent") {
    const pct = Number(row.discountPercent || 0);
    return price * (1 - pct / 100) * qty;
  }
  return Number(row.discountPrice || row.price || 0) * qty;
}
function uid() { return "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36); }
function sanitizeNum(v) { return v.replace(/[^0-9.]/g, ""); }
function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;"); }

// jina ndani ya onclick='…': alama ' na \\ zisivunje kitufe
function jsArg(s) { return esc(String(s == null ? "" : s).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\r?\n/g, " ")); }
function logoSvg(size) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="eelogo" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1677ff"/>
        <stop offset="100%" stop-color="#0b1b30"/>
      </linearGradient>
    </defs>
    <path d="M50 4 L59 14 L73 12 L76 26 L90 31 L86 45 L96 55 L86 65 L90 79 L76 84 L73 98 L59 96 L50 106 L41 96 L27 98 L24 84 L10 79 L14 65 L4 55 L14 45 L10 31 L24 26 L27 12 L41 14 Z"
      transform="scale(0.9) translate(5,-3)" fill="url(#eelogo)"/>
    <circle cx="50" cy="50" r="33" fill="#0d2038"/>
    <text x="50" y="59" font-family="Georgia, serif" font-size="30" font-weight="700" fill="#fff" text-anchor="middle">EE</text>
  </svg>`;
}
function companyLogo(size) {
  if (STATE.settings && STATE.settings.logoBase64) {
    return `<img src="${STATE.settings.logoBase64}" style="width:${size}px;height:${size}px;object-fit:contain;border-radius:${Math.round(size * 0.2)}px">`;
  }
  return logoSvg(size);
}
function handleLogoUpload(input) {
  const file = input.files && input.files[0];
  if (!file) return;
  if (file.size > 700000) { UI.logoMsg = { ok: false, text: "Please choose an image smaller than 700KB." }; return rerender(); }
  const reader = new FileReader();
  reader.onload = () => {
    STATE.settings.logoBase64 = reader.result;
    saveSettings();
    UI.logoMsg = { ok: true, text: "Logo updated." };
    rerender();
  };
  reader.readAsDataURL(file);
}
function removeLogo() {
  STATE.settings.logoBase64 = null;
  saveSettings();
  UI.logoMsg = { ok: true, text: "Removed — using default logo." };
  rerender();
}

/* =====================================================================
   CLOUD STORAGE — split into several documents so the 1 MB per-document
   limit of Firestore is never reached. Each list (entries, products, stock…)
   is saved in its own document(s) named like "products__0", "products__1"…
   A big list is automatically cut into parts of ~550 KB.
   If the database rules don't allow this yet, the app falls back to the old
   single "data" document and says so in Settings → Sync Check.
   ===================================================================== */
const SPLIT_FIELDS = ["entries", "products", "stockItems", "stockMovements", "sales", "deliveries"];
const PART_LIMIT = 550000;          // characters per part (Firestore hard limit is ~1,000,000 bytes)
let STORAGE_MODE = "split";         // "split" or "legacy"
let colRef = null;
let KNOWN_PARTS = {};               // field -> how many part-documents exist in the cloud
let LEGACY_FIELDS = {};             // field -> still stored inside the old "data" document
let STORAGE_INFO = { parts: 0, biggestKB: 0 };

function loadState() {
  if (!CONFIG_IS_SET) return;
  // Sign in anonymously in the background — invisible to the user — purely so
  // Firestore's security rules can require "someone went through our app" and
  // block raw outside access. The real gate the user sees is the app password below.
  // A device that was "activated" with the business email stays signed in.
  // Otherwise we fall back to the old anonymous sign-in (works until the
  // database rules are locked to the business email).
  auth.onAuthStateChanged((u) => {
    if (!u) {
      auth.signInAnonymously().catch(() => {
        UI.err = "Could not connect to the cloud database. Check your internet connection.";
        AUTH_READY = true;
        rerender();
      });
      return;
    }
    AUTH_READY = true;
    if (!docRef._unsub) {
      colRef = db.collection("wadai_na_wadaiwa");
      docRef._unsub = startSplitListener();
    }
    rerender();
  });
}
function afterCloudUpdate() {
  const wasLoaded = STATE_LOADED;
  STATE_LOADED = true;
  if (wasLoaded) checkAlertsForNotification();
  if (!wasLoaded) { rerender(); return; }
  // v128: mabadiliko mengi ya cloud yakifika kwa mfululizo → chora mara MOJA tu
  clearTimeout(afterCloudUpdate._t);
  afterCloudUpdate._t = setTimeout(rerender, EE_LITE ? 400 : 150);
}
/* ---------- ONE-TIME: clear the product list (owner's request, 2026-10-15) ----------
   Runs once, on the first device that loads fresh data from the server; a flag in
   settings stops it from running again anywhere. Stock, sales and debts are untouched.
   The new product list is loaded afterwards with "Import Full Parts List". */
const PRODUCT_RESET_ID = "2026-10-15";
function oneTimeProductReset() {
  if (!STATE.settings || STATE.settings.productResetId === PRODUCT_RESET_ID) return;
  if (Date.now() > Date.parse("2026-10-25")) return;          // safety: only during this changeover
  if (oneTimeProductReset.busy) return;
  oneTimeProductReset.busy = true;
  STATE.products = [];
  const done = saveField("products");                          // products first, the flag only after they are gone
  Promise.resolve(done).then(() => { STATE.settings.productResetId = PRODUCT_RESET_ID; saveSettings(); oneTimeProductReset.busy = false; });
}
/* ---------- ONE-TIME: clear all stock, Dukani + Godown (owner's request, 2026-10-15) ----------
   Removes stock items and their in/out history. Debts, sales and settings are untouched. */
const STOCK_RESET_ID = "2026-10-15-stock";
function oneTimeStockReset() {
  if (!STATE.settings || STATE.settings.stockResetId === STOCK_RESET_ID || oneTimeStockReset.busy) return;
  if (Date.now() > Date.parse("2026-10-25")) return;          // safety: only during this changeover
  oneTimeStockReset.busy = true;
  STATE.stockItems = []; STATE.stockMovements = [];
  invalidateStock();
  // both lists in ONE batch, so the listener can't reload one of them in between
  const batch = db.batch();
  ["stockItems", "stockMovements"].forEach((f) => {
    if (STORAGE_MODE === "legacy" || !colRef) { batch.set(docRef, { [f]: [] }, { merge: true }); return; }
    batch.set(colRef.doc(f + "__0"), { part: 0, of: 1, items: [] });
    for (let i = 1; i < (KNOWN_PARTS[f] || 0); i++) batch.delete(colRef.doc(f + "__" + i));
    if (LEGACY_FIELDS[f]) batch.set(docRef, { [f]: firebase.firestore.FieldValue.delete() }, { merge: true });
    KNOWN_PARTS[f] = 1; LEGACY_FIELDS[f] = false;
  });
  batch.commit().then(() => { STATE.settings.stockResetId = STOCK_RESET_ID; saveSettings(); oneTimeStockReset.busy = false; onSaveSuccess(); }).catch((e) => { oneTimeStockReset.busy = false; onSaveError(e); });
}
/* ---------- ONE-TIME: Godown yote iwe 0 (ombi la Eric, 2026-12-07) ----------
   Kila bidhaa ya Godown yenye idadi isiyo 0 inapata rekodi ya marekebisho iliyofichwa (hidden),
   hivyo stock inakuwa 0. Bidhaa zinabaki Products na kwenye orodha ya Godown (zenye 0).
   Dukani, mauzo, madeni na historia ya mzigo uliopokelewa HAVIGUSWI.
   id za rekodi ni "g0reset_<itemId>" → hata vifaa viwili vikiendesha kwa wakati mmoja, hakuna kurudia. */
const GODOWN_ZERO_ID = "2026-12-07-godown0";
function oneTimeGodownZero() {
  if (!STATE.settings || STATE.settings.godownZeroId === GODOWN_ZERO_ID || oneTimeGodownZero.busy) return;
  if (Date.now() > Date.parse("2026-12-15")) return;          // usalama: wiki hii tu
  oneTimeGodownZero.busy = true;
  const done = new Set(STATE.stockMovements.map((m) => m.id));
  const date = todayStr(); let n = 0;
  storeItems("godown").forEach((it) => {
    const id = "g0reset_" + it.id;
    if (done.has(id)) return;
    const q = qtyOf(it.id);
    if (!q) return;
    STATE.stockMovements.push({ id, itemId: it.id, type: q > 0 ? "out" : "in", qty: Math.abs(q), date, hidden: true, note: "Godown reset → 0 (2026-12-07)" });
    n++;
  });
  invalidateStock();
  Promise.resolve(n ? saveAtomic(["stockMovements"]) : null)
    .then(() => { STATE.settings.godownZeroId = GODOWN_ZERO_ID; saveSettings(); oneTimeGodownZero.busy = false; rerender(); })
    .catch((e) => { oneTimeGodownZero.busy = false; onSaveError(e); });
}
/* ---------- ONE-TIME: futa Godown MAZIMA (ombi la Eric, 2026-12-07, v73) ----------
   Bidhaa zote za Godown na idadi zake zinaondoka Godown kabisa — Godown inabaki tupu.
   Products, Dukani, mauzo, madeni HAVIGUSWI. Mizigo ya zamani ya Godown inawekwa archived na
   itemId yake inaondolewa (= "ilifutwa makusudi"), ili ukaguzi usijaribu kuirudisha.
   Mzigo mpya utakaopokelewa Godown baadaye unafanya kazi kama kawaida. */
const GODOWN_WIPE_ID = "2026-12-07-godown-wipe";
function oneTimeGodownWipe() {
  if (!STATE.settings || STATE.settings.godownWipeId === GODOWN_WIPE_ID || oneTimeGodownWipe.busy) return;
  if (Date.now() > Date.parse("2026-12-15")) return;          // usalama: wiki hii tu
  oneTimeGodownWipe.busy = true;
  const gIds = new Set(storeItems("godown").map((it) => it.id));
  STATE.stockItems = STATE.stockItems.filter((it) => !gIds.has(it.id));
  STATE.stockMovements = STATE.stockMovements.filter((m) => !gIds.has(m.itemId));
  STATE.deliveries = (STATE.deliveries || []).map((d) => ((d.store || "dukani") === "godown" || (d.rows || []).some((r) => gIds.has(r.itemId)))
    ? { ...d, archived: true, archivedDate: d.archivedDate || todayStr(), rows: (d.rows || []).map((r) => (gIds.has(r.itemId) || (d.store || "dukani") === "godown" ? { ...r, itemId: "", movementId: "" } : r)) }
    : d);
  invalidateStock(); invalidateLookups();
  Promise.resolve(saveAtomic(["stockItems", "stockMovements", "deliveries"]))
    .then(() => { STATE.settings.godownWipeId = GODOWN_WIPE_ID; STATE.settings.godownZeroId = GODOWN_ZERO_ID; saveSettings(); oneTimeGodownWipe.busy = false; rerender(); })
    .catch((e) => { oneTimeGodownWipe.busy = false; onSaveError(e); });
}
/* ---------- ONE-TIME: load the new price list (owner's request, 2026-10-15) ----------
   Runs once after the old list was cleared; names already present are skipped. */
const PRODUCT_IMPORT_ID = "2026-10-15-shem";
function oneTimeProductImport() {
  if (!STATE.settings || STATE.settings.productResetId !== PRODUCT_RESET_ID || STATE.settings.productImportId === PRODUCT_IMPORT_ID || oneTimeProductImport.busy) return;
  if (oneTimeProductReset.busy || Date.now() > Date.parse("2026-10-25")) return;
  oneTimeProductImport.busy = true;
  const have = new Set(STATE.products.filter((p) => !p.deleted).map((p) => p.name.toLowerCase()));
  BULK_PRODUCTS.forEach((it) => { if (!have.has(it.name.toLowerCase())) { STATE.products.push({ id: uid(), name: it.name, price: it.price, buyPrice: it.buyPrice }); have.add(it.name.toLowerCase()); } });
  Promise.resolve(saveProducts()).then(() => { STATE.settings.productImportId = PRODUCT_IMPORT_ID; saveSettings(); oneTimeProductImport.busy = false; });
}
/* Nakala ya hati zote kwenye kumbukumbu: kila badiliko linasoma hati zilizobadilika TU (si zote — picha
   na sehemu kubwa zilikuwa zinasomwa upya kila mauzo, mfumo ukawa mzito kwenye tablet). */
const _DOCS = {}, _DOC_KB = {};

/* ---------- ⚡ LIVE SYNC — data zifike kwenye vifaa vyote papo hapo ----------
   Firestore inatuma kila badiliko kwa vifaa vyote vilivyo wazi. Mlinzi huyu anahakikisha
   kifaa HAKIKOSI mabadiliko ya wengine: app ikirudi kwenye skrini (baada ya >20s), internet
   ikirudi, au kifaa kikikatika na cloud >20s wakati internet ipo → anaunganisha upya
   (Firestore inachukua mabadiliko yaliyokosekana tu, si data zote). */
const LIVE = (function () {
  let cacheSince = 0, hiddenAt = 0, busy = false, lastTry = 0, tries = 0;
  function mark(meta) {
    if (!meta) return;
    if (meta.fromCache) { if (!cacheSince) cacheSince = Date.now(); } else { cacheSince = 0; tries = 0; }
  }
  function reconnect() {
    if (busy || navigator.onLine === false || !db) return;
    busy = true; lastTry = Date.now(); tries++;
    db.disableNetwork().catch(() => {}).then(() => db.enableNetwork()).catch(() => {}).then(() => { busy = false; });
  }
  setInterval(() => {
    if (document.hidden || navigator.onLine === false) return;
    const wait = 30000 * Math.min(tries + 1, 6);          // 30s, 60s ... mpaka dakika 3 kati ya majaribio
    if (Date.now() - lastTry < wait) return;
    const stuckOffline = cacheSince && Date.now() - cacheSince > 20000;   // haijaunganika na cloud >20s
    // (data zinazokwama KUTUMWA zinashughulikiwa na mtandao.js)
    if (stuckOffline) reconnect();
  }, 10000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 20000) reconnect();   // app imerudi kwenye skrini → chukua mabadiliko mapya mara moja
  });
  window.addEventListener("online", () => setTimeout(reconnect, 500));
  return { mark, reconnect, since: () => cacheSince };
})();

function startSplitListener() {
  return colRef.onSnapshot({ includeMetadataChanges: true }, (snap) => {
    LIVE.mark(snap.metadata);
    const changes = typeof snap.docChanges === "function" ? snap.docChanges() : null;
    if (changes && Object.keys(_DOCS).length) {
      changes.forEach((c) => { const id = c.doc.id; if (c.type === "removed") { delete _DOCS[id]; delete _DOC_KB[id]; } else { _DOCS[id] = c.doc.data(); _DOC_KB[id] = -1; } });
    }
    // usalama: nakala ikitofautiana na idadi ya hati halisi, soma zote upya
    if (!changes || Object.keys(_DOCS).length !== snap.size) {
      Object.keys(_DOCS).forEach((k) => { delete _DOCS[k]; delete _DOC_KB[k]; });
      snap.forEach((d) => { _DOCS[d.id] = d.data(); _DOC_KB[d.id] = -1; });
    }
    // v128: badiliko la hali tu (cache→cloud, "inahifadhi"→"imefika") bila data mpya → usijenge wala kuchora upya kila kitu
    if (changes && !changes.length && STATE_LOADED && Object.keys(_DOCS).length === snap.size) {
      UI.sync = { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites, at: new Date() };
      if (!snap.metadata.fromCache && !window.__mergeFlushed) { window.__mergeFlushed = true; mergeFlush(); }
      paintSyncOnly();
      return;
    }
    DEV.load(_DOCS);
    // badiliko la "vifaa" tu (kila dakika 3) → usijenge data zote upya
    if (changes && changes.length && changes.every((c) => c.doc.id.startsWith("dev_")) && STATE_LOADED) {
      UI.sync = { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites, at: new Date() };
      if (UI.page === "settings") rerender();
      return;
    }
    if (chgIncremental(changes)) {
      UI.sync = { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites, at: new Date() };
      return;
    }
    const docs = _DOCS;
    const main = docs.data || {};
    const result = { settings: main.settings };
    let parts = 0, biggest = 0;
    SPLIT_FIELDS.forEach((f) => {
      const mine = Object.keys(docs).filter((id) => id.startsWith(f + "__")).map((id) => docs[id]).sort((x, y) => x.part - y.part);
      KNOWN_PARTS[f] = mine.length;
      LEGACY_FIELDS[f] = Array.isArray(main[f]);
      if (mine.length) {
        const n = mine[0].of;
        result[f] = [].concat(...mine.filter((p) => p.of === n).map((p) => p.items || []));
        // Records written by a device still running an OLD version land in the
        // old document — rescue anything new from there so nothing is lost.
        if (LEGACY_FIELDS[f]) {
          const ids = new Set(result[f].map((x) => x && x.id));
          main[f].forEach((x) => { if (x && x.id && !ids.has(x.id)) result[f].push(x); });
        }
      } else {
        result[f] = main[f] || [];
      }
    });
    Object.keys(docs).forEach((id) => { parts++; if (_DOC_KB[id] == null || _DOC_KB[id] < 0) _DOC_KB[id] = id.startsWith("pimg_") ? 0 : JSON.stringify(docs[id]).length; biggest = Math.max(biggest, _DOC_KB[id]); });
    STORAGE_INFO = { parts, biggestKB: Math.round(biggest / 1024) };
    // Sales made in the separate POS app (one document each) — they reduce stock here too.
    STATE.posSales = Object.keys(docs).filter((id) => id.startsWith("possale_")).map((id) => docs[id]);
    STATE.posExpenses = Object.keys(docs).filter((id) => id.startsWith("posexp_")).map((id) => docs[id]);
    STATE.posWholePrices = (docs.pos_settings && docs.pos_settings.wholePrices) || {};
    STATE.images = {}; Object.keys(docs).forEach((id) => { const d = docs[id]; if (id.startsWith("pimg_") && d && d.data) STATE.images[d.key || String(d.name || "").trim().toLowerCase()] = d.data; });
    UI.sync = { fromCache: snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites, at: new Date() };
    chgOverlay(docs, result);                                  // v135: ujumbe mdogo (mauzo/stock) juu ya orodha kubwa
    SPLIT_FIELDS.forEach((f) => mergeSetBase(f, result[f]));   // cloud ilivyo sasa = msingi wa kulinganisha mabadiliko
    mergeOverlayPending(result);                              // mabadiliko ya kifaa hiki yasiyofika bado yabaki kwenye skrini
    applyCloudData(result);
    afterCloudUpdate();
    if (!snap.metadata.fromCache && !window.__mergeFlushed) { window.__mergeFlushed = true; mergeFlush(); }
    // Move anything still in the old single document into its own part-documents.
    if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
      SPLIT_FIELDS.filter((f) => LEGACY_FIELDS[f]).forEach((f) => saveField(f));
      oneTimeProductReset();
      oneTimeStockReset();
      oneTimeGodownWipe();
      oneTimeProductImport();
      oneTimePurgeOldRemoved();
      setTimeout(autoRestoreLostSales, 1500);
    }
  }, (err) => {
    // Rules don't allow reading the whole collection yet → keep working the old way.
    STORAGE_MODE = "legacy";
    UI.storageNote = err && err.code === "permission-denied"
      ? "Your Firestore rules only allow the single 'data' document."
      : "Could not use split storage: " + (err && err.message ? err.message : "unknown error");
    docRef._unsub = startLegacyListener();
  });
}
function startLegacyListener() {
  return docRef.onSnapshot({ includeMetadataChanges: true }, (doc) => {
    LIVE.mark(doc.metadata);
    UI.sync = { fromCache: doc.metadata.fromCache, pending: doc.metadata.hasPendingWrites, at: new Date() };
    const data = doc.exists ? doc.data() : {};
    STORAGE_INFO = { parts: 1, biggestKB: Math.round(JSON.stringify(data).length / 1024) };
    applyCloudData(data);
    afterCloudUpdate();
  }, () => {
    // Database is locked to the business account and this device isn't activated yet.
    UI.needDeviceLogin = true;
    STATE_LOADED = true;
    rerender();
  });
}

/* ---------- 🔐 Device activation (business email login) ---------- */
function isSecuredDevice() { const u = auth && auth.currentUser; return !!(u && !u.isAnonymous); }
function renderDeviceLogin() {
  const f = UI.devLogin || (UI.devLogin = { email: "", pw: "", msg: "" });
  return `<div class="login-wrap"><div class="login-card">
    <div style="font-size:34px">🔐</div>
    <h2 style="margin:0">Washa kifaa hiki</h2>
    <p style="font-size:12.5px;color:#6b7280;margin:0">Database ya E.E.MSANGO imelindwa. Ingia mara moja kwa email ya biashara, na kifaa hiki kitakumbukwa.</p>
    <input id="dl-email" class="field" type="email" autocomplete="username" placeholder="Email ya biashara" value="${esc(f.email)}" oninput="UI.devLogin.email=this.value">
    <input id="dl-pw" class="field" type="password" autocomplete="current-password" placeholder="Password" onkeydown="if(event.key==='Enter')activateDevice()" oninput="UI.devLogin.pw=this.value">
    ${f.msg ? `<p class="settings-msg ${f.ok ? "ok" : "err"}">${esc(f.msg)}</p>` : ""}
    <button class="btn btn-primary" onclick="activateDevice()">Washa kifaa</button>
  </div></div>`;
}
function activateDevice() {
  const f = UI.devLogin || (UI.devLogin = { email: "", pw: "" });
  if (!f.email.trim() || !f.pw) { f.msg = "Andika email na password."; f.ok = false; return rerender(); }
  f.msg = "Inaingia…"; f.ok = true; rerender();
  auth.signInWithEmailAndPassword(f.email.trim(), f.pw).then(() => {
    f.msg = "✅ Kifaa kimewashwa. Inapakia upya…"; f.ok = true; rerender();
    setTimeout(() => location.reload(), 800);
  }).catch((e) => {
    const c = e && e.code || "";
    f.msg = c.includes("operation-not-allowed") ? "Email/Password haijawashwa kwenye Firebase (Authentication → Sign-in method)."
      : c.includes("wrong-password") || c.includes("invalid-credential") || c.includes("user-not-found") || c.includes("invalid-login") ? "Email au password si sahihi."
      : c.includes("network") ? "Hakuna mtandao." : "Imeshindikana: " + (e && e.message ? e.message : c);
    f.ok = false; rerender();
  });
}
function deactivateDevice() {
  if (!confirm("Toa kifaa hiki kwenye akaunti ya biashara? Utahitaji kukiwasha tena kwa email na password.")) return;
  auth.signOut().then(() => location.reload());
}
function securityRules(email) {
  return `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /wadai_na_wadaiwa/{docId} {
      allow read, write: if request.auth != null
        && request.auth.token.email == "${email || "EMAIL-YAKO@gmail.com"}";
    }
  }
}`;
}
function renderSecurityPanel() {
  const u = auth && auth.currentUser;
  const secured = isSecuredDevice();
  const f = UI.devLogin || (UI.devLogin = { email: "", pw: "", msg: "" });
  return `
  <div class="panel settings-panel" style="margin-top:16px">
    <h3>🔐 Ulinzi wa Database</h3>
    <p style="font-size:12.5px">Kifaa hiki: <strong>${secured ? "✅ Kimewashwa kwa " + esc(u.email) : "⚠️ Kinatumia njia ya zamani (anonymous) — ulinzi dhaifu"}</strong></p>
    ${secured ? `<button class="btn btn-ghost" onclick="deactivateDevice()">Toa kifaa hiki</button>
      <p style="font-size:12px;color:#6b7280;margin-top:10px">Ukishawasha VIFAA VYOTE (simu, computer, na POS kwenye kila kimoja), weka rules hizi kwenye Firebase Console → Firestore Database → Rules → Publish:</p>
      <pre style="font-size:11px;background:var(--paper-alt);padding:8px;border-radius:6px;overflow-x:auto">${esc(securityRules(u.email))}</pre>`
    : `<ol style="font-size:12px;color:#6b7280;padding-left:18px;margin:6px 0">
        <li>Firebase Console → <b>Authentication → Sign-in method</b> → washa <b>Email/Password</b></li>
        <li><b>Authentication → Users → Add user</b>: email ya biashara + password imara</li>
        <li>Andika email na password hapa chini → <b>Washa kifaa hiki</b>. Rudia kwenye kila kifaa (na POS).</li>
        <li>Vifaa vyote vikishawashwa, utaona rules za kuweka hapa.</li>
      </ol>
      <input id="sec-email" class="field" type="email" placeholder="Email ya biashara" value="${esc(f.email)}" oninput="UI.devLogin.email=this.value">
      <input id="sec-pw" class="field" type="password" placeholder="Password" style="margin-top:6px" oninput="UI.devLogin.pw=this.value">
      ${f.msg ? `<p class="settings-msg ${f.ok ? "ok" : "err"}">${esc(f.msg)}</p>` : ""}
      <button class="btn btn-primary" style="margin-top:8px" onclick="activateDevice()">Washa kifaa hiki</button>`}
  </div>`;
}
// Cuts a list into parts that each stay well under the 1 MB limit.
function chunkList(list) {
  const chunks = [[]];
  let size = 0;
  list.forEach((item) => {
    const len = JSON.stringify(item).length + 1;
    if (size + len > PART_LIMIT && chunks[chunks.length - 1].length) { chunks.push([]); size = 0; }
    chunks[chunks.length - 1].push(item);
    size += len;
  });
  return chunks;
}
/* =====================================================================
   🔒 KUHIFADHI BILA KUFUTA KAZI YA VIFAA VINGINE
   Zamani kila save iliandika ORODHA NZIMA ya kifaa hiki juu ya cloud. Kifaa chenye nakala ya zamani
   (internet dhaifu, tab iliyoachwa wazi) kilifuta mzigo/mauzo yaliyoingizwa na kifaa kingine — ndiyo
   "vitu vinapotea" na "nimepokea Dukani lakini Sales sivioni".
   Sasa: kifaa kinahifadhi MABADILIKO yake tu (rekodi zilizoongezwa/kubadilishwa/kufutwa), na ndani ya
   transaction kinasoma orodha ya cloud ilivyo SASA, kinaweka mabadiliko hayo juu yake, kisha kinaandika.
   Internet ikikatika, mabadiliko yanakaa kwenye kifaa (localStorage) na kutumwa mtandao ukirudi.
   ===================================================================== */
const MERGE_BASE = {};      // field -> Map(id -> JSON) ya orodha ya cloud ilivyoonekana mara ya mwisho
const MERGE_PENDING = {};   // field -> { ups: {id: rekodi}, dels: {id: true} } yasiyofika cloud bado
const _mergeBusy = {};
/* v134: kila tab ina ufunguo WAKE. Zamani tab zote ziliandika "ee_pending" moja, hivyo tab moja ilifuta
   mauzo ya tab nyingine yasiyofika cloud. Tab ikifungwa, foleni yake inachukuliwa na tab iliyo hai au inayofunguliwa. */
const PEND_KEY = "ee_pending:" + Math.random().toString(36).slice(2);
function anyPending() { return Object.keys(MERGE_PENDING).some((f) => mergeHasPending(f)); }
function pendAdopt(keys, given) {
  const used = [];
  keys.forEach((k) => {
    let d = null; try { d = JSON.parse(given || localStorage.getItem(k) || "null"); } catch (e) {}
    used.push(k);
    if (!d || typeof d !== "object") return;
    Object.keys(d).forEach((f) => {
      const src = d[f]; if (!src || !src.ups || !src.dels) return;
      const p = MERGE_PENDING[f] || (MERGE_PENDING[f] = { ups: {}, dels: {} });
      Object.keys(src.ups).forEach((id) => { if (!p.ups[id] && !p.dels[id]) p.ups[id] = src.ups[id]; });
      Object.keys(src.dels).forEach((id) => { if (!p.ups[id]) p.dels[id] = true; });
    });
  });
  if (mergePersist()) used.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} });   // futa za zamani baada tu ya kuhifadhi nakala
}
function mergePersist() {
  try {
    if (anyPending()) localStorage.setItem(PEND_KEY, JSON.stringify(MERGE_PENDING)); else localStorage.removeItem(PEND_KEY);
    return true;
  } catch (e) {
    setTimeout(() => { try { eeToast("⚠️ Kumbukumbu ya kifaa imejaa — USIFUNGE mfumo mpaka data zifike cloud.", true); } catch (x) {} }, 0);
    return false;
  }
}
try { const ks = Object.keys(localStorage).filter((k) => k.startsWith("ee_pending")); if (ks.length) pendAdopt(ks); } catch (e) {}
window.addEventListener("pagehide", () => {
  if (!anyPending()) return;
  try { localStorage.setItem("ee_pending_o:" + PEND_KEY.slice(11), JSON.stringify(MERGE_PENDING)); localStorage.removeItem(PEND_KEY); } catch (e) {}
});
window.addEventListener("pageshow", (e) => { if (e.persisted) { mergePersist(); mergeFlush(); } });
window.addEventListener("storage", (e) => {
  if (!e.key || !e.key.startsWith("ee_pending_o:") || !e.newValue) return;
  pendAdopt([e.key], e.newValue);
  SPLIT_FIELDS.forEach((f) => { if (mergeHasPending(f)) STATE[f] = mergeApply(STATE[f], MERGE_PENDING[f]); });   // yaonekane hapa pia, vinginevyo save inayofuata ingeyatoa kwenye foleni
  invalidateStock(); mergeFlush(); softRerender();
});
function mergeHasPending(f) { const p = MERGE_PENDING[f]; return !!(p && (Object.keys(p.ups).length || Object.keys(p.dels).length)); }
function mergeSetBase(f, list) { const m = new Map(); (list || []).forEach((x) => { if (x && x.id != null) m.set(String(x.id), JSON.stringify(x)); }); MERGE_BASE[f] = m; }
// orodha ya cloud + mabadiliko ya kifaa hiki yasiyofika bado (ili yasipotee kwenye skrini yakisubiri)
function mergeApply(list, p) {
  if (!p) return list;
  const seen = new Set();
  const out = [];
  (list || []).forEach((x) => {
    const id = x && x.id != null ? String(x.id) : null;
    if (id && p.dels[id]) return;
    if (id && p.ups[id]) { seen.add(id); out.push(p.ups[id]); } else out.push(x);
  });
  Object.keys(p.ups).forEach((id) => { if (!seen.has(id)) out.push(p.ups[id]); });
  return out;
}
function mergeOverlayPending(result) { SPLIT_FIELDS.forEach((f) => { if (mergeHasPending(f)) result[f] = mergeApply(result[f], MERGE_PENDING[f]); }); }
/* 🔒 MKUPUO MMOJA: mabadiliko YOTE yanayosubiri (bidhaa, idadi, products, mzigo…) yanatumwa
   ndani ya transaction MOJA — yote yanafika cloud, au hakuna kinachofika (yanabaki ⏳ na kujaribiwa tena).
   Hakuna tena mzigo uliofika nusu (bidhaa bila idadi, au mzigo bila stock). */
/* ⚡ v135 — UJUMBE MDOGO (chg_*)
   Zamani kila mauzo yalipakua na kupakia upya orodha NZIMA ya mauzo na ya stock. Internet ya kawaida +
   vifaa kadhaa = vinazuiana, vinarudia, data zinachelewa. Sasa kila save ya mauzo/stock/mzigo ni hati moja
   ndogo (chg_...) yenye mabadiliko yake tu: hazizuiani, na kila hati inafika yote au haifiki kabisa.
   Kifaa kimoja, mfumo ukiwa umetulia, kinazikusanya ndani ya orodha kubwa (chgFold).
   entries na products bado zinatumia transaction kwa sababu EE.POS nayo inaziandika. */
const CHG_FIELDS = ["sales", "stockMovements", "stockItems", "deliveries"];
let CHG_ON = true, _flushP = null, _chgRetry = null, _chgSeq = 0, _chgMax = 0;
const _INF = new Map();      // "sehemu|id" -> JSON iliyotumwa inayosubiri uthibitisho ("D" = kufuta)
const _CHG = {};             // id ya hati -> { ts, d }
const CHG_BYTES = 600000;
function chgTs(x) { const t = x && x.ts; return t == null ? null : typeof t === "number" ? t : (t.seconds || 0) * 1e6 + Math.floor((t.nanoseconds || 0) / 1000); }
function chgRead(id, doc) {
  let c = _CHG[id];
  if (!c) { let d = {}; try { d = JSON.parse(doc.j || "{}"); } catch (e) {} c = _CHG[id] = { d }; }
  c.ts = chgTs(doc);         // null = ya kifaa hiki, bado haijathibitishwa -> ndiyo mpya kuliko zote
  return c;
}
function chgSorted(docs) {
  return Object.keys(docs).filter((id) => id.startsWith("chg_")).map((id) => ({ id, c: chgRead(id, docs[id]) }))
    .sort((a, b) => (a.c.ts == null ? Infinity : a.c.ts) - (b.c.ts == null ? Infinity : b.c.ts) || (a.id < b.id ? -1 : 1));
}
// inaunganisha ujumbe kwa mpangilio wa cloud: wa mwisho ndiyo unaobaki
function chgCombine(list) {
  const out = {};
  list.forEach(({ c }) => Object.keys(c.d).forEach((f) => {
    const p = out[f] || (out[f] = { ups: {}, dels: {} }), s = c.d[f];
    Object.keys(s.ups || {}).forEach((id) => { p.ups[id] = s.ups[id]; delete p.dels[id]; });
    Object.keys(s.dels || {}).forEach((id) => { p.dels[id] = true; delete p.ups[id]; });
  }));
  return out;
}
function chgOverlay(docs, result) {
  const list = chgSorted(docs);
  const live = new Set(list.map((x) => x.id)); Object.keys(_CHG).forEach((id) => { if (!live.has(id)) delete _CHG[id]; });
  _chgMax = list.reduce((m, x) => Math.max(m, x.c.ts || 0), 0);
  const p = chgCombine(list);
  Object.keys(p).forEach((f) => { result[f] = mergeApply(result[f] || [], p[f]); });
}
// Ujumbe mpya tu umefika -> ongeza huo tu, bila kujenga upya data zote (tablet dhaifu)
function chgIncremental(changes) {
  if (!changes || !changes.length || !STATE_LOADED) return false;
  const ch = changes.filter((c) => !c.doc.id.startsWith("dev_"));
  if (!ch.length || !ch.every((c) => c.doc.id.startsWith("chg_") && c.type !== "removed")) return false;
  if (!CHG_FIELDS.every((f) => MERGE_BASE[f])) return false;
  const fresh = [];
  for (const c of ch) {
    const id = c.doc.id, known = !!_CHG[id], x = chgRead(id, _DOCS[id]);
    if (x.ts != null && x.ts < _chgMax && !known) { delete _CHG[id]; return false; }   // imechelewa njiani -> jenga upya kwa mpangilio
    if (x.ts != null) _chgMax = Math.max(_chgMax, x.ts);
    if (!known) fresh.push({ id, c: x });
  }
  if (!fresh.length) return true;                              // uthibitisho wa ujumbe tuliokwisha uingiza
  fresh.sort((a, b) => (a.c.ts == null ? Infinity : a.c.ts) - (b.c.ts == null ? Infinity : b.c.ts) || (a.id < b.id ? -1 : 1));
  const p = chgCombine(fresh);
  Object.keys(p).forEach((f) => {
    const base = MERGE_BASE[f]; if (!base) return;
    Object.keys(p[f].ups).forEach((id) => base.set(id, JSON.stringify(p[f].ups[id])));
    Object.keys(p[f].dels).forEach((id) => base.delete(id));
    STATE[f] = mergeApply(STATE[f], p[f]);
    if (mergeHasPending(f)) STATE[f] = mergeApply(STATE[f], MERGE_PENDING[f]);
  });
  invalidateStock(); invalidateLookups();
  afterCloudUpdate();
  return true;
}
function chgFlush() {
  if (!CHG_ON || !colRef || STORAGE_MODE === "legacy") return Promise.resolve();
  const chunks = [{}]; let size = 0, any = false;
  const put = (f, id, js) => {
    if (size + js.length > CHG_BYTES && size) { chunks.push({}); size = 0; }
    const o = chunks[chunks.length - 1], p = o[f] || (o[f] = { ups: {}, dels: {} });
    if (js === "D") p.dels[id] = true; else p.ups[id] = JSON.parse(js);
    size += js.length + 20; any = true; _INF.set(f + "|" + id, js);
  };
  CHG_FIELDS.forEach((f) => {
    const p = MERGE_PENDING[f]; if (!p) return;
    Object.keys(p.ups).forEach((id) => { const js = JSON.stringify(p.ups[id]); if (_INF.get(f + "|" + id) !== js) put(f, id, js); });
    Object.keys(p.dels).forEach((id) => { if (_INF.get(f + "|" + id) !== "D") put(f, id, "D"); });
  });
  if (!any) return Promise.resolve();
  const batch = db.batch(), stamp = Date.now().toString(36).padStart(9, "0");
  chunks.forEach((d) => batch.set(colRef.doc("chg_" + stamp + "_" + String(++_chgSeq).padStart(5, "0") + "_" + Math.random().toString(36).slice(2, 8)),
    { kind: "chg", ts: firebase.firestore.FieldValue.serverTimestamp(), ver: APP_VERSION, j: JSON.stringify(d) }));
  const each = (cb) => chunks.forEach((d) => Object.keys(d).forEach((f) => {
    Object.keys(d[f].ups).forEach((id) => cb(f, id, JSON.stringify(d[f].ups[id])));
    Object.keys(d[f].dels).forEach((id) => cb(f, id, "D"));
  }));
  // msingi unajua mara moja kilichotumwa (save inayofuata ilinganishe na hiki)
  each((f, id, js) => { const b = MERGE_BASE[f]; if (b) { if (js === "D") b.delete(id); else b.set(id, js); } });
  return batch.commit().then(() => {
    let show = false;
    each((f, id, js) => {
      if (_INF.get(f + "|" + id) === js) _INF.delete(f + "|" + id);
      const p = MERGE_PENDING[f]; if (!p) return;
      if (js === "D") delete p.dels[id];
      else if (p.ups[id] && JSON.stringify(p.ups[id]) === js) delete p.ups[id];
      if (f === "sales" || f === "deliveries") show = true;
    });
    mergePersist(); onSaveSuccess();
    if (show) softRerender(50);                                // ⏳ → ✅
  }).catch((err) => {
    each((f, id, js) => { if (_INF.get(f + "|" + id) === js) _INF.delete(f + "|" + id); });
    if (err && err.code === "permission-denied") CHG_ON = false;   // rules haziruhusu hati mpya -> rudi njia ya transaction
    else onSaveError(err);
    clearTimeout(_chgRetry); _chgRetry = setTimeout(() => mergeFlush(), CHG_ON ? 15000 : 100);
  });
}
function mergeFlush() {
  const p = Promise.all([chgFlush(), mergeFlushTx()]);
  _flushP = p; p.then(() => { if (_flushP === p) _flushP = null; });
  return p;
}
/* Kusanya ujumbe mdogo ndani ya orodha kubwa. Transaction moja: orodha mpya + kufuta ujumbe uliokusanywa —
   vyote au hakuna. Vifaa viwili vikijaribu pamoja, wa pili anakuta hati hazipo na anaziruka. */
let _foldP = null, _foldTry = 0;
function chgFold() {
  if (_foldP || !colRef) return _foldP || Promise.resolve();
  const ready = []; let bytes = 0;
  for (const x of chgSorted(_DOCS)) {
    if (x.c.ts == null || ready.length >= 200 || bytes > 3000000) break;
    ready.push(x); bytes += (_DOCS[x.id].j || "").length;
  }
  if (!ready.length) return Promise.resolve();
  _foldP = db.runTransaction(async (tx) => {
    const here = await Promise.all(ready.map((x) => tx.get(colRef.doc(x.id))));
    const list = ready.filter((x, i) => here[i].exists);
    if (!list.length) return;
    const p = chgCombine(list), reads = [];
    for (const f of Object.keys(p)) reads.push(await txReadParts(tx, f));
    reads.forEach((rd) => txWriteParts(tx, rd, mergeApply(rd.server, p[rd.f])));
    list.forEach((x) => tx.delete(colRef.doc(x.id)));
  }).catch(() => {}).then(() => { _foldP = null; });
  return _foldP;
}
setInterval(() => {
  if (!STATE_LOADED || document.hidden || !CHG_ON || STORAGE_MODE === "legacy" || eeOffline() || anyPending() || (UI.sync && UI.sync.fromCache)) return;
  const ids = Object.keys(_DOCS).filter((id) => id.startsWith("chg_"));
  if (!ids.length || Date.now() < _foldTry) return;
  const oldest = ids.reduce((m, id) => Math.min(m, chgTs(_DOCS[id]) || Infinity), Infinity) / 1000;
  const weak = EE_LITE || DEV.quality(DEV.net()) !== "nzuri";   // computer yenye internet nzuri ndiyo inaanza
  if (ids.length < (weak ? 150 : 60) && !(Date.now() - oldest > (weak ? 40 : 12) * 60000)) return;
  _foldTry = Date.now() + 120000;
  setTimeout(() => { if (!anyPending()) chgFold(); }, Math.random() * 45000);   // vifaa visianze kwa sekunde moja
}, 60000);
// soma/andika orodha kubwa ndani ya transaction
async function txReadParts(tx, f) {
  const n = Math.max(KNOWN_PARTS[f] || 0, 1) + 2;
  const refs = []; for (let i = 0; i < n; i++) refs.push(colRef.doc(f + "__" + i));
  const snaps = await Promise.all(refs.map((r) => tx.get(r)));
  // v134: cloud ina sehemu nyingi kuliko kifaa hiki kinavyojua? soma zote — zamani zilizobaki zilipotea
  const max = snaps.reduce((m, s) => Math.max(m, s.exists ? Number(s.data().of) || 0 : 0), 0);
  for (let i = n; i < max; i++) { const ref = colRef.doc(f + "__" + i); refs.push(ref); snaps.push(await tx.get(ref)); }
  const parts = snaps.filter((s) => s.exists).map((s) => s.data()).sort((a, b) => a.part - b.part);
  const of = parts.length ? parts[0].of : 0;
  return { f, refs, snaps, server: parts.length ? [].concat(...parts.filter((p) => p.of === of).map((p) => p.items || [])) : (STATE[f] || []) };
}
function txWriteParts(tx, rd, list) {
  const chunks = chunkList(list);
  chunks.forEach((items, i) => tx.set(colRef.doc(rd.f + "__" + i), { part: i, of: chunks.length, items }));
  for (let i = chunks.length; i < rd.refs.length; i++) if (rd.snaps[i] && rd.snaps[i].exists) tx.delete(rd.refs[i]);
  return chunks.length;
}
let _txP = null, _txAgain = false, _txRetry = null;
function mergeFlushTx() {
  if (_txP) { _txAgain = true; return _txP; }
  const fields = SPLIT_FIELDS.filter((f) => mergeHasPending(f) && !(CHG_ON && CHG_FIELDS.includes(f)));
  if (!fields.length || !colRef) return Promise.resolve();
  const sent = {}, partsOut = {};
  fields.forEach((f) => { sent[f] = JSON.parse(JSON.stringify(MERGE_PENDING[f])); });
  clearTimeout(_txRetry);
  _txP = db.runTransaction(async (tx) => {
    const reads = await Promise.all(fields.map((f) => txReadParts(tx, f)));
    reads.forEach((rd) => { partsOut[rd.f] = txWriteParts(tx, rd, mergeApply(rd.server, sent[rd.f])); });
  }).then(() => {
    let deliveryArrived = false;
    fields.forEach((f) => {
      // ondoa yaliyofika tu (kama rekodi ilibadilishwa tena wakati huu, ibaki ikisubiri)
      const p = MERGE_PENDING[f], s = sent[f];
      if (p) {
        Object.keys(s.ups).forEach((id) => { if (p.ups[id] && JSON.stringify(p.ups[id]) === JSON.stringify(s.ups[id])) delete p.ups[id]; });
        Object.keys(s.dels).forEach((id) => { delete p.dels[id]; });
      }
      /* v134 🔴 CHANZO CHA MAUZO KUPOTEA: hapa msingi uliwekwa orodha NZIMA ya cloud, ikiwemo mauzo ya vifaa vingine
         ambayo kifaa hiki hakijayapokea bado. Save iliyofuata iliona "hayapo hapa" ikadhani yamefutwa, ikayafuta cloud.
         Sasa msingi unaongezwa kile tu kifaa HIKI kimetuma; vya wengine vinaingia vikifika kwenye skrini. */
      const base = MERGE_BASE[f];
      if (base) {
        Object.keys(s.ups).forEach((id) => base.set(id, JSON.stringify(s.ups[id])));
        Object.keys(s.dels).forEach((id) => base.delete(id));
      }
      KNOWN_PARTS[f] = partsOut[f];
      if (f === "deliveries" && Object.keys(s.ups).length) deliveryArrived = true;
    });
    mergePersist();
    onSaveSuccess();
    if (deliveryArrived || (sent.sales && Object.keys(sent.sales.ups).length)) softRerender(50);   // ⏳ → ✅ kwenye mizigo na mauzo
  }).catch((err) => {
    onSaveError(err);
    _txRetry = setTimeout(() => mergeFlushTx(), 15000);   // jaribu tena mtandao ukirudi
  }).finally(() => {
    _txP = null;
    if (_txAgain) { _txAgain = false; mergeFlushTx(); }
  });
  return _txP;
}
// Je, mzigo huu bado haujafika cloud?
function isDeliveryPending(id) { const p = MERGE_PENDING.deliveries; return !!(p && p.ups && p.ups[id]); }
window.addEventListener("online", () => setTimeout(() => mergeFlush(), 1500));

// Weka mabadiliko ya orodha f kwenye foleni (bila kutuma). Inarudisha false kama njia ya "mabadiliko tu" haiwezekani.
function mergeStage(f) {
  if (!docRef || STORAGE_MODE === "legacy" || !colRef) return false;
  const local = STATE[f] || [];
  if (!(MERGE_BASE[f] && !LEGACY_FIELDS[f] && local.every((x) => x && x.id != null))) return false;
  const base = MERGE_BASE[f];
  const p = MERGE_PENDING[f] || (MERGE_PENDING[f] = { ups: {}, dels: {} });
  const here = new Set();
  local.forEach((x) => {
    const id = String(x.id); here.add(id);
    const js = JSON.stringify(x);
    if (base.get(id) === js) { if (p.ups[id] && _INF.get(f + "|" + id) !== js) delete p.ups[id]; }   // imerudi kama cloud
    else if (JSON.stringify(p.ups[id]) !== js) { p.ups[id] = JSON.parse(js); delete p.dels[id]; }
  });
  base.forEach((_, id) => { if (!here.has(id) && !p.dels[id]) { p.dels[id] = true; delete p.ups[id]; } });
  Object.keys(p.ups).forEach((id) => { if (!here.has(id)) delete p.ups[id]; });
  return true;
}
// Mabadiliko ya orodha kadhaa yanatumwa kwa MKUPUO MMOJA (mfano mzigo: bidhaa + idadi + products + mzigo)
function saveAtomic(fields) {
  if (fields.includes("stockMovements")) invalidateStock();
  if (fields.every((f) => mergeStage(f))) { mergePersist(); return mergeFlush(); }
  return Promise.all(fields.map((f) => saveField(f)));   // njia ya zamani (database ya zamani tu)
}
function saveField(f) {
  if (!docRef) return;
  if (f === "stockMovements") invalidateStock();
  if (STORAGE_MODE === "legacy" || !colRef) {
    return docRef.set({ [f]: STATE[f] }, { merge: true }).then(onSaveSuccess).catch(onSaveError);
  }
  // njia mpya: tuma mabadiliko tu. Inatumwa baada ya kazi ya sasa kumaliza, ili save kadhaa
  // zinazofuatana (mfano bidhaa + idadi) ziende pamoja kwenye transaction moja.
  if (mergeStage(f)) {
    if (!mergeHasPending(f)) return Promise.resolve();
    mergePersist();
    return Promise.resolve().then(() => mergeFlush());
  }
  const chunks = chunkList(STATE[f] || []);
  const batch = db.batch();
  chunks.forEach((items, i) => batch.set(colRef.doc(f + "__" + i), { part: i, of: chunks.length, items }));
  for (let i = chunks.length; i < (KNOWN_PARTS[f] || 0); i++) batch.delete(colRef.doc(f + "__" + i));
  if (LEGACY_FIELDS[f]) batch.set(docRef, { [f]: firebase.firestore.FieldValue.delete() }, { merge: true });
  KNOWN_PARTS[f] = chunks.length;
  LEGACY_FIELDS[f] = false;
  return batch.commit().then(onSaveSuccess).catch(onSaveError);
}
// Full copy of everything as a file on this device — keep it somewhere safe.
function downloadBackup() {
  const data = { exportedAt: new Date().toISOString(), version: APP_VERSION };
  SPLIT_FIELDS.forEach((f) => { data[f] = STATE[f]; });
  data.settings = { ...STATE.settings, appPassword: undefined, reportsPassword: undefined };
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "wadai-backup-" + todayStr() + ".json";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function applyCloudData(data) {
  STATE.entries = data.entries || [];
  STATE.products = data.products || [];
  STATE.stockItems = data.stockItems || [];
  STATE.stockMovements = data.stockMovements || [];
  STATE.sales = data.sales || [];
  STATE.deliveries = data.deliveries || [];
  STATE.settings = data.settings || { appPassword: null, reportsPassword: "eric1234" };
}
// Forces a fresh copy straight from the cloud (ignores anything saved on this device).
function reloadFromCloud() {
  if (!docRef) return;
  UI.syncCheckMsg = { ok: true, text: "Loading from cloud…" };
  rerender();
  const getter = STORAGE_MODE === "split" && colRef
    ? colRef.get({ source: "server" }).then((snap) => {
        const docs = {}; snap.forEach((d) => { docs[d.id] = d.data(); });
        const main = docs.data || {};
        const result = { settings: main.settings };
        SPLIT_FIELDS.forEach((f) => {
          const mine = Object.keys(docs).filter((id) => id.startsWith(f + "__")).map((id) => docs[id]).sort((x, y) => x.part - y.part);
          result[f] = mine.length ? [].concat(...mine.map((p) => p.items || [])) : (main[f] || []);
        });
        chgOverlay(docs, result);
        return result;
      })
    : docRef.get({ source: "server" }).then((doc) => (doc.exists ? doc.data() : {}));
  getter.then((data) => {
    if (STORAGE_MODE === "split") { SPLIT_FIELDS.forEach((f) => mergeSetBase(f, data[f])); mergeOverlayPending(data); }   // kazi isiyofika cloud bado isipotee kwenye skrini
    applyCloudData(data);
    UI.sync = { fromCache: false, pending: false, at: new Date() };
    UI.syncCheckMsg = { ok: true, text: "✅ Fresh data loaded from the cloud." };
    rerender();
  }).catch((e) => {
    UI.syncCheckMsg = { ok: false, text: "❌ Could not reach the cloud: " + (e && e.message ? e.message : "no internet") };
    rerender();
  });
}
function toggleTheme() {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem("ee_theme", next); } catch (e) {}
  rerender();
}
/* ---------- v128: HALI NYEPESI (tablet/simu dhaifu) ----------
   Inajiwasha yenyewe kwenye kifaa chenye nguvu ndogo. Inazima vivuli, michoro ya kusogea
   na kazi za pembeni zisizo za lazima. Inaweza kuwashwa/kuzimwa kwenye Settings. */
const EE_LITE = (() => {
  try { const v = localStorage.getItem("ee_lite"); if (v === "1") return true; if (v === "0") return false; } catch (e) {}
  const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  return cores <= 4 || mem <= 3 || /Android(?!.*Mobile)|Tablet|iPad/i.test(navigator.userAgent);
})();
(function applyLite() {
  if (!EE_LITE) return;
  if (!document.body) return setTimeout(applyLite, 50);
  document.body.classList.add("lite");
  const st = document.createElement("style");
  st.textContent = "body.lite *,body.lite *::before,body.lite *::after{transition:none!important;animation:none!important;box-shadow:none!important;text-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;filter:none!important;scroll-behavior:auto!important}body.lite .panel,body.lite .card{contain:content}";
  document.head.appendChild(st);
})();
function setLiteMode(on) { try { localStorage.setItem("ee_lite", on ? "1" : "0"); } catch (e) {} try { window.__rasimuSave && window.__rasimuSave(); } catch (e) {} try { sessionStorage.setItem("ee_rasimu_auto", "1"); } catch (e) {} window.__eeReloading = true; location.reload(); }
function paintSyncOnly() {
  const b = document.querySelector('button.logout-btn[title^="Sync status"]');
  if (b) { const t = document.createElement("div"); t.innerHTML = syncPill(); if (b.outerHTML !== t.firstElementChild.outerHTML) b.replaceWith(t.firstElementChild); }
  if (UI.page === "settings") softRerender(300);
}
function syncPill() {
  const s = UI.sync;
  let dot = "🟢", txt = "Live";
  if (!s) { dot = "⚪"; txt = "Connecting"; }
  else if (s.pending) { dot = "🟡"; txt = "Saving…"; }
  else if (s.fromCache) { dot = "🔴"; txt = "Offline"; }
  return `<button class="logout-btn" title="Sync status — tap for details" onclick="setPage('settings')" style="white-space:nowrap">${dot} ${txt} · ${APP_VERSION}</button>`;
}
function onSaveError(err) {
  UI.err = "⚠️ Could not sync to the cloud — check your internet connection and try again. Your last change may not be saved on other devices yet.";
  UI.syncOk = false;
  rerender();
}
function onSaveSuccess() {
  if (UI.syncOk === false) { UI.syncOk = true; UI.err = null; rerender(); }
}
function saveEntries() { saveField("entries"); }
function saveProducts() { return saveField("products"); }
function saveStockItems() { saveField("stockItems"); }
function saveStockMovements() { invalidateStock(); saveField("stockMovements"); }
function saveSales() { saveField("sales"); }
function saveDeliveries() { saveField("deliveries"); }
function saveSettings() { if (docRef) docRef.set({ settings: STATE.settings }, { merge: true }).then(onSaveSuccess).catch(onSaveError); }

/* ---------- render with focus preservation ---------- */
// Used by search boxes: waits until you stop typing for a moment, then redraws once.
let _softTimer = null;
function softRerender(delay) {
  clearTimeout(_softTimer);
  _softTimer = setTimeout(rerender, delay == null ? 250 : delay);
}
function rerender() {
  clearTimeout(_softTimer);
  const active = document.activeElement;
  const activeId = active && active.id;
  const selStart = active && "selectionStart" in active ? active.selectionStart : null;
  const selEnd = active && "selectionEnd" in active ? active.selectionEnd : null;
  render();
  if (activeId) {
    const el = document.getElementById(activeId);
    if (el) {
      el.focus();
      if (selStart != null && el.setSelectionRange) {
        try { el.setSelectionRange(selStart, selEnd); } catch (e) {}
      }
    }
  }
}

function render() {
  invalidateStock(); invalidateLookups();
  const root = document.getElementById("app");
  if (!CONFIG_IS_SET) {
    root.innerHTML = renderSetupNotice();
    return;
  }
  if (UI.needDeviceLogin) {
    root.innerHTML = renderDeviceLogin();
    return;
  }
  if (!AUTH_READY || !STATE_LOADED) {
    root.innerHTML = loadingScreen();
    return;
  }
  if (!STATE.settings.appPassword) {
    root.innerHTML = renderLogin("setup");
    return;
  }
  if (!appUnlocked()) {
    root.innerHTML = renderLogin("login");
    return;
  }
  root.innerHTML = renderShell();
  syncDatalists();
  if (UI.page === "dashboard") renderCharts();
}

/* The product / supplier suggestion lists live OUTSIDE the app area and are only
   rebuilt when the lists actually change — rebuilding 1,000+ options on every
   key press was the main reason typing felt slow. */
let _productListSig = "", _supplierListSig = "";
function syncDatalists() {
  let host = document.getElementById("datalist-host");
  if (!host) {
    host = document.createElement("div");
    host.id = "datalist-host";
    host.style.display = "none";
    host.innerHTML = '<datalist id="product-datalist"></datalist><datalist id="supplier-datalist"></datalist>';
    document.body.appendChild(host);
  }
  // v81: majina ya bidhaa yanatoka PRODUCTS tu (si stock) — kila jina lianzie Products
  const names = STATE.products.filter((p) => !p.deleted && p.name).map((p) => p.name);
  const unique = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  const sig = unique.length + "|" + unique.join("\u0001").length;
  if (sig !== _productListSig) {
    _productListSig = sig;
    document.getElementById("product-datalist").innerHTML = unique.map((n) => `<option value="${esc(n)}">`).join("");
  }
  const sups = new Set();
  (STATE.deliveries || []).forEach((d) => d.supplier && sups.add(d.supplier));
  STATE.stockMovements.forEach((m) => m.type === "in" && m.supplier && !/^(Godown|Dukani) Transfer$/.test(m.supplier) && sups.add(m.supplier));
  const supList = [...sups].sort((a, b) => a.localeCompare(b));
  const sig2 = supList.join("\u0001");
  if (sig2 !== _supplierListSig) {
    _supplierListSig = sig2;
    document.getElementById("supplier-datalist").innerHTML = supList.map((n) => `<option value="${esc(n)}">`).join("");
  }
}
function loadingScreen() {
  return `<div class="login-wrap"><div class="login-card" style="text-align:center">
    <p style="color:#172033">Connecting to your data...</p>
    ${UI.err ? `<p class="login-error" style="margin-top:10px">${esc(UI.err)}</p>` : ""}
  </div></div>`;
}

function renderSetupNotice() {
  return `
  <div class="login-wrap">
    <div class="login-card" style="max-width:420px;text-align:left">
      <h1 style="text-align:center">One-time setup needed</h1>
      <p class="login-sub" style="text-align:center">This site needs to be connected to your cloud database before it can be used.</p>
      <p style="font-size:12.5px;color:#6b7280;line-height:1.6">
        Open <code>app.js</code> in the site folder, find the <code>firebaseConfig</code>
        section near the top, and paste in the config values from your Firebase project
        (Firebase Console → Project settings → Your apps → Web app). Save the file and
        re-upload it, then reload this page.
      </p>
    </div>
  </div>`;
}

/* ---------- LOGIN (one shared app password) ---------- */
let SESSION_UNLOCKED = false;
function appUnlocked() { return SESSION_UNLOCKED; }

function renderLogin(mode) {
  return `
  <div class="login-wrap">
    <div class="login-card">
      <div class="login-mark">${companyLogo(52)}</div>
      <h1>E.E.MSANGO COMPANY LIMITED</h1>
      <p class="login-sub">${mode === "setup" ? "Set the password that will protect your system" : "Enter the password to continue"}</p>
      <input id="login-password" class="field" type="password" placeholder="Password" onkeydown="if(event.key==='Enter'){${mode === "setup" ? "handleSetup();" : "handleLogin();"}}">
      ${mode === "setup" ? `<input id="login-password2" class="field" type="password" placeholder="Confirm Password" onkeydown="if(event.key==='Enter')handleSetup();">` : ""}
      ${UI.authError ? `<p class="login-error">${esc(UI.authError)}</p>` : ""}
      <button class="btn btn-primary btn-block" onclick="${mode === "setup" ? "handleSetup()" : "handleLogin()"}">
        ${mode === "setup" ? "Set Password" : "Enter"}
      </button>
    </div>
  </div>`;
}

function handleSetup() {
  const pw = document.getElementById("login-password").value;
  const pw2 = document.getElementById("login-password2").value;
  UI.authError = null;
  if (!pw || pw.length < 4) { UI.authError = "Password must be at least 4 characters."; return rerender(); }
  if (pw !== pw2) { UI.authError = "Passwords do not match."; return rerender(); }
  STATE.settings.appPassword = pw;
  saveSettings();
  SESSION_UNLOCKED = true;
  rerender();
}

function handleLogin() {
  const pw = document.getElementById("login-password").value;
  UI.authError = null;
  if (pw !== STATE.settings.appPassword) { UI.authError = "Incorrect password."; return rerender(); }
  SESSION_UNLOCKED = true;
  rerender();
}

function handleLogout() {
  SESSION_UNLOCKED = false;
  UI.page = "dashboard";
  UI.financialsUnlocked = false;
  rerender();
}

function renderShell() {
  const active = STATE.entries.filter((e) => !e.archived);
  const dueCount = active.filter((e) => dueStatus(e)).length + lowStockCount("dukani") + lowStockCount("godown") + zeroStockCount("dukani") + zeroStockCount("godown");

  const titles = {
    dashboard: ["Dashboard", "Mauzo, faida, madeni na stock — kwa pamoja"],
    owed: ["Debtors", "People who owe you money"],
    owe: ["Creditors", "People you owe money"],
    reports: ["Reports", "Business performance over time"],
    alerts: ["Alerts", "Everything due today or overdue"],
    products: ["Products", "Items you sell, for faster order entry"],
    mainstore: ["Dukani", "Shop stock — receiving only"],
    godown: ["Godown", "Warehouse stock — receive and dispatch"],
    received: ["Mzigo Uliopokelewa", "Stock iliyopokelewa — Dukani, Godown au zote kwa pamoja"],
    sales: ["Sales", "Record what you sold today"],
    expenses: ["Matumizi", "Shop expenses — rent, transport, salaries… (shared with the POS)"],
    settings: ["Settings", "Manage your passwords"],
  };
  const [title, sub] = titles[UI.page] || titles.dashboard;

  const menuItems = [
    ["dashboard", "🏠", "Dashboard"],
    ["owed", "👤", "Debtors"],
    ["owe", "💼", "Creditors"],
    ["products", "📦", "Products"],
    ["mainstore", "🏪", "Dukani"],
    ["godown", "🏭", "Godown"],
    ["sales", "💰", "Sales"],
    ["expenses", "💸", "Matumizi"],
    ["reports", "📊", "Reports"],
    ["alerts", "🔔", "Alerts"],
    ["settings", "⚙️", "Settings"],
  ];

  return `
  <div class="shell">
    <aside class="sidebar">
      <div class="logo">
        <div class="logo-mark">${companyLogo(38)}</div>
        <div><h2>E.E.MSANGO CO. LTD</h2><small>Manage • Track • Grow</small></div>
      </div>
      <ul class="menu">
        ${menuItems.map(([id, icon, label]) => `
          <li class="${UI.page === id ? "active" : ""}" onclick="setPage('${id}')">
            ${icon} <span>${label}</span>
            ${id === "alerts" && dueCount > 0 ? `<span class="menu-badge">${dueCount}</span>` : ""}
          </li>`).join("")}
      </ul>
      <div class="sidebar-bottom">Better Financial Control<br>for a Stronger Business</div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div class="search">🔍&nbsp;
          <input id="search-input" type="search" autocomplete="off" name="ledger-search-no-autofill" placeholder="Search by name..." value="${esc(UI.search)}" oninput="UI.search=this.value; softRerender();">
        </div>
        <div class="profile">
          <button class="bell-wrap" onclick="setPage('alerts')">🔔${dueCount > 0 ? `<span class="bell-dot">${dueCount}</span>` : ""}</button>
          <div class="avatar"></div>
          <button class="logout-btn" title="Dark / Light mode" onclick="toggleTheme()">${document.documentElement.getAttribute("data-theme") === "dark" ? "☀️" : "🌙"}</button>
          ${syncPill()}
          ${fullAccessPill()}
          <button class="logout-btn" onclick="handleLogout()">⏻ Lock</button>
        </div>
      </header>

      <section class="content">
        ${UI.page === "dashboard" ? "" : `<div class="page-header">
          <div><h1>${title}</h1><p>${sub}</p></div>
          <div class="date">📅 Today: ${todayStr()}</div>
        </div>`}

        ${UI.err ? `<div class="err-banner">${esc(UI.err)}<button onclick="UI.err=null;rerender();">✕</button></div>` : ""}

        ${safeRenderPage(UI.page)}
      </section>
    </main>
    ${UI.receiptEntryId ? renderReceiptModal() : ""}
    ${UI.photoTaker ? renderPhotoTaker() : ""}
    ${UI.toastMsg ? `<div class="mini-toast" onclick="UI.toastMsg='';rerender()">${esc(UI.toastMsg)}</div>` : ""}
    ${UI.deliveryNoteId ? renderDeliveryNoteModal() : ""}
    ${UI.customerReceipt ? renderCustomerReceiptModal() : ""}
    ${UI.grnId ? renderGrnModal() : ""}
    ${UI.deleteDeliveryId ? renderDeleteDeliveryModal() : ""}
    ${UI.historyItemId ? renderItemHistoryModal() : ""}
  </div>`;
}

/* Update a number on screen without redrawing the whole page (keeps typing fast). */
function setText(id, text) { const el = document.getElementById(id); if (el) el.textContent = text; }

function setPage(p) { if (UI.page !== p) { UI.search = ""; UI.stockSearch = ""; UI.deliverySearch = ""; relockSections(); } UI.page = p; UI.receiptEntryId = null; rerender(); }
function clearSearch() { UI.search = ""; rerender(); }

function safeRenderPage(page) {
  try {
    return renderPage(page);
  } catch (err) {
    return `<div class="err-banner" style="display:block">
      <strong>⚠️ Something went wrong showing this page.</strong><br>
      <span style="font-size:11.5px;word-break:break-all">${esc(err.message)}</span><br>
      <span style="font-size:11.5px">Please screenshot this and send it back.</span>
    </div>`;
  }
}

function renderPage(page) {
  if (page === "dashboard") return renderDashboard();
  if (page === "reports") return guardFinancials(renderReports);
  if (page === "alerts") return renderAlerts();
  if (page === "products") return renderProductsPage();
  if (page === "expenses") return renderExpensesPage();
  if (page === "mainstore") return renderMainStorePage("dukani");
  if (page === "godown") return renderMainStorePage("godown");
  if (page === "received") return renderReceivedPage();
  if (page === "sales") return renderSalesPage();
  if (page === "owed") return guardFinancials(() => renderColumnPage("owed_to_me"));
  if (page === "owe") return guardFinancials(() => renderColumnPage("i_owe"));
  if (page === "settings") return renderSettings();
  return renderDashboard();
}


function guardFinancials(renderFn) {
  if (UI.financialsUnlocked) return renderFn();
  return `
  <div class="panel settings-panel">
    <h3>🔒 This section is protected</h3>
    <p style="font-size:12.5px;color:#6b7280;margin-bottom:4px">Enter the reports password to view Debtors, Creditors and Reports.</p>
    <input id="fin-pw" class="field" type="password" placeholder="Password" value="${esc(UI.finPasswordInput)}" oninput="UI.finPasswordInput=this.value" onkeydown="if(event.key==='Enter')unlockFinancials()">
    ${UI.finPasswordError ? `<p class="settings-msg err">${esc(UI.finPasswordError)}</p>` : ""}
    <button class="btn btn-primary" onclick="unlockFinancials()">Unlock</button>
  </div>`;
}
function unlockFinancials() {
  const pw = document.getElementById("fin-pw").value;
  if (pw === (STATE.settings.reportsPassword || "eric1234")) {
    UI.financialsUnlocked = true;
    UI.finPasswordError = null;
  } else {
    UI.finPasswordError = "Incorrect password.";
  }
  rerender();
}
/* 🔒 v123 — Mapokezi ya Mizigo na Reports zinaomba passcode KILA ukiingia: ukihama ukurasa
   au ukitoka nje ya app (kurudi), zinajifunga tena. */
function relockSections() {
  UI.financialsUnlocked = false; UI.finPasswordInput = ""; UI.finPasswordError = null;
  UI.mizigoUnlocked = false; UI.mizigoPwError = null;
  UI.salesListUnlocked = false; UI.salesPwError = null;
}
/* 🔒 v126 — orodha ya mauzo (Sales) inaonekana tu kwa password "sale" (herufi ndogo). Kuuza hakuzuiliwi. */
const SALES_LIST_PW = "sale";
function salesLockBox() {
  return `<div style="padding:6px 0 4px">
    <p style="font-size:12.5px;color:#6b7280;margin:0 0 8px">🔒 Weka password kuona mauzo yaliyofanyika.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <input class="field field-sm sales-pw" type="password" autocomplete="off" placeholder="Password" style="max-width:200px" onkeydown="if(event.key==='Enter')unlockSalesList(this.value)">
      <button class="btn btn-sm btn-primary" onclick="unlockSalesList(this.parentNode.querySelector('.sales-pw').value)">Fungua</button>
    </div>
    ${UI.salesPwError ? `<p class="settings-msg err">${esc(UI.salesPwError)}</p>` : ""}
  </div>`;
}
function unlockSalesList(pw) {
  if (String(pw || "") === SALES_LIST_PW) { UI.salesListUnlocked = true; UI.salesPwError = null; }
  else UI.salesPwError = "Password si sahihi.";
  rerender();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && (UI.financialsUnlocked || UI.mizigoUnlocked || UI.salesListUnlocked)) { relockSections(); try { rerender(); } catch (e) {} }
});
function guardMizigo(title, renderFn) {
  if (UI.mizigoUnlocked) return renderFn();
  return `<div class="panel no-print" style="margin-top:16px">
    <h3 style="margin:0 0 6px">🔒 ${title}</h3>
    <p style="font-size:12.5px;color:#6b7280;margin:0 0 8px">Weka passcode kuangalia mapokezi ya mizigo.</p>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <input class="field field-sm mizigo-pw" type="password" placeholder="Passcode" style="max-width:200px" onkeydown="if(event.key==='Enter')unlockMizigo(this.value)">
      <button class="btn btn-sm btn-primary" onclick="unlockMizigo(this.parentNode.querySelector('.mizigo-pw').value)">Fungua</button>
    </div>
    ${UI.mizigoPwError ? `<p class="settings-msg err">${esc(UI.mizigoPwError)}</p>` : ""}
  </div>`;
}
function unlockMizigo(pw) {
  if (pw === (STATE.settings.reportsPassword || "eric1234")) { UI.mizigoUnlocked = true; UI.mizigoPwError = null; }
  else UI.mizigoPwError = "Passcode si sahihi.";
  rerender();
}

/* ---------- PRODUCTS ---------- */
// Shem Motorcycles Spare Parts price list, October 2026 (1765 items)
const BULK_PRODUCTS = [
  {"name": "6001", "price": 1000, "buyPrice": 800},
  {"name": "6002", "price": 1200, "buyPrice": 900},
  {"name": "6003", "price": 1200, "buyPrice": 900},
  {"name": "6004", "price": 1200, "buyPrice": 800},
  {"name": "6006", "price": 3000, "buyPrice": 2000},
  {"name": "6008", "price": 3500, "buyPrice": 2500},
  {"name": "6200", "price": 1200, "buyPrice": 900},
  {"name": "6201", "price": 1000, "buyPrice": 700},
  {"name": "6202", "price": 1000, "buyPrice": 700},
  {"name": "6203", "price": 1200, "buyPrice": 800},
  {"name": "6204", "price": 1200, "buyPrice": 900},
  {"name": "BIMA 6204", "price": 2000, "buyPrice": 1500},
  {"name": "6205", "price": 2000, "buyPrice": 1500},
  {"name": "6207", "price": 5000, "buyPrice": 4000},
  {"name": "6301", "price": 1000, "buyPrice": 700},
  {"name": "6302", "price": 1000, "buyPrice": 800},
  {"name": "6304", "price": 2000, "buyPrice": 1500},
  {"name": "6305", "price": 2000, "buyPrice": 1500},
  {"name": "16003", "price": 3000, "buyPrice": 2500},
  {"name": "30204", "price": 4000, "buyPrice": 3000},
  {"name": "30205", "price": 4000, "buyPrice": 3000},
  {"name": "30206", "price": 4000, "buyPrice": 3000},
  {"name": "30209", "price": 4000, "buyPrice": 3000},
  {"name": "30306", "price": 4000, "buyPrice": 3000},
  {"name": "30606", "price": 4000, "buyPrice": 3000},
  {"name": "32006", "price": 4000, "buyPrice": 3000},
  {"name": "32008", "price": 4000, "buyPrice": 3000},
  {"name": "32909", "price": 4000, "buyPrice": 3000},
  {"name": "14/28", "price": 500, "buyPrice": 300},
  {"name": "16/28", "price": 500, "buyPrice": 300},
  {"name": "20/34", "price": 500, "buyPrice": 300},
  {"name": "27/38", "price": 1500, "buyPrice": 1000},
  {"name": "2STROK MOGAS", "price": 3000, "buyPrice": 2000},
  {"name": "30304 SINO", "price": 4000, "buyPrice": 3000},
  {"name": "30305 VIP", "price": 4000, "buyPrice": 3000},
  {"name": "32006 SINO", "price": 4000, "buyPrice": 3000},
  {"name": "32008 SINO", "price": 5000, "buyPrice": 4000},
  {"name": "32009 SINO", "price": 5000, "buyPrice": 4000},
  {"name": "6009 SINO", "price": 4000, "buyPrice": 3000},
  {"name": "6202 BIMA", "price": 1500, "buyPrice": 1000},
  {"name": "6206 SINO", "price": 3000, "buyPrice": 2000},
  {"name": "6301 SINO", "price": 2000, "buyPrice": 1500},
  {"name": "6302 BIMA", "price": 1500, "buyPrice": 1000},
  {"name": "ACCELERETOR CABLE BM NEW", "price": 1700, "buyPrice": 1400},
  {"name": "ACCELERETOR CABLES HLX", "price": 2000, "buyPrice": 1500},
  {"name": "ADJUST CHAIN BM", "price": 3000, "buyPrice": 2500},
  {"name": "ADJUST CHAIN CG", "price": 1000, "buyPrice": 800},
  {"name": "ADJUST CHAIN GN", "price": 1200, "buyPrice": 1000},
  {"name": "ADJUST CHAIN PH", "price": 1500, "buyPrice": 1000},
  {"name": "ADJUST TAPET GN", "price": 400, "buyPrice": 200},
  {"name": "ADJUST TIMING BOXER", "price": 3000, "buyPrice": 2500},
  {"name": "AIR CLEANER GUTA KAWAIDA", "price": 18000, "buyPrice": 15000},
  {"name": "AIR CLEANER GUTA SINO", "price": 19000, "buyPrice": 16000},
  {"name": "AIR CLEANER KING", "price": 10000, "buyPrice": 8000},
  {"name": "AIR CLEANER NDOGO", "price": 8000, "buyPrice": 7000},
  {"name": "AIR CLEANER TVS", "price": 4000, "buyPrice": 3000},
  {"name": "AJAST CHAIN BM", "price": 3000, "buyPrice": 2500},
  {"name": "AJAST CHAIN CBF", "price": 14000, "buyPrice": 9000},
  {"name": "AJAST CHAIN CG", "price": 1200, "buyPrice": 900},
  {"name": "AJAST SHOKUP GN", "price": 3500, "buyPrice": 2500},
  {"name": "AJAST TAPET BM", "price": 500, "buyPrice": 300},
  {"name": "AJAST TIMING BM FUPI", "price": 3500, "buyPrice": 2500},
  {"name": "AJAST TIMING CHAIN NDEFU BM", "price": 3000, "buyPrice": 2000},
  {"name": "AJAST TIMING SINO", "price": 10000, "buyPrice": 9000},
  {"name": "AJAST TIMING TVS", "price": 3000, "buyPrice": 2000},
  {"name": "ALARM SET", "price": 17000, "buyPrice": 15000},
  {"name": "ANTENA WAKA WAKA", "price": 7000, "buyPrice": 6000},
  {"name": "ARADAIT BIG", "price": 2750, "buyPrice": 2500},
  {"name": "ARADAIT BIG BOX", "price": 33000, "buyPrice": 30000},
  {"name": "ARADAIT NDOGO", "price": 1200, "buyPrice": 1000},
  {"name": "B B CUPS BMX KATI", "price": 5500, "buyPrice": 4500},
  {"name": "BALL RANCE BM/VIKOMBE BM", "price": 3500, "buyPrice": 3000},
  {"name": "BALL RANCE CG", "price": 3000, "buyPrice": 2500},
  {"name": "BALL RANCE GN/VIKOMBE GN", "price": 3500, "buyPrice": 3000},
  {"name": "BALL RANCE KINGLION", "price": 5000, "buyPrice": 4000},
  {"name": "BALL RANCE SINO", "price": 5000, "buyPrice": 4200},
  {"name": "BALL RANCE TAW/GN", "price": 3500, "buyPrice": 3000},
  {"name": "BALL RANCE TVS", "price": 3500, "buyPrice": 2800},
  {"name": "BATTAN BRAKE MTB", "price": 2000, "buyPrice": 1500},
  {"name": "BATTAN CLUTCH WIRE", "price": 300, "buyPrice": 200},
  {"name": "BB CUPS FLY PH", "price": 1500, "buyPrice": 1250},
  {"name": "BB CUPS KID PH", "price": 1700, "buyPrice": 1250},
  {"name": "BB CUPS MTB BIG", "price": 6000, "buyPrice": 5000},
  {"name": "BB CUPS MTB NECO", "price": 2000, "buyPrice": 1650},
  {"name": "BB CUPS SEWA", "price": 1500, "buyPrice": 1200},
  {"name": "BB EXCEL ACL PH", "price": 1500, "buyPrice": 1400},
  {"name": "BB EXCEL FLY PH", "price": 18000, "buyPrice": 16500},
  {"name": "BB EXCEL KID PH", "price": 21000, "buyPrice": 17500},
  {"name": "BB EXCEL MTB NUT", "price": 20000, "buyPrice": 18000},
  {"name": "BB SET MTB", "price": 5500, "buyPrice": 4000},
  {"name": "BB SET PH", "price": 5500, "buyPrice": 4000},
  {"name": "BEARING 6001", "price": 1000, "buyPrice": 800},
  {"name": "BEARING CLUCH CENTER SET 150", "price": 2500, "buyPrice": 1800},
  {"name": "BEARING CLUCH CETER SET125", "price": 2500, "buyPrice": 1800},
  {"name": "BENDEX GN", "price": 4000, "buyPrice": 3500},
  {"name": "BENDEX GUTA CC200", "price": 8000, "buyPrice": 7000},
  {"name": "BENDEX GUTA SINO GOLOLI 20", "price": 8000, "buyPrice": 7000},
  {"name": "BENDEX SINO GN", "price": 7000, "buyPrice": 5000},
  {"name": "BENDEX TVS", "price": 10000, "buyPrice": 9000},
  {"name": "BENDEX YA BM", "price": 11000, "buyPrice": 10000},
  {"name": "BETTRY 12N5 BM", "price": 20000, "buyPrice": 17500},
  {"name": "BETTRY 12N6", "price": 22000, "buyPrice": 18000},
  {"name": "BETTRY 12N9 AMARK", "price": 22000, "buyPrice": 20000},
  {"name": "BETTRY 12N9 IQRA", "price": 22000, "buyPrice": 19000},
  {"name": "BETTRY 12N9 V6", "price": 28000, "buyPrice": 25000},
  {"name": "BETTRY BM V6", "price": 25000, "buyPrice": 22000},
  {"name": "BETTRY GALAXY GN", "price": 22000, "buyPrice": 18000},
  {"name": "BETTRY GUTA", "price": 65000, "buyPrice": 60000},
  {"name": "BETTRY KING D", "price": 23000, "buyPrice": 20000},
  {"name": "BETTRY KINGLION", "price": 31000, "buyPrice": 28000},
  {"name": "BETTRY NGUVU", "price": 26500, "buyPrice": 24500},
  {"name": "BETTRY SINO GN", "price": 24000, "buyPrice": 21500},
  {"name": "BETTRY VBT 12N9", "price": 27000, "buyPrice": 25000},
  {"name": "BETTRY VEO GN", "price": 22000, "buyPrice": 19000},
  {"name": "BLOCK 125 SINO", "price": 45000, "buyPrice": 40000},
  {"name": "BLOCK 150 BM SILVER", "price": 35000, "buyPrice": 30000},
  {"name": "BLOCK BMX 125", "price": 36000, "buyPrice": 30000},
  {"name": "BLOCK CBF 150", "price": 40000, "buyPrice": 36000},
  {"name": "BLOCK CC200 KAVU", "price": 34000, "buyPrice": 32000},
  {"name": "BLOCK CC200 MAJI", "price": 50000, "buyPrice": 45000},
  {"name": "BLOCK GN 150", "price": 25000, "buyPrice": 23000},
  {"name": "BLOCK GN 150 BLACK", "price": 26000, "buyPrice": 24000},
  {"name": "BLOCK GUTA CC200 SINO", "price": 75000, "buyPrice": 65000},
  {"name": "BLOCK KING P9 150", "price": 45000, "buyPrice": 40000},
  {"name": "BLOCK SINO 150", "price": 45000, "buyPrice": 40000},
  {"name": "BLOCK SINO 180", "price": 57000, "buyPrice": 54000},
  {"name": "BLOCK SINO 200", "price": 51000, "buyPrice": 47000},
  {"name": "BLOCK SINO 250", "price": 51000, "buyPrice": 47000},
  {"name": "BLOCK TVS", "price": 38000, "buyPrice": 35000},
  {"name": "BLOCK YUAO KING P9A", "price": 38000, "buyPrice": 34000},
  {"name": "BOLT CLUCH SENTA 150", "price": 2500, "buyPrice": 2000},
  {"name": "BOLT COVER ENGNE", "price": 3000, "buyPrice": 2500},
  {"name": "BOLT CYLENDA H BM", "price": 2000, "buyPrice": 1500},
  {"name": "BOLT CYLENDER HEAD", "price": 3500, "buyPrice": 3000},
  {"name": "BOLT KERIA", "price": 500, "buyPrice": 300},
  {"name": "BOLT MACOVER", "price": 3000, "buyPrice": 2500},
  {"name": "BOLT MIX MZG", "price": 10000, "buyPrice": 7000},
  {"name": "BOLT NO13,14,15,17NA19", "price": 6000, "buyPrice": 4000},
  {"name": "BOLT NO14 ORG", "price": 500, "buyPrice": 300},
  {"name": "BOLT OIL NO17", "price": 500, "buyPrice": 400},
  {"name": "BOLT ORG NO13", "price": 400, "buyPrice": 300},
  {"name": "BOLT SHOKUP", "price": 400, "buyPrice": 200},
  {"name": "BOLT SHOKUP F", "price": 500, "buyPrice": 400},
  {"name": "BOLT WAKA", "price": 1200, "buyPrice": 1000},
  {"name": "BOMBA MTB NDEFU", "price": 2500, "buyPrice": 2000},
  {"name": "BOMBA PH", "price": 1500, "buyPrice": 1000},
  {"name": "BOMBA SHOKUP BM", "price": 20000, "buyPrice": 16000},
  {"name": "BOOT RUBBER BLACK NEW", "price": 11000, "buyPrice": 10000},
  {"name": "BOOT RUBBER BLUE", "price": 2500, "buyPrice": 1800},
  {"name": "BOOT RUBBER BM BLACK", "price": 2000, "buyPrice": 1200},
  {"name": "BOOT RUBBER BM RED", "price": 2000, "buyPrice": 1200},
  {"name": "BOOT RUBBER GN KIJANI", "price": 2500, "buyPrice": 1800},
  {"name": "BOOT RUBBER GN RED", "price": 2500, "buyPrice": 1800},
  {"name": "BOOT RUBBER NEW BLUE", "price": 11000, "buyPrice": 10000},
  {"name": "BOOT RUBBER NEW GREEN", "price": 11000, "buyPrice": 10000},
  {"name": "BOOT RUBBER NEW ORANGE", "price": 11000, "buyPrice": 10000},
  {"name": "BOOT RUBBER NEW RED", "price": 11000, "buyPrice": 10000},
  {"name": "BOOT RUBBER ORG", "price": 30000, "buyPrice": 25000},
  {"name": "BOOT RUBBER TVS MIX", "price": 2500, "buyPrice": 1800},
  {"name": "BOOT RUBER BM RED", "price": 2000, "buyPrice": 1200},
  {"name": "BOOT RUBER GN BLACK", "price": 2500, "buyPrice": 1800},
  {"name": "BRAKE CALPER GN", "price": 12500, "buyPrice": 10500},
  {"name": "BRAKE HARM BM 150", "price": 3000, "buyPrice": 2000},
  {"name": "BRAKE HARM CG", "price": 1200, "buyPrice": 1000},
  {"name": "BRAKE HARM GN", "price": 1500, "buyPrice": 1200},
  {"name": "BRAKE HARM GUTTA", "price": 3500, "buyPrice": 3000},
  {"name": "BRAKE MASTER RANGI GN KIOO", "price": 10000, "buyPrice": 9000},
  {"name": "BRAKE MASTER GN", "price": 7000, "buyPrice": 5500},
  {"name": "BRAKE MASTER KING", "price": 9000, "buyPrice": 8000},
  {"name": "BRAKE PAD GN", "price": 1000, "buyPrice": 800},
  {"name": "BRAKE PANEL BM", "price": 14000, "buyPrice": 12000},
  {"name": "BRAKE PANEL CG", "price": 9000, "buyPrice": 8000},
  {"name": "BRAKE PANEL CG BLUE", "price": 14000, "buyPrice": 12000},
  {"name": "BRAKE PANEL GN", "price": 10000, "buyPrice": 9000},
  {"name": "BRAKE PANEL GN BLACK", "price": 14000, "buyPrice": 12000},
  {"name": "BRAKE PANEL GUTA F", "price": 20000, "buyPrice": 17000},
  {"name": "BRAKE PANEL GUTA R 250 SINO", "price": 38000, "buyPrice": 35000},
  {"name": "BRAKE PEDAL SINO", "price": 6000, "buyPrice": 5000},
  {"name": "BRAKE PUMP GUTTA", "price": 9000, "buyPrice": 8000},
  {"name": "BRAKE SHOE GN NGU", "price": 2500, "buyPrice": 2000},
  {"name": "BRAKE SHOE GN SFQZ", "price": 4000, "buyPrice": 3500},
  {"name": "BRAKE SHOE GUTA", "price": 6000, "buyPrice": 4500},
  {"name": "BRAKE SHOE GUTTA ORG SINO 250", "price": 11000, "buyPrice": 10000},
  {"name": "BRAKE SHOE TAW", "price": 3500, "buyPrice": 3200},
  {"name": "BRAKE SWICH F", "price": 500, "buyPrice": 350},
  {"name": "BRAKE SWICH R", "price": 500, "buyPrice": 400},
  {"name": "BRASH BM 150 CRODILE", "price": 3500, "buyPrice": 3000},
  {"name": "BRASH BM 4G", "price": 3000, "buyPrice": 2000},
  {"name": "BRASH BMX 125", "price": 3500, "buyPrice": 2500},
  {"name": "BRASH TOYO", "price": 2500, "buyPrice": 2000},
  {"name": "BRASH TVS", "price": 3000, "buyPrice": 2500},
  {"name": "BREAK PUMP GUTA R", "price": 10000, "buyPrice": 8000},
  {"name": "BREAK PUMP F GUTA", "price": 22000, "buyPrice": 1800},
  {"name": "BREAK MASTER SINO YAI", "price": 16000, "buyPrice": 14000},
  {"name": "BREAK PAD KINGLION", "price": 1200, "buyPrice": 1000},
  {"name": "BREAK PAD SINO SET", "price": 2500, "buyPrice": 2000},
  {"name": "BREAK PANEL R CC200 KAWAIDA", "price": 38000, "buyPrice": 35000},
  {"name": "BREAK SHOE SINO", "price": 2200, "buyPrice": 1900},
  {"name": "BREAK SHOE XL", "price": 2500, "buyPrice": 2000},
  {"name": "BREAK SWITCH R", "price": 500, "buyPrice": 300},
  {"name": "BREAKE SHOE CG", "price": 2500, "buyPrice": 2000},
  {"name": "BULB DASH BORD GN RANGI", "price": 300, "buyPrice": 200},
  {"name": "BULB DASH WAKA WAKA", "price": 500, "buyPrice": 300},
  {"name": "BULB F BOXER", "price": 1500, "buyPrice": 800},
  {"name": "BULB F SINO", "price": 2500, "buyPrice": 2000},
  {"name": "BULB FENI", "price": 14000, "buyPrice": 12000},
  {"name": "BULB INDICATOR GN", "price": 150, "buyPrice": 100},
  {"name": "BULB JICHO WAKA WAKA PEMBENI", "price": 5000, "buyPrice": 4200},
  {"name": "BULB KICHUPA", "price": 1300, "buyPrice": 1000},
  {"name": "BULB PAKING RANG", "price": 400, "buyPrice": 300},
  {"name": "BULB PAKING WHITE", "price": 200, "buyPrice": 100},
  {"name": "BULB R GN", "price": 200, "buyPrice": 150},
  {"name": "BULB R RANGI", "price": 1500, "buyPrice": 1000},
  {"name": "BULB RAHISI F", "price": 1200, "buyPrice": 800},
  {"name": "BULB SPORT LIGHT WAKA PEMBENI BM", "price": 5000, "buyPrice": 4300},
  {"name": "BUSH CHUMA TVS NYUMA", "price": 3500, "buyPrice": 2500},
  {"name": "BUSH JEMBE YAI", "price": 3000, "buyPrice": 2500},
  {"name": "BUSH KIUNO NO19", "price": 2500, "buyPrice": 1500},
  {"name": "BUSH SHOKUP", "price": 1000, "buyPrice": 700},
  {"name": "BUSH SIDE COVER", "price": 800, "buyPrice": 600},
  {"name": "BUSH SPORKET BM CHUMA", "price": 3000, "buyPrice": 2000},
  {"name": "BUSH SPORKET BM RUBBER", "price": 1700, "buyPrice": 1300},
  {"name": "BUSH SPORKET GN", "price": 1500, "buyPrice": 1200},
  {"name": "CABLE BRAKE BM", "price": 1700, "buyPrice": 1400},
  {"name": "CABLE BREAK F MTB", "price": 500, "buyPrice": 400},
  {"name": "CABLE BREAK R MTB", "price": 800, "buyPrice": 650},
  {"name": "CABLE BREAK TVS", "price": 2000, "buyPrice": 1400},
  {"name": "CABLE CLUTCH GUTA SINO", "price": 3500, "buyPrice": 3000},
  {"name": "CABLE DIF GUTA 250", "price": 11000, "buyPrice": 9000},
  {"name": "CABLE DIF GUTA SINORAY CC200", "price": 10000, "buyPrice": 8500},
  {"name": "CABLE GEAR R MTB", "price": 500, "buyPrice": 350},
  {"name": "CABLE HANDLE BREAK GUTA", "price": 6000, "buyPrice": 4500},
  {"name": "CABLE TAI NDOGO RANGI RANGI PKT", "price": 6000, "buyPrice": 5000},
  {"name": "CABLE TAI BIG BLACK PC", "price": 500, "buyPrice": 90},
  {"name": "CABLE TAI BIG PKT WHT", "price": 8000, "buyPrice": 7000},
  {"name": "CABLE TAI BLACK PKT", "price": 8000, "buyPrice": 7000},
  {"name": "CABLE TAI WHT PC", "price": 500, "buyPrice": 150},
  {"name": "CAM SHAFT 150 YUAO", "price": 9000, "buyPrice": 8500},
  {"name": "CAM SHAFT BM", "price": 9000, "buyPrice": 8000},
  {"name": "CAM SHAFT CAHIL RAHISI", "price": 9000, "buyPrice": 7500},
  {"name": "CAM SHAFT KINGLION", "price": 13000, "buyPrice": 11500},
  {"name": "CAM SHAFT SINO 180", "price": 22000, "buyPrice": 19000},
  {"name": "CAM SHAFT TAW", "price": 10000, "buyPrice": 9000},
  {"name": "CAMSHAFT BMX 125", "price": 10000, "buyPrice": 9000},
  {"name": "CAMSHAFT CBF", "price": 15000, "buyPrice": 12000},
  {"name": "CAMSHAFT SINO", "price": 13000, "buyPrice": 11000},
  {"name": "CAN WILL MGONGO", "price": 19000, "buyPrice": 17000},
  {"name": "CANWHEEL GUTA", "price": 47000, "buyPrice": 44000},
  {"name": "CANWHEEL SINO T37 BOLT 17", "price": 25000, "buyPrice": 22000},
  {"name": "CANWILL 35,37,38", "price": 15000, "buyPrice": 13000},
  {"name": "CANWILL T31", "price": 35000, "buyPrice": 32000},
  {"name": "CAP TAA KING", "price": 2000, "buyPrice": 1500},
  {"name": "CARBURATOR 180 SIN0", "price": 47000, "buyPrice": 43000},
  {"name": "CARBURATOR BM 150", "price": 22000, "buyPrice": 20000},
  {"name": "CARBURATOR CC200", "price": 17000, "buyPrice": 15000},
  {"name": "CARBURATOR GN 125", "price": 12500, "buyPrice": 11000},
  {"name": "CARBURATOR GN 150", "price": 12500, "buyPrice": 11000},
  {"name": "CARBURATOR KINGLION 150", "price": 25000, "buyPrice": 22000},
  {"name": "CARBURATOR SINO 150", "price": 22000, "buyPrice": 19000},
  {"name": "CARBURATOR SINO GUTA", "price": 30000, "buyPrice": 27000},
  {"name": "CARBURATOR TVS", "price": 35000, "buyPrice": 30000},
  {"name": "CDI BM", "price": 7000, "buyPrice": 5000},
  {"name": "CDI BMX 125", "price": 12000, "buyPrice": 11000},
  {"name": "CDI GN", "price": 2500, "buyPrice": 1850},
  {"name": "CDI GUTTA SINO", "price": 7000, "buyPrice": 6000},
  {"name": "CDI KING P9", "price": 12000, "buyPrice": 10000},
  {"name": "CDI KINGLION", "price": 6000, "buyPrice": 5000},
  {"name": "CDI SINO YUAO", "price": 6000, "buyPrice": 5000},
  {"name": "CDI SINORAY GN", "price": 6500, "buyPrice": 5500},
  {"name": "CHAIN ACL PH/REMO", "price": 4000, "buyPrice": 3300},
  {"name": "CHAIN BM", "price": 7000, "buyPrice": 6000},
  {"name": "CHAIN BOX BLACK", "price": 7500, "buyPrice": 6500},
  {"name": "CHAIN BOX BLUE", "price": 7000, "buyPrice": 6000},
  {"name": "CHAIN BOX BM", "price": 18000, "buyPrice": 16000},
  {"name": "CHAIN BOX GN", "price": 5000, "buyPrice": 4500},
  {"name": "CHAIN BOX KIJANI", "price": 7000, "buyPrice": 6000},
  {"name": "CHAIN BOX NJANO", "price": 7000, "buyPrice": 6000},
  {"name": "CHAIN BOX ORANGE", "price": 7000, "buyPrice": 6000},
  {"name": "CHAIN BOX PLASTIC BLACK", "price": 3000, "buyPrice": 2500},
  {"name": "CHAIN BOX RED", "price": 7000, "buyPrice": 6000},
  {"name": "CHAIN BOX SINO", "price": 7500, "buyPrice": 6000},
  {"name": "CHAIN GN", "price": 6500, "buyPrice": 5500},
  {"name": "CHAIN HERO PH", "price": 4500, "buyPrice": 3800},
  {"name": "CHAIN KID PH", "price": 4000, "buyPrice": 3500},
  {"name": "CHAIN KIT APSONIC GN", "price": 15000, "buyPrice": 13000},
  {"name": "CHAIN KIT KING D", "price": 15500, "buyPrice": 13000},
  {"name": "CHAIN KIT KINGLION", "price": 17000, "buyPrice": 15000},
  {"name": "CHAIN KIT OZRON T39", "price": 16000, "buyPrice": 15000},
  {"name": "CHAIN KIT TVS", "price": 16000, "buyPrice": 14000},
  {"name": "CHAIN KIT XL", "price": 17000, "buyPrice": 16000},
  {"name": "CHAIN KITI BM RAHISI", "price": 16000, "buyPrice": 13500},
  {"name": "CHAIN KITI BM SINO", "price": 17000, "buyPrice": 13500},
  {"name": "CHAIN KITI CG", "price": 16000, "buyPrice": 14000},
  {"name": "CHAIN KITI GN NGUVU", "price": 16000, "buyPrice": 15000},
  {"name": "CHAIN KITI OZRON", "price": 18000, "buyPrice": 15000},
  {"name": "CHAIN KITI SANMOTO RAHISI", "price": 15000, "buyPrice": 13500},
  {"name": "CHAIN KITI SANMOTO T42", "price": 17000, "buyPrice": 15000},
  {"name": "CHAIN KITI SINO GN T39", "price": 16000, "buyPrice": 15000},
  {"name": "CHAIN KITI SINO T42", "price": 16000, "buyPrice": 15000},
  {"name": "CHAIN KITI SINO TVS", "price": 18500, "buyPrice": 17000},
  {"name": "CHAIN KITI T36 KWA 17", "price": 19000, "buyPrice": 15000},
  {"name": "CHAIN MTB YBN", "price": 4000, "buyPrice": 3500},
  {"name": "CHARGE ZA PKPK", "price": 3500, "buyPrice": 3000},
  {"name": "CHUMA SAPLAY", "price": 5000, "buyPrice": 4000},
  {"name": "CHUMA STERLING ALM", "price": 2500, "buyPrice": 2000},
  {"name": "CHUMA STERLING NENE", "price": 5000, "buyPrice": 4000},
  {"name": "CHUNGU SINGLE", "price": 12000, "buyPrice": 9000},
  {"name": "CHUNGU SINO", "price": 25000, "buyPrice": 20000},
  {"name": "CHUPA MAJI", "price": 3500, "buyPrice": 3000},
  {"name": "CLEMP CHUMA", "price": 1000, "buyPrice": 500},
  {"name": "CLEMP EXZOST GN", "price": 1500, "buyPrice": 1200},
  {"name": "CLEMP MADGAD", "price": 3000, "buyPrice": 2500},
  {"name": "CLEMP SAPLAY", "price": 6000, "buyPrice": 5000},
  {"name": "CLUCH CABLE BM", "price": 1700, "buyPrice": 1500},
  {"name": "CLUCH CABLE CC200", "price": 2000, "buyPrice": 1800},
  {"name": "CLUCH CABLE GN 125", "price": 1200, "buyPrice": 1000},
  {"name": "CLUCH CABLE GN 150", "price": 1500, "buyPrice": 1300},
  {"name": "CLUCH CABLE GN SINO", "price": 4000, "buyPrice": 2800},
  {"name": "CLUCH CABLE TVS", "price": 2000, "buyPrice": 1600},
  {"name": "CLUCH CENTER BM", "price": 15000, "buyPrice": 12000},
  {"name": "CLUCH CENTER CC200", "price": 16000, "buyPrice": 14000},
  {"name": "CLUCH CENTER SINO 150", "price": 21000, "buyPrice": 19000},
  {"name": "CLUCH CENTER SINO GUTA", "price": 30000, "buyPrice": 28000},
  {"name": "CLUCH CENTER T4", "price": 9500, "buyPrice": 8500},
  {"name": "CLUCH CENTER T5", "price": 10000, "buyPrice": 8000},
  {"name": "CLUCH CENTER T6", "price": 10000, "buyPrice": 9000},
  {"name": "CLUCH HOUSING GN 150", "price": 8500, "buyPrice": 7500},
  {"name": "CLUCH HOUSING GUTA CC200", "price": 15000, "buyPrice": 13500},
  {"name": "CLUCH HOUSING SINO", "price": 23000, "buyPrice": 22000},
  {"name": "CLUCH HOUSING SINO GUTA", "price": 24000, "buyPrice": 20000},
  {"name": "CLUCH PLATE BM", "price": 3000, "buyPrice": 2500},
  {"name": "CLUCH PLATE GN 125", "price": 2500, "buyPrice": 2000},
  {"name": "CLUCH PLATE GN 150", "price": 3000, "buyPrice": 2500},
  {"name": "CLUCH PLATE GUTA SINO", "price": 14000, "buyPrice": 12000},
  {"name": "CLUCH PLATE KINGLION GN", "price": 5000, "buyPrice": 4000},
  {"name": "CLUCH PLATE KINGLION GUTA", "price": 12000, "buyPrice": 10000},
  {"name": "CLUCH PLATE SFQZ 150", "price": 4000, "buyPrice": 3500},
  {"name": "CLUCH PLATE SINO", "price": 6000, "buyPrice": 5200},
  {"name": "CLUCH PLATE TVS", "price": 3000, "buyPrice": 2500},
  {"name": "CLUCH RELEASE", "price": 2500, "buyPrice": 1800},
  {"name": "CLUCH WIRE GN", "price": 500, "buyPrice": 350},
  {"name": "CLUTCH CABLE BM", "price": 1700, "buyPrice": 1500},
  {"name": "CLUTCH CABLE RANGI", "price": 5000, "buyPrice": 3000},
  {"name": "CLUTCH CENTER 180 SINO", "price": 22000, "buyPrice": 18000},
  {"name": "CLUTCH CENTER 180 SOMON", "price": 14000, "buyPrice": 12000},
  {"name": "CLUTCH CENTER 250 SINO", "price": 30000, "buyPrice": 28000},
  {"name": "CLUTCH CENTER 250 VIP", "price": 17000, "buyPrice": 15000},
  {"name": "CLUTCH CENTER CBF", "price": 35000, "buyPrice": 30000},
  {"name": "CLUTCH CENTER KING P9", "price": 20000, "buyPrice": 18000},
  {"name": "CLUTCH CENTER SINO 150", "price": 18000, "buyPrice": 16500},
  {"name": "CLUTCH CENTER TVS", "price": 16000, "buyPrice": 14000},
  {"name": "CLUTCH HOUSING 125", "price": 8500, "buyPrice": 7500},
  {"name": "CLUTCH HOUSING 180 SINO", "price": 20000, "buyPrice": 18000},
  {"name": "CLUTCH HOUSING 250 SINO", "price": 28000, "buyPrice": 25000},
  {"name": "CLUTCH HOUSING BM", "price": 18000, "buyPrice": 16000},
  {"name": "CLUTCH HOUSING COMP 180", "price": 40000, "buyPrice": 36000},
  {"name": "CLUTCH HOUSING KING CBF", "price": 28000, "buyPrice": 25000},
  {"name": "CLUTCH HOUSING KING P9", "price": 20000, "buyPrice": 18000},
  {"name": "CLUTCH HOUSING KING SET P9", "price": 40000, "buyPrice": 36000},
  {"name": "CLUTCH HOUSING TAW", "price": 13000, "buyPrice": 11000},
  {"name": "CLUTCH HOUSING TVS", "price": 35000, "buyPrice": 32000},
  {"name": "CLUTCH PLATE SFQZ", "price": 4000, "buyPrice": 3500},
  {"name": "CLUTCH PLATE SINO GN", "price": 6000, "buyPrice": 5000},
  {"name": "CLUTCH RELEASE 125", "price": 2500, "buyPrice": 2000},
  {"name": "COIL KING D", "price": 8500, "buyPrice": 7500},
  {"name": "COIL V6", "price": 10000, "buyPrice": 8000},
  {"name": "COTAPIN KAIT", "price": 2000, "buyPrice": 1500},
  {"name": "COVER BETTRY", "price": 5000, "buyPrice": 3600},
  {"name": "COVER CARBURATOR", "price": 5000, "buyPrice": 4500},
  {"name": "COVER CLUCH CDI", "price": 17000, "buyPrice": 15000},
  {"name": "COVER CLUCH KINGLION", "price": 28000, "buyPrice": 25000},
  {"name": "COVER CLUCH SINO", "price": 45000, "buyPrice": 40000},
  {"name": "COVER CLUCH TOYO", "price": 28000, "buyPrice": 25000},
  {"name": "COVER CLUTCH GUTA", "price": 45000, "buyPrice": 43000},
  {"name": "COVER COIL KINGLION", "price": 27000, "buyPrice": 23000},
  {"name": "COVER COIL SINO", "price": 34000, "buyPrice": 30000},
  {"name": "COVER COIL TOYO", "price": 27000, "buyPrice": 24000},
  {"name": "COVER EXLETA GN", "price": 1000, "buyPrice": 800},
  {"name": "COVER INGINE 150 BLACK", "price": 75000, "buyPrice": 70000},
  {"name": "COVER INGINE 150 GN SILVER", "price": 75000, "buyPrice": 70000},
  {"name": "COVER INGINE CC250", "price": 145000, "buyPrice": 100000},
  {"name": "COVER INGINE SINO 200", "price": 145000, "buyPrice": 100000},
  {"name": "COVER PEDAL BIG", "price": 2000, "buyPrice": 1500},
  {"name": "COVER PEDAL NYAU", "price": 1500, "buyPrice": 1000},
  {"name": "COVER POSTION", "price": 1200, "buyPrice": 1000},
  {"name": "COVER SHOKUP PROTAPE", "price": 5000, "buyPrice": 4000},
  {"name": "COVER SPORKET AUJIO", "price": 5000, "buyPrice": 4000},
  {"name": "COVER SPORKET BM", "price": 4000, "buyPrice": 3000},
  {"name": "COVER SPORKET KIDOLE GN", "price": 5000, "buyPrice": 4500},
  {"name": "COVER SPORKET KING", "price": 9000, "buyPrice": 5000},
  {"name": "COVER SPORKET SINO", "price": 10000, "buyPrice": 9000},
  {"name": "COVER SPORKET TOYO", "price": 10000, "buyPrice": 9000},
  {"name": "COVER SWICH GN", "price": 1000, "buyPrice": 800},
  {"name": "COVER TANG MAJI", "price": 12000, "buyPrice": 10000},
  {"name": "COWLING BLACK BM SET", "price": 9000, "buyPrice": 6000},
  {"name": "COWLING BM150 RED SET", "price": 7000, "buyPrice": 5000},
  {"name": "COWLING BM150 RED 5GEAR", "price": 5500, "buyPrice": 4000},
  {"name": "COWLING HLX 150 BLUE", "price": 9000, "buyPrice": 6500},
  {"name": "COWLING HLX BLACK 150", "price": 9000, "buyPrice": 6500},
  {"name": "COWLING HLX RED", "price": 9000, "buyPrice": 7000},
  {"name": "CRANK SHAFT 150 KING", "price": 50000, "buyPrice": 45000},
  {"name": "CRANK SHAFT 150 KING P9A", "price": 60000, "buyPrice": 55000},
  {"name": "CRANK SHAFT 150 MIX", "price": 35000, "buyPrice": 30000},
  {"name": "CRANK SHAFT 150 TAW", "price": 38000, "buyPrice": 35000},
  {"name": "CRANK SHAFT 150 YUAO", "price": 35000, "buyPrice": 52000},
  {"name": "CRANK SHAFT BM 150", "price": 35000, "buyPrice": 31000},
  {"name": "CRANK SHAFT CBF KING", "price": 75000, "buyPrice": 70000},
  {"name": "CRANK SHAFT CC200 KAWAIDA", "price": 45000, "buyPrice": 40000},
  {"name": "CRANK SHAFT CC200 SINO", "price": 70000, "buyPrice": 60000},
  {"name": "CRANK SHAFT CC250 SINO", "price": 70000, "buyPrice": 60000},
  {"name": "CRANK SHAFT KING 150", "price": 50000, "buyPrice": 45000},
  {"name": "CRANK SHAFT SINO 180-18", "price": 62000, "buyPrice": 56000},
  {"name": "CRANK SHAFT SINO 250", "price": 70000, "buyPrice": 62000},
  {"name": "CRANK SHAFT SINO CC200", "price": 70000, "buyPrice": 62000},
  {"name": "CRANK SHAFT TVS 150", "price": 40000, "buyPrice": 35000},
  {"name": "CRANK SHAFTI 125 GN", "price": 35000, "buyPrice": 30000},
  {"name": "CRANK SHAFTI 150 KING D", "price": 35000, "buyPrice": 30000},
  {"name": "CRANK SHAFTI 150 KING P9", "price": 55000, "buyPrice": 50000},
  {"name": "CRANK SHAFTI 150 NGUVU", "price": 35000, "buyPrice": 32000},
  {"name": "CRANK SHAFTI 150 SOMON", "price": 33000, "buyPrice": 29000},
  {"name": "CRANK SHAFTI SINO 150-6", "price": 65000, "buyPrice": 56000},
  {"name": "CRANKSHAFT W8", "price": 110000, "buyPrice": 90000},
  {"name": "CRANKSHAFT 125 TVS", "price": 35000, "buyPrice": 30000},
  {"name": "CRANKSHAFT BM 150", "price": 35000, "buyPrice": 30000},
  {"name": "CRANKSHAFT BMX 150 HD", "price": 45000, "buyPrice": 40000},
  {"name": "CRANKSHAFT BMX125", "price": 420000, "buyPrice": 39000},
  {"name": "CRANKSHAFT KING P9", "price": 55000, "buyPrice": 50000},
  {"name": "CRANKSHAFT SINO 150", "price": 62000, "buyPrice": 55000},
  {"name": "CRANKSHAFT SOMON", "price": 35000, "buyPrice": 30000},
  {"name": "CROSS BEARING 19/44", "price": 4000, "buyPrice": 3000},
  {"name": "CROSS BEARING 20/50", "price": 4000, "buyPrice": 3000},
  {"name": "CROSS BEARING 20/55", "price": 4000, "buyPrice": 3000},
  {"name": "CROSS BEARING 25-64", "price": 6000, "buyPrice": 4500},
  {"name": "CROSS BEARING SINO 20/50", "price": 5000, "buyPrice": 4000},
  {"name": "CROSS BEARING SINO 20/55", "price": 5500, "buyPrice": 4500},
  {"name": "CROSS JOINT COMPLETE", "price": 10000, "buyPrice": 8000},
  {"name": "CYLENDER HEAD GN", "price": 45000, "buyPrice": 42000},
  {"name": "CYLINDER HEAD BLACK", "price": 50000, "buyPrice": 48000},
  {"name": "CYLINDER HEAD BM", "price": 80000, "buyPrice": 75000},
  {"name": "CYLINDER HEAD GUTTA CC200", "price": 70000, "buyPrice": 60000},
  {"name": "CYLINDER HEAD GUTTA SINO", "price": 100000, "buyPrice": 80000},
  {"name": "CYLNDER BLOCK GN 125", "price": 27000, "buyPrice": 24000},
  {"name": "DASH BOARD BM 4G", "price": 17000, "buyPrice": 14000},
  {"name": "DASH BOARD GUTA", "price": 50000, "buyPrice": 42800},
  {"name": "DASH BOARD HLX G4", "price": 14000, "buyPrice": 12000},
  {"name": "DASH BOARD KING", "price": 45000, "buyPrice": 38000},
  {"name": "DASH BORD CG", "price": 10000, "buyPrice": 8000},
  {"name": "DASH BORD GN", "price": 12000, "buyPrice": 11000},
  {"name": "DASHBOARD BM 5GEAR", "price": 22000, "buyPrice": 19000},
  {"name": "DASHBOARD CG", "price": 12000, "buyPrice": 10000},
  {"name": "DASHBOARD COVER BM", "price": 8000, "buyPrice": 5500},
  {"name": "DASHBOARD COVER TVS/HLX", "price": 7000, "buyPrice": 5000},
  {"name": "DASHBOARD GN", "price": 12500, "buyPrice": 11000},
  {"name": "DASHBOARD GUTA", "price": 45000, "buyPrice": 40000},
  {"name": "DASHBOARD SINO 180", "price": 45000, "buyPrice": 43000},
  {"name": "DASHBOARD TVS 5GEAR", "price": 22000, "buyPrice": 19500},
  {"name": "DEREILURE SET", "price": 11000, "buyPrice": 9000},
  {"name": "DIFF GUTA COMP CC250 SINO", "price": 250000, "buyPrice": 230000},
  {"name": "DIFFU NUSU", "price": 40000, "buyPrice": 35000},
  {"name": "DISC SEWA", "price": 6500, "buyPrice": 4500},
  {"name": "DISK COVER", "price": 10000, "buyPrice": 8000},
  {"name": "DISK PASS MTB", "price": 6000, "buyPrice": 5000},
  {"name": "DRAM", "price": 38000, "buyPrice": 35000},
  {"name": "ELMENT BIG BLACK", "price": 15000, "buyPrice": 13000},
  {"name": "ELMENT BIG RED", "price": 15000, "buyPrice": 13000},
  {"name": "ELMENT KIBAKULI", "price": 27000, "buyPrice": 25000},
  {"name": "ELMENT SINO KAWAIDA BLACK", "price": 16000, "buyPrice": 14500},
  {"name": "ELMENT SINO KAWAIDA RED", "price": 16000, "buyPrice": 14500},
  {"name": "ELMENT SINO RED CHOGO", "price": 20000, "buyPrice": 17000},
  {"name": "ELMENT SINORAY BLACK CHOGO", "price": 20000, "buyPrice": 17000},
  {"name": "ENGLISH SPANA SPANA SPOCKET", "price": 1000, "buyPrice": 600},
  {"name": "EXCEL NYUMA SINO", "price": 4000, "buyPrice": 3000},
  {"name": "EXCEL R YAI", "price": 12500, "buyPrice": 10000},
  {"name": "EXCEL F BM", "price": 2000, "buyPrice": 1200},
  {"name": "EXCEL F YAI", "price": 10000, "buyPrice": 9000},
  {"name": "EXCEL F GN", "price": 1500, "buyPrice": 1200},
  {"name": "EXCEL GN KIUNO", "price": 1700, "buyPrice": 1300},
  {"name": "EXCEL GUTA FUPI", "price": 7000, "buyPrice": 5000},
  {"name": "EXCEL GUTA MBELE NDEFU", "price": 8000, "buyPrice": 7000},
  {"name": "EXCEL GUTA NYUMA FUPI", "price": 35000, "buyPrice": 28000},
  {"name": "EXCEL KID R", "price": 17000, "buyPrice": 14000},
  {"name": "EXCEL KIUNO BM", "price": 3000, "buyPrice": 2000},
  {"name": "EXCEL R BM", "price": 3000, "buyPrice": 2400},
  {"name": "EXCEL R CC200 SINO GUTA NDEFU", "price": 38000, "buyPrice": 33000},
  {"name": "EXCEL R GN", "price": 1700, "buyPrice": 1400},
  {"name": "EXCEL R GUTA 200 FUPI", "price": 35000, "buyPrice": 32000},
  {"name": "EXCEL R PH/MTB", "price": 12000, "buyPrice": 11000},
  {"name": "EXCEL R XL", "price": 3000, "buyPrice": 2500},
  {"name": "EXLETA CABLE BM", "price": 1700, "buyPrice": 1400},
  {"name": "EXLETA CABLE CG", "price": 1300, "buyPrice": 1000},
  {"name": "EXLETA CABLE GN", "price": 1200, "buyPrice": 800},
  {"name": "EXLETA CABLE GUTA NJIA 1", "price": 3500, "buyPrice": 3000},
  {"name": "EXLETA CABLE GUTA NJIA 2", "price": 3000, "buyPrice": 2000},
  {"name": "EXLETA CABLE RANGI", "price": 5000, "buyPrice": 3000},
  {"name": "EXLETA CABLE SINO", "price": 4000, "buyPrice": 3200},
  {"name": "EXLETA CABLE TVS", "price": 2000, "buyPrice": 1500},
  {"name": "EXOST CG", "price": 47000, "buyPrice": 44000},
  {"name": "EXOST COLA", "price": 1500, "buyPrice": 1000},
  {"name": "EXOST KING SILVER", "price": 50000, "buyPrice": 45000},
  {"name": "EXOST SINO YAI BLACK", "price": 60000, "buyPrice": 58000},
  {"name": "EXSOT GUTTA", "price": 60000, "buyPrice": 50000},
  {"name": "EXZOST KINGLION BLACK", "price": 50000, "buyPrice": 46000},
  {"name": "EXZOST KINGLION GN SILVER", "price": 50000, "buyPrice": 44000},
  {"name": "FEN GUTA", "price": 32000, "buyPrice": 28000},
  {"name": "FENI", "price": 35000, "buyPrice": 30000},
  {"name": "FILTA BM", "price": 1500, "buyPrice": 1000},
  {"name": "FILTA GN NDANI", "price": 400, "buyPrice": 300},
  {"name": "FILTA PETROL GN", "price": 400, "buyPrice": 350},
  {"name": "FIUZ BOX GN", "price": 500, "buyPrice": 200},
  {"name": "FIUZ ONLY", "price": 3000, "buyPrice": 2500},
  {"name": "FLESHA BM", "price": 1500, "buyPrice": 1200},
  {"name": "FLESHA NO SOUND", "price": 1000, "buyPrice": 800},
  {"name": "FLESHA SOUND", "price": 1200, "buyPrice": 900},
  {"name": "FOKO", "price": 10000, "buyPrice": 8500},
  {"name": "FOOT REST RUBER BM", "price": 2500, "buyPrice": 1500},
  {"name": "FOOT REST BM F", "price": 12000, "buyPrice": 10000},
  {"name": "FOOT REST DEREVA SINO KAWAIDA", "price": 10000, "buyPrice": 9000},
  {"name": "FOOT REST F AUJIO", "price": 12000, "buyPrice": 10000},
  {"name": "FOOT REST F KIBATI ORG", "price": 14000, "buyPrice": 12000},
  {"name": "FOOT REST F MALAPA", "price": 13000, "buyPrice": 11000},
  {"name": "FOOT REST F SINO BLACK", "price": 13000, "buyPrice": 11000},
  {"name": "FOOT REST GN KAWAIDA F", "price": 7000, "buyPrice": 5000},
  {"name": "FOOT REST GOLD", "price": 11000, "buyPrice": 10000},
  {"name": "FOOT REST GOLD 2", "price": 15000, "buyPrice": 14000},
  {"name": "FOOT REST KIBATI BLUE", "price": 15000, "buyPrice": 14000},
  {"name": "FOOT REST KIBATI GOLD", "price": 15000, "buyPrice": 14000},
  {"name": "FOOT REST KIBATI KAWAIDA GN", "price": 8000, "buyPrice": 7000},
  {"name": "FOOT REST KIBATI KIJANI", "price": 15000, "buyPrice": 14000},
  {"name": "FOOT REST KIBATI RED", "price": 15000, "buyPrice": 14000},
  {"name": "FOOT REST KIBATI SILVER", "price": 15000, "buyPrice": 14000},
  {"name": "FOOT REST MBERA BLUE", "price": 11000, "buyPrice": 10000},
  {"name": "FOOT REST NO MBERA", "price": 11000, "buyPrice": 9000},
  {"name": "FOOT REST R NEW", "price": 12000, "buyPrice": 9000},
  {"name": "FOOT REST SINO ABIRIA R /BM", "price": 28000, "buyPrice": 24000},
  {"name": "FOOT REST SINO BLACK F", "price": 13000, "buyPrice": 11500},
  {"name": "FOOT REST SINO F GN KAWAIDA", "price": 11000, "buyPrice": 9000},
  {"name": "FOOT REST SINO R", "price": 8000, "buyPrice": 7000},
  {"name": "FOOTREST F KINGLION", "price": 8000, "buyPrice": 7000},
  {"name": "FOOTREST GN NEWDAY", "price": 5500, "buyPrice": 5000},
  {"name": "FOOTREST MBERA GOLD", "price": 11000, "buyPrice": 10000},
  {"name": "FRAWIL SINO GUTA", "price": 10000, "buyPrice": 9000},
  {"name": "FRAWIL /BENDEX", "price": 9000, "buyPrice": 7500},
  {"name": "FRAWIL KID T20", "price": 4000, "buyPrice": 3000},
  {"name": "FRAWIL MTB T6", "price": 7000, "buyPrice": 6000},
  {"name": "FRAWIL MTB T7", "price": 7000, "buyPrice": 6000},
  {"name": "FRAWIL MTB T8", "price": 9000, "buyPrice": 8000},
  {"name": "FRAWIL T16 PH", "price": 2500, "buyPrice": 2100},
  {"name": "FRAWIL T18 PH", "price": 2500, "buyPrice": 2100},
  {"name": "FRAWIL T20 KAWAIDA", "price": 2500, "buyPrice": 2100},
  {"name": "FREM GN", "price": 135000, "buyPrice": 112000},
  {"name": "FRENJ HUB GUTA", "price": 38000, "buyPrice": 35000},
  {"name": "FRENJA HUB BLACK", "price": 13000, "buyPrice": 11000},
  {"name": "FRENJA HUB BM 150", "price": 12000, "buyPrice": 9000},
  {"name": "FRENJA HUB CG", "price": 9000, "buyPrice": 7000},
  {"name": "FRENJA HUB GN", "price": 8500, "buyPrice": 7500},
  {"name": "FRENJA HUB TVS", "price": 15000, "buyPrice": 13000},
  {"name": "FRONT MAD FLAPER", "price": 800, "buyPrice": 800},
  {"name": "FULL BREAK CHOMEKA", "price": 6500, "buyPrice": 6000},
  {"name": "FULL BREAK MTB NDEFU", "price": 4500, "buyPrice": 3800},
  {"name": "FULL BREAK PH", "price": 7000, "buyPrice": 6000},
  {"name": "FULL BREAK SPORT MKASI", "price": 8000, "buyPrice": 7200},
  {"name": "GASKET A 150", "price": 1500, "buyPrice": 1200},
  {"name": "GASKET A BLOCK TVS", "price": 500, "buyPrice": 300},
  {"name": "GASKET A CC200", "price": 3500, "buyPrice": 2500},
  {"name": "GASKET A CC250 GUTA", "price": 3500, "buyPrice": 2500},
  {"name": "GASKET BIG FULL 125", "price": 2500, "buyPrice": 1800},
  {"name": "GASKET BIG FULL 150", "price": 2500, "buyPrice": 1800},
  {"name": "GASKET BLOCK 125", "price": 500, "buyPrice": 300},
  {"name": "GASKET BLOCK 150 GN", "price": 500, "buyPrice": 300},
  {"name": "GASKET BLOCK BM", "price": 500, "buyPrice": 300},
  {"name": "GASKET BLOCK TVS", "price": 500, "buyPrice": 300},
  {"name": "GASKET CLUCH BM", "price": 500, "buyPrice": 300},
  {"name": "GASKET CLUCH GN", "price": 500, "buyPrice": 200},
  {"name": "GASKET CLUTCH BMX125", "price": 500, "buyPrice": 300},
  {"name": "GASKET CLUTCH SINO", "price": 1200, "buyPrice": 1000},
  {"name": "GASKET CLUTCH TVS", "price": 500, "buyPrice": 300},
  {"name": "GASKET COIL", "price": 500, "buyPrice": 300},
  {"name": "GASKET COIL BM", "price": 500, "buyPrice": 300},
  {"name": "GASKET COIL BMX125", "price": 500, "buyPrice": 300},
  {"name": "GASKET COIL TVS", "price": 500, "buyPrice": 300},
  {"name": "GASKET FULL 125 BM", "price": 3500, "buyPrice": 2500},
  {"name": "GASKET FULL 150 SINO", "price": 7000, "buyPrice": 5000},
  {"name": "GASKET FULL 180 SINO", "price": 7000, "buyPrice": 6000},
  {"name": "GASKET FULL 250 SIN0", "price": 10000, "buyPrice": 8000},
  {"name": "GASKET FULL BM 150", "price": 4000, "buyPrice": 2500},
  {"name": "GASKET FULL BMX 125", "price": 3500, "buyPrice": 2500},
  {"name": "GASKET FULL CBF", "price": 1200, "buyPrice": 9000},
  {"name": "GASKET FULL CC200", "price": 7000, "buyPrice": 5000},
  {"name": "GASKET FULL CC200 SINO", "price": 10000, "buyPrice": 8000},
  {"name": "GASKET FULL CC250", "price": 7000, "buyPrice": 6000},
  {"name": "GASKET FULL TAW", "price": 2800, "buyPrice": 1800},
  {"name": "GASKET FULL TVS", "price": 3000, "buyPrice": 2500},
  {"name": "GASKET MAGNETO COIL", "price": 500, "buyPrice": 200},
  {"name": "GASKET MOTO 150", "price": 500, "buyPrice": 300},
  {"name": "GASKET MOTO BM 150", "price": 500, "buyPrice": 300},
  {"name": "GASKET MOTOR BLOCK 125", "price": 500, "buyPrice": 300},
  {"name": "GEAR BOX BM", "price": 38000, "buyPrice": 34000},
  {"name": "GEAR BOX GN", "price": 17000, "buyPrice": 14000},
  {"name": "GEAR BOX GUTA SINO", "price": 42000, "buyPrice": 38000},
  {"name": "GEAR BOX KING P9", "price": 35000, "buyPrice": 30000},
  {"name": "GEAR BOX SINO 150", "price": 36000, "buyPrice": 34000},
  {"name": "GEAR BOX SINO 180", "price": 38000, "buyPrice": 36000},
  {"name": "GEAR BOX TAW", "price": 35000, "buyPrice": 30000},
  {"name": "GEAR CHUMA", "price": 3500, "buyPrice": 3000},
  {"name": "GEAR LIVER BM", "price": 3500, "buyPrice": 2500},
  {"name": "GEAR LIVER BOLT13", "price": 1500, "buyPrice": 1300},
  {"name": "GEAR LIVER CG", "price": 2500, "buyPrice": 1800},
  {"name": "GEAR LIVER GN PANDE1", "price": 1500, "buyPrice": 1200},
  {"name": "GEAR LIVER GN PANDE2", "price": 3500, "buyPrice": 3000},
  {"name": "GEAR LIVER GUTA", "price": 5000, "buyPrice": 4000},
  {"name": "GEAR LIVER KING", "price": 9000, "buyPrice": 7000},
  {"name": "GEAR LIVER SET MTB", "price": 30000, "buyPrice": 25000},
  {"name": "GEAR LIVER SINO GN", "price": 3000, "buyPrice": 1800},
  {"name": "GEAR LIVER SINO GUTTA", "price": 8000, "buyPrice": 7000},
  {"name": "GEAR PLASTIC", "price": 3500, "buyPrice": 3000},
  {"name": "GEAR POSITION TAW", "price": 3000, "buyPrice": 2000},
  {"name": "GEAR POSTION GN", "price": 2500, "buyPrice": 2000},
  {"name": "GEAR POSTION KING", "price": 13000, "buyPrice": 10000},
  {"name": "GEAR ZUNGUSHA", "price": 4500, "buyPrice": 3800},
  {"name": "GEAR ZUNGUSHA NEW", "price": 12000, "buyPrice": 10000},
  {"name": "GEJI SINO KAWAIDA", "price": 5500, "buyPrice": 4000},
  {"name": "GEJI SINORAI MAYAI", "price": 8000, "buyPrice": 6000},
  {"name": "GLASS ELMENT BIG SINO CHOGO", "price": 3500, "buyPrice": 3000},
  {"name": "GLASS ELMENT BIG WHITE", "price": 1500, "buyPrice": 1000},
  {"name": "GLASS F BM", "price": 2500, "buyPrice": 2000},
  {"name": "GLASS HEADLAGHT GN", "price": 2000, "buyPrice": 1800},
  {"name": "GLASS SHOO BM", "price": 3000, "buyPrice": 2500},
  {"name": "GLASS SHOO HLX", "price": 5000, "buyPrice": 3500},
  {"name": "GLASS TAA BM", "price": 2000, "buyPrice": 1500},
  {"name": "GLASS TAA F BIG", "price": 2500, "buyPrice": 2000},
  {"name": "GLASS TAA F NDOGO", "price": 1500, "buyPrice": 1000},
  {"name": "GLASS TAA KING", "price": 2500, "buyPrice": 1800},
  {"name": "GLASS TAIL LAMP BM", "price": 2500, "buyPrice": 2000},
  {"name": "GLASS TINTED", "price": 2700, "buyPrice": 2500},
  {"name": "GLOVES FUPI", "price": 8000, "buyPrice": 7000},
  {"name": "GLOVES NDEFU", "price": 10000, "buyPrice": 7000},
  {"name": "GOLOLI BENDEX BM", "price": 4000, "buyPrice": 3500},
  {"name": "GOLOLI BENDEX GN", "price": 1000, "buyPrice": 600},
  {"name": "GOLOLI F", "price": 700, "buyPrice": 550},
  {"name": "GOLOLI PEDAL", "price": 700, "buyPrice": 500},
  {"name": "GOLOLI R", "price": 1200, "buyPrice": 1000},
  {"name": "GREACE KG3", "price": 27000, "buyPrice": 24000},
  {"name": "GREACE KOPO", "price": 700, "buyPrice": 400},
  {"name": "GREACE NDOO", "price": 100000, "buyPrice": 85000},
  {"name": "GREACE NUSU", "price": 4500, "buyPrice": 3800},
  {"name": "GRICE HYROD NUSU", "price": 4500, "buyPrice": 4000},
  {"name": "HANDLE BRAKE SINO", "price": 2000, "buyPrice": 1500},
  {"name": "HANDLE BREAK TVS", "price": 2000, "buyPrice": 1000},
  {"name": "HANDLE BREAK BM", "price": 1500, "buyPrice": 1350},
  {"name": "HANDLE BREAK GN", "price": 1100, "buyPrice": 900},
  {"name": "HANDLE BREAK NEW", "price": 1500, "buyPrice": 1300},
  {"name": "HANDLE BREAK SINO", "price": 2000, "buyPrice": 1500},
  {"name": "HANDLE BREAK TVS 2", "price": 2000, "buyPrice": 1500},
  {"name": "HANDLE CLUCH BM", "price": 1500, "buyPrice": 1300},
  {"name": "HANDLE CLUCH CG", "price": 1300, "buyPrice": 1200},
  {"name": "HANDLE CLUCH GN", "price": 1200, "buyPrice": 850},
  {"name": "HANDLE CLUCH GN NEW", "price": 1500, "buyPrice": 1200},
  {"name": "HANDLE CLUTCH NA MIRA GN SINO", "price": 7000, "buyPrice": 5000},
  {"name": "HANDLE CLUTCH NA MIRA", "price": 7000, "buyPrice": 6000},
  {"name": "HANDLE CLUTCH TVS", "price": 1500, "buyPrice": 1000},
  {"name": "HANDLE GRIP BM", "price": 2500, "buyPrice": 2000},
  {"name": "HANDLE GRIP COMP SINO", "price": 3500, "buyPrice": 2500},
  {"name": "HANDLE GRIP GUTTA", "price": 3500, "buyPrice": 3000},
  {"name": "HANDLE GRIP KENDA", "price": 1200, "buyPrice": 1000},
  {"name": "HANDLE GRIP MFUPA", "price": 1500, "buyPrice": 1000},
  {"name": "HANDLE GRIP MONSTER", "price": 4000, "buyPrice": 3500},
  {"name": "HANDLE GRIP MTB", "price": 1500, "buyPrice": 1100},
  {"name": "HANDLE GRIP NDOGO", "price": 500, "buyPrice": 400},
  {"name": "HANDLE GRIP PROTAPER MFUPA", "price": 4000, "buyPrice": 3500},
  {"name": "HANDLE GRIP SINO", "price": 2500, "buyPrice": 2000},
  {"name": "HANDLE GUIDE BIG BLUE", "price": 7000, "buyPrice": 5500},
  {"name": "HANDLE GUIDE BIG KIJANI", "price": 7000, "buyPrice": 5500},
  {"name": "HANDLE GUIDE BIG RED", "price": 7000, "buyPrice": 5000},
  {"name": "HANDLE GUIDE BIG YELLOW", "price": 7000, "buyPrice": 5000},
  {"name": "HANDLE INDICATOR NEW", "price": 5500, "buyPrice": 4500},
  {"name": "HANDLE SWICH GN L/R", "price": 10000, "buyPrice": 9000},
  {"name": "HANDLE SWICH L/R NEW", "price": 10000, "buyPrice": 9000},
  {"name": "HANDLE SWICH R/L BM", "price": 11000, "buyPrice": 9000},
  {"name": "HANDLE SWICH R/L SINORAY", "price": 15000, "buyPrice": 13000},
  {"name": "HANDLE SWICH TVS L\\R", "price": 14000, "buyPrice": 11000},
  {"name": "HANDLE SWITCH GUTTA SINO", "price": 15000, "buyPrice": 14000},
  {"name": "HANDLE SWITCH KINGLION", "price": 18000, "buyPrice": 16000},
  {"name": "HANDLE WITH MIRA BM", "price": 7000, "buyPrice": 6500},
  {"name": "HANLDE SWICH SINO GUTA", "price": 15000, "buyPrice": 13000},
  {"name": "HARZAD", "price": 1200, "buyPrice": 900},
  {"name": "HARZAD SWITCH NEW", "price": 2000, "buyPrice": 1500},
  {"name": "HAZARD NEW", "price": 4000, "buyPrice": 3500},
  {"name": "HEAD CASE BM", "price": 2500, "buyPrice": 1500},
  {"name": "HEAD CASE TVS", "price": 2500, "buyPrice": 1500},
  {"name": "HEAD LIGHT GUTA", "price": 30000, "buyPrice": 18500},
  {"name": "HEAD LIGHT KINGLION ORG", "price": 25000, "buyPrice": 22000},
  {"name": "HEAD LIGHT SINO GN", "price": 21000, "buyPrice": 19000},
  {"name": "HEAD PART BIG 1", "price": 13000, "buyPrice": 11000},
  {"name": "HEAD PART BIG 2", "price": 9000, "buyPrice": 8000},
  {"name": "HEAD PART KID PH", "price": 1800, "buyPrice": 1500},
  {"name": "HEAD PART NECO", "price": 2000, "buyPrice": 1650},
  {"name": "HEAD PART PH NICE", "price": 1200, "buyPrice": 1000},
  {"name": "HEADCASE CG", "price": 2500, "buyPrice": 2000},
  {"name": "HEADLAMP BM150", "price": 11000, "buyPrice": 9000},
  {"name": "HEADLAMP LENS", "price": 1800, "buyPrice": 1000},
  {"name": "HEADLIGHT TVS", "price": 11000, "buyPrice": 8500},
  {"name": "HEADLIGHT APSONIC", "price": 16000, "buyPrice": 14000},
  {"name": "HEADLIGHT BM", "price": 11000, "buyPrice": 9000},
  {"name": "HEADLIGHT CG", "price": 8500, "buyPrice": 7500},
  {"name": "HEADLIGHT GN MACHO 6", "price": 8500, "buyPrice": 5000},
  {"name": "HEADLIGHT GUTA", "price": 30000, "buyPrice": 27000},
  {"name": "HEADLIGHT KINGLION", "price": 25000, "buyPrice": 22000},
  {"name": "HEADLIGHT WAVU", "price": 28000, "buyPrice": 25000},
  {"name": "HEADLIGHTGN/TAA MBELE GN", "price": 12000, "buyPrice": 11000},
  {"name": "HENKA", "price": 5000, "buyPrice": 4000},
  {"name": "HERIA SIMBA\\YANGA", "price": 3000, "buyPrice": 2000},
  {"name": "HOLDA BULB BM", "price": 1500, "buyPrice": 1300},
  {"name": "HOLDA BULB F GN", "price": 600, "buyPrice": 400},
  {"name": "HOLDA BULB R", "price": 500, "buyPrice": 400},
  {"name": "HOLDA EXLETA CABLE", "price": 500, "buyPrice": 800},
  {"name": "HOLDA INDICATOR", "price": 500, "buyPrice": 400},
  {"name": "HOLDA SIMU MWAVULI", "price": 10000, "buyPrice": 8000},
  {"name": "HOLDA TAA F COMP GN", "price": 1500, "buyPrice": 1000},
  {"name": "HORN BIG", "price": 2500, "buyPrice": 2000},
  {"name": "HORN KINGORA", "price": 5000, "buyPrice": 4000},
  {"name": "HORN MLIO", "price": 4000, "buyPrice": 3000},
  {"name": "HORN NDOGO GN", "price": 1700, "buyPrice": 1400},
  {"name": "HORN POO", "price": 4500, "buyPrice": 3600},
  {"name": "HORN POO ANMARK", "price": 6000, "buyPrice": 4000},
  {"name": "HORN SNAIL", "price": 14000, "buyPrice": 12000},
  {"name": "HORZ CARBURATOR BM", "price": 3500, "buyPrice": 3000},
  {"name": "HORZ CLEANER GN", "price": 1500, "buyPrice": 1000},
  {"name": "HORZ CLEANER GUTA", "price": 4000, "buyPrice": 3500},
  {"name": "HUB CUPS MTB", "price": 4000, "buyPrice": 2600},
  {"name": "HUB CUPS PH F", "price": 3000, "buyPrice": 2500},
  {"name": "HUB CUPS PH MAYAI", "price": 4000, "buyPrice": 2600},
  {"name": "HUB F TUNDU 20", "price": 3500, "buyPrice": 3000},
  {"name": "HUB MTB F", "price": 3500, "buyPrice": 2800},
  {"name": "HUB MTB R TRED 2", "price": 4000, "buyPrice": 3400},
  {"name": "HUB PH F", "price": 3500, "buyPrice": 2800},
  {"name": "HUB PH R", "price": 4000, "buyPrice": 3400},
  {"name": "HUB TUNDU 28", "price": 4000, "buyPrice": 3000},
  {"name": "HUB XL BIG", "price": 35000, "buyPrice": 30000},
  {"name": "HUB XL NDOGO", "price": 25000, "buyPrice": 22000},
  {"name": "HYDROLIK", "price": 3000, "buyPrice": 2700},
  {"name": "HYDROLIK LITA 1", "price": 6000, "buyPrice": 4550},
  {"name": "IGNATION COIL BM", "price": 5000, "buyPrice": 4000},
  {"name": "IGNATION COIL GN", "price": 3500, "buyPrice": 3000},
  {"name": "IGNATION COIL KING P9", "price": 7000, "buyPrice": 5500},
  {"name": "INDICATOR BM150", "price": 2000, "buyPrice": 1500},
  {"name": "INDICATOR CG", "price": 2500, "buyPrice": 1800},
  {"name": "INDICATOR FEKN", "price": 2000, "buyPrice": 1500},
  {"name": "INDICATOR GN", "price": 2000, "buyPrice": 1700},
  {"name": "INDICATOR GUTA SINO", "price": 4500, "buyPrice": 4000},
  {"name": "INDICATOR NDOGO GN", "price": 2000, "buyPrice": 1500},
  {"name": "INDICATOR PUMA", "price": 8000, "buyPrice": 7000},
  {"name": "INDICATOR ORG RGM NJANO", "price": 7500, "buyPrice": 7000},
  {"name": "INDICATOR RGM NEW", "price": 10000, "buyPrice": 9000},
  {"name": "INDICATOR RGM OLD RAHISI", "price": 7500, "buyPrice": 7000},
  {"name": "INDICATOR RGM ORIGINAL WHITE", "price": 7500, "buyPrice": 7000},
  {"name": "INDICATOR SINO FKN ORG", "price": 4500, "buyPrice": 3700},
  {"name": "INDICATOR SINO MAYAI", "price": 4500, "buyPrice": 4000},
  {"name": "INDICATOR TVS/HLX", "price": 1800, "buyPrice": 1300},
  {"name": "INDICATOR XL", "price": 2500, "buyPrice": 2000},
  {"name": "JEMBE BRAKE CG", "price": 3500, "buyPrice": 2500},
  {"name": "JEMBE BREAK BM", "price": 7000, "buyPrice": 5000},
  {"name": "JEMBE BREAK CG", "price": 3500, "buyPrice": 2500},
  {"name": "JEMBE BREAK GN MKUNJO", "price": 4000, "buyPrice": 3500},
  {"name": "JEMBE BREAK GN PANA", "price": 4000, "buyPrice": 3500},
  {"name": "JEMBE BREAK PANGA BLACK", "price": 7500, "buyPrice": 5500},
  {"name": "JEMBE BREAK PANGA BLUE", "price": 8500, "buyPrice": 7000},
  {"name": "JEMBE BREAK PANGA RED", "price": 7500, "buyPrice": 5500},
  {"name": "JEMBE BREAK TVS", "price": 7000, "buyPrice": 6000},
  {"name": "JINO 12 SINORAY", "price": 8000, "buyPrice": 7000},
  {"name": "JINO GEAR BOX KING", "price": 15000, "buyPrice": 10000},
  {"name": "JINO GEAR BOX KINGLION", "price": 11000, "buyPrice": 8500},
  {"name": "JINO GEAR NO 3", "price": 5000, "buyPrice": 3000},
  {"name": "JINO GUTTA SINO T15", "price": 10000, "buyPrice": 8500},
  {"name": "JINO NO11,12 NA13", "price": 4000, "buyPrice": 3000},
  {"name": "JINO OIL COOLER GUTTA", "price": 6000, "buyPrice": 5000},
  {"name": "JINO OIL PUMP", "price": 5000, "buyPrice": 4000},
  {"name": "JINO STAR GUTA", "price": 5000, "buyPrice": 3500},
  {"name": "JINO STATER GN", "price": 5000, "buyPrice": 4000},
  {"name": "JINO STATER GUTA", "price": 13000, "buyPrice": 10000},
  {"name": "JINO T13", "price": 4000, "buyPrice": 3000},
  {"name": "JINO T14-17", "price": 10000, "buyPrice": 9000},
  {"name": "JINO T8", "price": 10000, "buyPrice": 9000},
  {"name": "JINO T9", "price": 10000, "buyPrice": 9000},
  {"name": "KATA CHAIN", "price": 6000, "buyPrice": 5000},
  {"name": "KATA CHAIN BAISKEL", "price": 2000, "buyPrice": 1000},
  {"name": "KATA UPEPO NDOGO", "price": 3000, "buyPrice": 2000},
  {"name": "KENGELE 2TONE", "price": 1800, "buyPrice": 1500},
  {"name": "KENGELE DIRA", "price": 1500, "buyPrice": 1300},
  {"name": "KENGELE PH", "price": 2000, "buyPrice": 1500},
  {"name": "KENGELE RAHISI", "price": 1000, "buyPrice": 700},
  {"name": "KERIA BM", "price": 35000, "buyPrice": 30000},
  {"name": "KERIA KINGLION", "price": 65000, "buyPrice": 58000},
  {"name": "KERIA MFUPA SINO", "price": 40000, "buyPrice": 35000},
  {"name": "KERIA MTB", "price": 9000, "buyPrice": 8000},
  {"name": "KERIA R SINO SILVER", "price": 28000, "buyPrice": 25000},
  {"name": "KERIA SET GN", "price": 45000, "buyPrice": 42000},
  {"name": "KERIA SINO MFUPA", "price": 40000, "buyPrice": 35000},
  {"name": "KERIA SINORAY BLACK", "price": 29000, "buyPrice": 26000},
  {"name": "KIBAO SINO", "price": 2000, "buyPrice": 1500},
  {"name": "KIBATI PLATE NO AUJIO", "price": 2500, "buyPrice": 2000},
  {"name": "KICK CC200 SINO", "price": 10000, "buyPrice": 9000},
  {"name": "KIFUA CHA CHINI BM", "price": 16000, "buyPrice": 13000},
  {"name": "KIFUA CHA CHINI CG", "price": 9000, "buyPrice": 8000},
  {"name": "KIFUA CHA CHINI GN", "price": 11000, "buyPrice": 9000},
  {"name": "KIFUA CHA JUU GN", "price": 9000, "buyPrice": 7500},
  {"name": "KIFUA ENGINE SINO", "price": 11000, "buyPrice": 9000},
  {"name": "KIFUA FULLY CC200", "price": 260000, "buyPrice": 240000},
  {"name": "KIFUA JUU BM", "price": 15500, "buyPrice": 12000},
  {"name": "KIFUA PH", "price": 600, "buyPrice": 500},
  {"name": "KIFUA SINO", "price": 10000, "buyPrice": 9000},
  {"name": "KIKI SHAFT BM G5", "price": 6000, "buyPrice": 5000},
  {"name": "KIKI SHAFTI BM", "price": 9000, "buyPrice": 7000},
  {"name": "KIKI SHAFTI GN", "price": 6000, "buyPrice": 5000},
  {"name": "KIKI STATER BM", "price": 6000, "buyPrice": 5000},
  {"name": "KIKI STATER CG", "price": 3500, "buyPrice": 3000},
  {"name": "KIKI STATER GN", "price": 3500, "buyPrice": 3000},
  {"name": "KIKI STATER GUTA BOLT2", "price": 6500, "buyPrice": 6000},
  {"name": "KIKI STATER GUTA SINO", "price": 13000, "buyPrice": 12000},
  {"name": "KIKI STATER KINGLION", "price": 8000, "buyPrice": 7000},
  {"name": "KIKI STATER XL", "price": 7000, "buyPrice": 6000},
  {"name": "KITI MTB KID", "price": 7500, "buyPrice": 6500},
  {"name": "KITI MTB NYATI", "price": 8500, "buyPrice": 7000},
  {"name": "KITI MTB PANA ORG", "price": 12000, "buyPrice": 10000},
  {"name": "KITI MTB PLANET", "price": 7000, "buyPrice": 6000},
  {"name": "KITI MTB RAHISI", "price": 6000, "buyPrice": 5000},
  {"name": "KITI PH BATANI", "price": 8500, "buyPrice": 6000},
  {"name": "KITI SEWA", "price": 6500, "buyPrice": 6000},
  {"name": "KITI TOTO", "price": 5000, "buyPrice": 4200},
  {"name": "KOKI MAFUTA BM", "price": 3500, "buyPrice": 2500},
  {"name": "KOKI MAFUTA CG", "price": 3500, "buyPrice": 2500},
  {"name": "KOKI MAFUTA FUNGUO", "price": 5000, "buyPrice": 4000},
  {"name": "KOKI MAFUTA GN", "price": 3500, "buyPrice": 3000},
  {"name": "KOKI MAFUTA GUTA", "price": 5000, "buyPrice": 3500},
  {"name": "KOKI MAFUTA GUTA SINO", "price": 4000, "buyPrice": 3300},
  {"name": "KOKI MAFUTA TVS", "price": 1500, "buyPrice": 1000},
  {"name": "KOKI OIL FULL NO24", "price": 1500, "buyPrice": 1000},
  {"name": "KOKI OIL NO24", "price": 500, "buyPrice": 400},
  {"name": "LAKE OIL", "price": 6500, "buyPrice": 5250},
  {"name": "LOCK CABLE GN", "price": 300, "buyPrice": 200},
  {"name": "LOCK CHAIN GN", "price": 300, "buyPrice": 100},
  {"name": "LOCK CRANK", "price": 500, "buyPrice": 200},
  {"name": "LOCK MLANGO GUTA", "price": 5000, "buyPrice": 4000},
  {"name": "LOCK PAD", "price": 500, "buyPrice": 400},
  {"name": "LOCK SET SINO MAYAI", "price": 22000, "buyPrice": 19000},
  {"name": "LOCK SET BM", "price": 15000, "buyPrice": 13000},
  {"name": "LOCK SET GN", "price": 8000, "buyPrice": 7000},
  {"name": "LOCK SET KINGLION", "price": 25000, "buyPrice": 20000},
  {"name": "LOCK SET SINO 250", "price": 22000, "buyPrice": 20000},
  {"name": "LOCK SET SINO KAWAIDA", "price": 17000, "buyPrice": 15000},
  {"name": "LOCK SIDE COVER", "price": 2500, "buyPrice": 2000},
  {"name": "LOCK SPOKET GN", "price": 500, "buyPrice": 300},
  {"name": "LOCK SPORKET BM", "price": 500, "buyPrice": 200},
  {"name": "LOCK VALVE", "price": 300, "buyPrice": 200},
  {"name": "LUBEX OIL NO 140/90", "price": 9000, "buyPrice": 8500},
  {"name": "MADFLAP BLUE", "price": 2000, "buyPrice": 1500},
  {"name": "MADFLAP F MIX", "price": 2000, "buyPrice": 2000},
  {"name": "MADFLAP R SINO", "price": 2000, "buyPrice": 1500},
  {"name": "MADFLAP RED", "price": 2000, "buyPrice": 1500},
  {"name": "MADFLAP SINO NEW", "price": 2000, "buyPrice": 1500},
  {"name": "MADFLAP YELLOW", "price": 2000, "buyPrice": 1500},
  {"name": "MADFLUP GREEN", "price": 2000, "buyPrice": 1500},
  {"name": "MADFLUP SINORAY 3D", "price": 2000, "buyPrice": 1700},
  {"name": "MADGADI", "price": 8000, "buyPrice": 6000},
  {"name": "MADGUD CHOPA BM", "price": 15000, "buyPrice": 12000},
  {"name": "MADGUD CHUMA AUJIO BLACK R", "price": 15000, "buyPrice": 13000},
  {"name": "MADGUD CHUMA AUJIO BLUE R", "price": 15000, "buyPrice": 13000},
  {"name": "MADGUD CHUMA AUJIO RED R", "price": 14000, "buyPrice": 13000},
  {"name": "MADGUD CHUMA AUJIO SILVER R", "price": 15000, "buyPrice": 13000},
  {"name": "MADGUD CHUMA BM BLACK F", "price": 17000, "buyPrice": 15000},
  {"name": "MADGUD CHUMA F", "price": 10000, "buyPrice": 9000},
  {"name": "MADGUD CHUMA XL BLACK", "price": 19000, "buyPrice": 18000},
  {"name": "MADGUD CHUMA XL BLUE", "price": 19000, "buyPrice": 18000},
  {"name": "MADGUD CHUMA XL RED", "price": 19000, "buyPrice": 18000},
  {"name": "MADGUD COBRA BLACK", "price": 21000, "buyPrice": 17000},
  {"name": "MADGUD COBRA RED", "price": 21000, "buyPrice": 17000},
  {"name": "MADGUD F CG", "price": 12000, "buyPrice": 10000},
  {"name": "MADGUD F GUTA SINO", "price": 19000, "buyPrice": 17000},
  {"name": "MADGUD F TVS BLACK", "price": 17000, "buyPrice": 15000},
  {"name": "MADGUD F TVS BLUE", "price": 17000, "buyPrice": 15000},
  {"name": "MADGUD F TVS RED", "price": 17000, "buyPrice": 15000},
  {"name": "MADGUD GN PLASTIC R", "price": 3000, "buyPrice": 2000},
  {"name": "MADGUD MTB NDEFU", "price": 5000, "buyPrice": 4000},
  {"name": "MADGUD MTB SAMAKI", "price": 5000, "buyPrice": 3500},
  {"name": "MADGUD PLASTIC BLACK F", "price": 17000, "buyPrice": 15000},
  {"name": "MADGUD PLASTIC BLACK KAWAIDA", "price": 17000, "buyPrice": 14000},
  {"name": "MADGUD PLASTIC DOLPHIN", "price": 7000, "buyPrice": 4000},
  {"name": "MADGUD PLASTIC F RED", "price": 17000, "buyPrice": 15000},
  {"name": "MADGUD PLASTIC MSTARI KAPORI BLK", "price": 17000, "buyPrice": 14000},
  {"name": "MADGUD PLASTIC MSTARI KAPORI RED", "price": 17000, "buyPrice": 14000},
  {"name": "MADGUD PLASTIC SHAVU BLACK F", "price": 17000, "buyPrice": 16000},
  {"name": "MADGUD PLASTIC SHAVU RED F", "price": 17000, "buyPrice": 16000},
  {"name": "MADGUD R CHUMA", "price": 10000, "buyPrice": 9000},
  {"name": "MADGUD SINO KAPORI BLACK R", "price": 19000, "buyPrice": 16500},
  {"name": "MADGUD SINO KAPORI RED R", "price": 19000, "buyPrice": 16500},
  {"name": "MADGUD SINO NEW", "price": 17000, "buyPrice": 15000},
  {"name": "MADGUD XL PLASTIC F", "price": 9000, "buyPrice": 8000},
  {"name": "MAEMBE", "price": 13000, "buyPrice": 11000},
  {"name": "MAFTA BREAK BATI", "price": 2500, "buyPrice": 2375},
  {"name": "MAFUTA BREAK", "price": 1600, "buyPrice": 1400},
  {"name": "MAGNETO COIL BM", "price": 16000, "buyPrice": 14000},
  {"name": "MAGNETO COIL GUTA", "price": 17000, "buyPrice": 14000},
  {"name": "MAGNETO COIL GUTA SINO", "price": 24000, "buyPrice": 22000},
  {"name": "MAGNETO COIL GUTTA T18CC", "price": 28000, "buyPrice": 24000},
  {"name": "MAGNETO COIL KID", "price": 8500, "buyPrice": 7000},
  {"name": "MAGNETO COIL KINGLION", "price": 15000, "buyPrice": 13500},
  {"name": "MAGNETO COIL RGM", "price": 10000, "buyPrice": 9000},
  {"name": "MAGNETO COIL SINO", "price": 18000, "buyPrice": 16000},
  {"name": "MAGNETO COIL TAW", "price": 14000, "buyPrice": 13000},
  {"name": "MAGNETO COIL TOP", "price": 12000, "buyPrice": 11000},
  {"name": "MAGNETO COIL TVS", "price": 16000, "buyPrice": 14000},
  {"name": "MAGNETO COIL YUAO", "price": 8500, "buyPrice": 8000},
  {"name": "MAGNETO COVER COIL KING", "price": 27000, "buyPrice": 24000},
  {"name": "MAGNETO SMAKU CC200", "price": 20000, "buyPrice": 18000},
  {"name": "MAGNETO SMAKU GN", "price": 12500, "buyPrice": 11500},
  {"name": "MAGNETO SMAKU KING", "price": 17000, "buyPrice": 15000},
  {"name": "MAGNETO SMAKU SINO GN", "price": 20000, "buyPrice": 18000},
  {"name": "MAGNETO SMAKU SINO GUTA", "price": 35000, "buyPrice": 30000},
  {"name": "MAGNETO SUMAKU BM 150", "price": 35000, "buyPrice": 32000},
  {"name": "MAGNETO SUMAKU KINGLION", "price": 17000, "buyPrice": 15000},
  {"name": "MAIN FORD BM", "price": 3500, "buyPrice": 2500},
  {"name": "MAIN FORD GN", "price": 2000, "buyPrice": 1800},
  {"name": "MAIN FORD GUTA", "price": 2500, "buyPrice": 2000},
  {"name": "MAIN FORD SINO", "price": 4000, "buyPrice": 3000},
  {"name": "MAJI BETRI BARID", "price": 17000, "buyPrice": 14000},
  {"name": "MASHINE BULB", "price": 165000, "buyPrice": 150000},
  {"name": "MASIKIO CG", "price": 1200, "buyPrice": 800},
  {"name": "MASIKIO INDICATOR GN", "price": 1200, "buyPrice": 900},
  {"name": "MASIKIO PH BREAK", "price": 15000, "buyPrice": 13000},
  {"name": "MASK", "price": 8000, "buyPrice": 6000},
  {"name": "MASKIO PH", "price": 12000, "buyPrice": 10600},
  {"name": "MASKIO TAA F", "price": 6000, "buyPrice": 5000},
  {"name": "MASKIO TAA MAYAI SINO BLACK", "price": 8000, "buyPrice": 7000},
  {"name": "MASTER GUTA SINO F", "price": 22000, "buyPrice": 20000},
  {"name": "MBERA NDEFU", "price": 500, "buyPrice": 400},
  {"name": "MBERA NO 10 BLUE", "price": 1000, "buyPrice": 700},
  {"name": "MBERA NO 10 GOLD", "price": 1000, "buyPrice": 700},
  {"name": "MBERA NO 10 NDEFU", "price": 500, "buyPrice": 300},
  {"name": "MBERA NO 10 NDEFU RANGI", "price": 1000, "buyPrice": 700},
  {"name": "MBERA NO 13 NDEFU", "price": 500, "buyPrice": 300},
  {"name": "MENO SET GUTTA", "price": 13000, "buyPrice": 10000},
  {"name": "MFUNIKO COVER COIL", "price": 2500, "buyPrice": 2000},
  {"name": "MFUNIKO OIL BM", "price": 1200, "buyPrice": 1000},
  {"name": "MFUNIKO OIL TVS", "price": 2000, "buyPrice": 1000},
  {"name": "MFUNIKO TANG BM", "price": 6000, "buyPrice": 5000},
  {"name": "MFUNIKO TANG CG", "price": 3500, "buyPrice": 2500},
  {"name": "MFUNIKO TANG GN", "price": 3500, "buyPrice": 3000},
  {"name": "MFUNIKO TANG TVS", "price": 6000, "buyPrice": 5000},
  {"name": "MFUNIKO TANG YAI", "price": 8000, "buyPrice": 7000},
  {"name": "MFUNIKO TANK GUTA", "price": 10000, "buyPrice": 8000},
  {"name": "MFUNIKO TANK MAYAYI", "price": 8000, "buyPrice": 7000},
  {"name": "MFUPA EXLETA GN", "price": 500, "buyPrice": 400},
  {"name": "MGONGO WA KUKU", "price": 5000, "buyPrice": 4000},
  {"name": "MIKONO BREAK ALMNM", "price": 4500, "buyPrice": 3600},
  {"name": "MIRA HOLDA BM LEFT", "price": 1500, "buyPrice": 1200},
  {"name": "MIRA HOLDA BM RIGHT", "price": 1500, "buyPrice": 1300},
  {"name": "MIRA HOLDA SET NEW", "price": 3000, "buyPrice": 2500},
  {"name": "MIRA HOLDA GN NEW", "price": 1500, "buyPrice": 1200},
  {"name": "MIRA HOLDA SINO", "price": 2000, "buyPrice": 1500},
  {"name": "MIRA HOLDA TVS", "price": 2000, "buyPrice": 1000},
  {"name": "MIRA HOLDER GUTTA", "price": 3500, "buyPrice": 3000},
  {"name": "MIRIJA PUMP", "price": 1000, "buyPrice": 750},
  {"name": "MIRROR HOLDA OLD GN", "price": 1200, "buyPrice": 900},
  {"name": "MIWANI", "price": 5000, "buyPrice": 4000},
  {"name": "MKAA CARBURATOR", "price": 300, "buyPrice": 150},
  {"name": "MKANDA BETTRY GN", "price": 500, "buyPrice": 300},
  {"name": "MKANDA SEAT GN", "price": 1500, "buyPrice": 1000},
  {"name": "MKASI BREAK PH", "price": 1000, "buyPrice": 760},
  {"name": "MKASI GN NO 17", "price": 18000, "buyPrice": 16000},
  {"name": "MKASI KINGLION", "price": 22000, "buyPrice": 19000},
  {"name": "MKASI KIUNO BM", "price": 32000, "buyPrice": 30000},
  {"name": "MKASI KIUNO GN NO19", "price": 18000, "buyPrice": 15000},
  {"name": "MKASI SINORAY", "price": 22000, "buyPrice": 19000},
  {"name": "MKIA BM F", "price": 1500, "buyPrice": 800},
  {"name": "MKIA BM R", "price": 1500, "buyPrice": 1000},
  {"name": "MKIA ZUCHU", "price": 20000, "buyPrice": 18000},
  {"name": "MOGAS CTN", "price": 235000, "buyPrice": 220000},
  {"name": "MWAMVULI TOYO", "price": 32000, "buyPrice": 29500},
  {"name": "NALI CHUMA", "price": 500, "buyPrice": 250},
  {"name": "NALI PLASTIC", "price": 500, "buyPrice": 250},
  {"name": "NAT SEAT GN", "price": 500, "buyPrice": 400},
  {"name": "NATI NO 17 NA 19", "price": 300, "buyPrice": 200},
  {"name": "NATI OIL BM", "price": 1500, "buyPrice": 1000},
  {"name": "NATI OIL NO17", "price": 300, "buyPrice": 200},
  {"name": "NATI SHOKUP GN", "price": 400, "buyPrice": 300},
  {"name": "NEMBO TANG GN", "price": 3000, "buyPrice": 2000},
  {"name": "NGAO BM", "price": 12000, "buyPrice": 8000},
  {"name": "NGAO LOVE", "price": 15000, "buyPrice": 13000},
  {"name": "NGAO RIFLECTOR PLASTIC", "price": 22000, "buyPrice": 20000},
  {"name": "NGAO SILVER SINO", "price": 25000, "buyPrice": 22000},
  {"name": "NGAO TAA F KING", "price": 18000, "buyPrice": 16000},
  {"name": "NGAO TVS", "price": 12000, "buyPrice": 8000},
  {"name": "OIL DUMU MAGIC PETROL", "price": 150000, "buyPrice": 130000},
  {"name": "OIL BRITON", "price": 6000, "buyPrice": 5000},
  {"name": "OIL COOLER GN", "price": 3000, "buyPrice": 2500},
  {"name": "OIL COOLER GUTA", "price": 4500, "buyPrice": 3500},
  {"name": "OIL COOLER GUTA SINO", "price": 11000, "buyPrice": 9000},
  {"name": "OIL COOLER SINO 150-18", "price": 10000, "buyPrice": 9000},
  {"name": "OIL DUMU MAGIC DESEL", "price": 150000, "buyPrice": 145000},
  {"name": "OIL DUMU RAHISI DESEL", "price": 140000, "buyPrice": 130000},
  {"name": "OIL DUMU RAHISI PETROL", "price": 140000, "buyPrice": 130000},
  {"name": "OIL MOGAS 1LT", "price": 13000, "buyPrice": 11000},
  {"name": "OIL N0 90", "price": 10000, "buyPrice": 9000},
  {"name": "OIL NGUVU", "price": 7500, "buyPrice": 6500},
  {"name": "OIL NO 40", "price": 125000, "buyPrice": 120000},
  {"name": "OIL NO 90", "price": 6000, "buyPrice": 5000},
  {"name": "OIL PUMP CBF KING", "price": 11000, "buyPrice": 10000},
  {"name": "OIL PUMP GN TAW", "price": 5000, "buyPrice": 4500},
  {"name": "OIL PUMP GN YUAO", "price": 4500, "buyPrice": 4000},
  {"name": "OIL PUMP GUTA SINO", "price": 10000, "buyPrice": 8000},
  {"name": "OIL PUMP KINGLION", "price": 6000, "buyPrice": 4000},
  {"name": "OIL RAHISI", "price": 5500, "buyPrice": 5000},
  {"name": "OIL SAL 20W50", "price": 8000, "buyPrice": 6500},
  {"name": "OIL SAL SEA40", "price": 7700, "buyPrice": 6500},
  {"name": "OIL SINORAY", "price": 8750, "buyPrice": 8300},
  {"name": "OIL TOP", "price": 6200, "buyPrice": 5500},
  {"name": "OIL TOTAL", "price": 10850, "buyPrice": 10000},
  {"name": "OKO BIG CTN", "price": 52000, "buyPrice": 45000},
  {"name": "OKO BIG SAL", "price": 2200, "buyPrice": 2000},
  {"name": "OKO NDOGO CTN", "price": 72000, "buyPrice": 54000},
  {"name": "OKO NDOGO SAL", "price": 1550, "buyPrice": 1400},
  {"name": "OPENA GEAR BM", "price": 5000, "buyPrice": 4000},
  {"name": "OPENA GEAR CBF", "price": 6000, "buyPrice": 5000},
  {"name": "OPENA GEAR CG", "price": 3500, "buyPrice": 2500},
  {"name": "OPENA GEAR GN", "price": 3500, "buyPrice": 2800},
  {"name": "OPENA GEAR GUTA", "price": 6000, "buyPrice": 5000},
  {"name": "OPENA GEAR KING", "price": 6000, "buyPrice": 5000},
  {"name": "OPENA GEAR SINO GN", "price": 6000, "buyPrice": 4000},
  {"name": "OPENA GEAR TVS", "price": 5000, "buyPrice": 4000},
  {"name": "ORXY", "price": 10850, "buyPrice": 9600},
  {"name": "ORXY CTN", "price": 260000, "buyPrice": 230000},
  {"name": "PASS BREAK GN", "price": 9000, "buyPrice": 7000},
  {"name": "PEDAL MTB", "price": 3500, "buyPrice": 2600},
  {"name": "PEDAL MTB ALMNM", "price": 5000, "buyPrice": 4000},
  {"name": "PEDAL MTB MSUMARI MDOGO", "price": 3500, "buyPrice": 2700},
  {"name": "PEDAL MTB SKY", "price": 3000, "buyPrice": 2400},
  {"name": "PEDAL PH", "price": 4000, "buyPrice": 3600},
  {"name": "PEDAL SEWA", "price": 3000, "buyPrice": 2300},
  {"name": "PEDAL TOTO", "price": 3000, "buyPrice": 2500},
  {"name": "PEDEL SILVER", "price": 8000, "buyPrice": 7000},
  {"name": "PINION SINO T11", "price": 20000, "buyPrice": 16000},
  {"name": "PINION T10", "price": 27000, "buyPrice": 24000},
  {"name": "PINION T11 NDEFU", "price": 10000, "buyPrice": 8500},
  {"name": "PINION T12", "price": 10000, "buyPrice": 9000},
  {"name": "PINION T13 NDEFU", "price": 10000, "buyPrice": 9000},
  {"name": "PINION T17", "price": 17000, "buyPrice": 15000},
  {"name": "PIPE CALP", "price": 3500, "buyPrice": 3000},
  {"name": "PIPE HYDROLIC GUTA NDEFU", "price": 5000, "buyPrice": 4000},
  {"name": "PIPE HYDROLIC GUTA FUPI", "price": 5000, "buyPrice": 4000},
  {"name": "PIPE SHOKUP BM", "price": 20000, "buyPrice": 18000},
  {"name": "PISTON KITI AUJW", "price": 8000, "buyPrice": 6500},
  {"name": "PISTON 180 SINO SET", "price": 170000, "buyPrice": 15000},
  {"name": "PISTON CC200 SINO SET", "price": 20000, "buyPrice": 19000},
  {"name": "PISTON KIT 150 TVS", "price": 7500, "buyPrice": 6000},
  {"name": "PISTON KIT 150+", "price": 6000, "buyPrice": 5000},
  {"name": "PISTON KIT 150++", "price": 6000, "buyPrice": 5000},
  {"name": "PISTON KIT AUJIO 125", "price": 8000, "buyPrice": 6000},
  {"name": "PISTON KIT BMX 125", "price": 7500, "buyPrice": 6000},
  {"name": "PISTON KIT CBF 150", "price": 12000, "buyPrice": 11000},
  {"name": "PISTON KITI BM 150 ++", "price": 6000, "buyPrice": 5000},
  {"name": "PISTON KITI CC200 SINO ONLY", "price": 10000, "buyPrice": 9000},
  {"name": "PISTON KITI 125 BMX +", "price": 7500, "buyPrice": 6000},
  {"name": "PISTON KITI 125 BMX ++", "price": 7500, "buyPrice": 6000},
  {"name": "PISTON KITI 125 GN", "price": 6000, "buyPrice": 5000},
  {"name": "PISTON KITI 125 TAW", "price": 8000, "buyPrice": 7000},
  {"name": "PISTON KITI 125 TVS", "price": 7500, "buyPrice": 6000},
  {"name": "PISTON KITI 150 YUAO", "price": 6000, "buyPrice": 5500},
  {"name": "PISTON KITI BM 150 PLUS1", "price": 7000, "buyPrice": 6000},
  {"name": "PISTON KITI CC200 KAWAIDA", "price": 10000, "buyPrice": 8000},
  {"name": "PISTON KITI KING 150", "price": 10000, "buyPrice": 9000},
  {"name": "PISTON KITI KING CBF", "price": 16000, "buyPrice": 14000},
  {"name": "PISTON KITI KLP9A++", "price": 12000, "buyPrice": 10000},
  {"name": "PISTON KITI P9 KINGLION", "price": 11000, "buyPrice": 10000},
  {"name": "PISTON KITI SINO 150", "price": 9000, "buyPrice": 8000},
  {"name": "PISTON KITI SINO 250", "price": 11000, "buyPrice": 9000},
  {"name": "PISTON KITI TAW 150", "price": 8500, "buyPrice": 7500},
  {"name": "PISTON KITI TIMEN CHAIN", "price": 12000, "buyPrice": 10000},
  {"name": "PLATE CLUTCH GUTA", "price": 6000, "buyPrice": 4500},
  {"name": "PLATE CLUTCH KING", "price": 5000, "buyPrice": 4000},
  {"name": "PLATE CLUTCH TVS", "price": 3500, "buyPrice": 2500},
  {"name": "PLET DISC", "price": 1500, "buyPrice": 1000},
  {"name": "PLUG SINO TVS", "price": 2500, "buyPrice": 2000},
  {"name": "PLUG BM", "price": 1200, "buyPrice": 900},
  {"name": "PLUG BM TAW", "price": 1300, "buyPrice": 1000},
  {"name": "PLUG GENARETOR", "price": 1200, "buyPrice": 900},
  {"name": "PLUG GN", "price": 1000, "buyPrice": 800},
  {"name": "PLUG SINORAY", "price": 1200, "buyPrice": 900},
  {"name": "PLUG SPARK INDIA GN", "price": 1000, "buyPrice": 800},
  {"name": "PLUG TAW", "price": 1400, "buyPrice": 1100},
  {"name": "PLUG TVS BAJAJI", "price": 1200, "buyPrice": 900},
  {"name": "PLUG TVS CROCODILE", "price": 1300, "buyPrice": 1000},
  {"name": "PLUG TVS IRIDIUM", "price": 1300, "buyPrice": 1000},
  {"name": "PLUG TVS SPARK INDIA", "price": 1200, "buyPrice": 800},
  {"name": "PLUG TVS SONLIK", "price": 1200, "buyPrice": 800},
  {"name": "PRIZA PIPE", "price": 1500, "buyPrice": 1200},
  {"name": "PUMP BIG BLACK", "price": 11000, "buyPrice": 9000},
  {"name": "PUMP BIG PLASTIK", "price": 9000, "buyPrice": 7000},
  {"name": "PUMP BLAC NDOG", "price": 6000, "buyPrice": 5500},
  {"name": "PUMP MTUNGI", "price": 10000, "buyPrice": 9000},
  {"name": "PUMP T MTUNGI", "price": 5500, "buyPrice": 5000},
  {"name": "PUMP T NDOGO", "price": 4000, "buyPrice": 3500},
  {"name": "PUSH ROAD GN", "price": 2000, "buyPrice": 1500},
  {"name": "PUSH ROAD GUTA", "price": 6000, "buyPrice": 5000},
  {"name": "R P M CABLE GN", "price": 1200, "buyPrice": 1000},
  {"name": "RABA BREAK BLACK ALNKEY", "price": 10000, "buyPrice": 9000},
  {"name": "RABA BREAK CHOMEKA", "price": 9000, "buyPrice": 7200},
  {"name": "RABA BREAK PH", "price": 6000, "buyPrice": 4500},
  {"name": "RABA BREAK RAHISI ALNKEY", "price": 9000, "buyPrice": 7500},
  {"name": "RABA BREAK SPORT", "price": 6000, "buyPrice": 3500},
  {"name": "RABA FOOT REST BM", "price": 2500, "buyPrice": 1800},
  {"name": "RABA FOOT REST RANGI BM", "price": 4000, "buyPrice": 3000},
  {"name": "RABA TOP COVER BM", "price": 1000, "buyPrice": 600},
  {"name": "RADIO BIG FUNGUO", "price": 25000, "buyPrice": 22000},
  {"name": "RADIO BLUETOOTH TAXI", "price": 15000, "buyPrice": 13000},
  {"name": "RADIO SINO", "price": 21000, "buyPrice": 18000},
  {"name": "RADIO SPIKA ROUND", "price": 25000, "buyPrice": 23000},
  {"name": "RADIO TOP/KING", "price": 22000, "buyPrice": 20000},
  {"name": "REAR COVER RED SINO", "price": 19000, "buyPrice": 17000},
  {"name": "RECT FIRE SINO GN", "price": 6000, "buyPrice": 4000},
  {"name": "RECT FIRE SINO GUTA", "price": 10000, "buyPrice": 8000},
  {"name": "RECTFIRE BM", "price": 8000, "buyPrice": 6000},
  {"name": "RECTFIRE GN", "price": 3500, "buyPrice": 3000},
  {"name": "RECTFIRE GUTA", "price": 8000, "buyPrice": 7000},
  {"name": "RECTFIRE KINGLION", "price": 6000, "buyPrice": 4000},
  {"name": "RECTFIRE TAW", "price": 5000, "buyPrice": 4000},
  {"name": "RECTFIRE TVS 150", "price": 8000, "buyPrice": 7000},
  {"name": "RECTIFIER SINO 150", "price": 6000, "buyPrice": 5000},
  {"name": "RECTIFIRE BM G5", "price": 10000, "buyPrice": 9000},
  {"name": "REFLCTOR WAKA", "price": 3500, "buyPrice": 3000},
  {"name": "REJECTOR", "price": 110000, "buyPrice": 100000},
  {"name": "RELAY", "price": 3000, "buyPrice": 2500},
  {"name": "RELAY BM", "price": 6000, "buyPrice": 4000},
  {"name": "RELAY BMX125", "price": 10000, "buyPrice": 6000},
  {"name": "RELAY RGM", "price": 3500, "buyPrice": 2500},
  {"name": "RELAY SINO", "price": 5000, "buyPrice": 4000},
  {"name": "REPAIR KITI BM", "price": 3000, "buyPrice": 2500},
  {"name": "REPEA KIT GN", "price": 2000, "buyPrice": 1500},
  {"name": "RIFLECTER MSHALE", "price": 1000, "buyPrice": 760},
  {"name": "RIFLECTOR NO 10 SINO", "price": 700, "buyPrice": 500},
  {"name": "RIFLECTOR NO10", "price": 500, "buyPrice": 300},
  {"name": "RIFLECTOR NO8", "price": 500, "buyPrice": 300},
  {"name": "RIFLECTOR SHOKUP", "price": 500, "buyPrice": 300},
  {"name": "RIM ALLM SZ20", "price": 6500, "buyPrice": 6000},
  {"name": "RIM BM F BLACK", "price": 65000, "buyPrice": 58000},
  {"name": "RIM BM F SILVER", "price": 65000, "buyPrice": 58000},
  {"name": "RIM BM R BLACK", "price": 65000, "buyPrice": 58000},
  {"name": "RIM BM R SILVER", "price": 65000, "buyPrice": 58000},
  {"name": "RIM CG", "price": 66000, "buyPrice": 65000},
  {"name": "RIM GUTA", "price": 40000, "buyPrice": 37000},
  {"name": "RIM MTB ALMNM", "price": 10000, "buyPrice": 8000},
  {"name": "RIM MTB SZ24", "price": 9000, "buyPrice": 7500},
  {"name": "RIM MTB SZ26 CHUMA", "price": 11000, "buyPrice": 8500},
  {"name": "RIM PANGA 10 R", "price": 60000, "buyPrice": 55000},
  {"name": "RIM PANGA 12 F", "price": 68000, "buyPrice": 62000},
  {"name": "RIM PANGA 12 R", "price": 70000, "buyPrice": 64000},
  {"name": "RIM PANGA 21 F", "price": 80000, "buyPrice": 75000},
  {"name": "RIM PANGA 21 R", "price": 85000, "buyPrice": 78000},
  {"name": "RIM PANGA 3 F", "price": 68000, "buyPrice": 62000},
  {"name": "RIM PANGA 3 OLD F", "price": 60000, "buyPrice": 55000},
  {"name": "RIM PANGA 3 OLD R", "price": 60000, "buyPrice": 55000},
  {"name": "RIM PANGA 3 R", "price": 70000, "buyPrice": 64000},
  {"name": "RIM PANGA 5 F", "price": 62000, "buyPrice": 58000},
  {"name": "RIM PANGA 5 R", "price": 65000, "buyPrice": 60000},
  {"name": "RIM PH F", "price": 9000, "buyPrice": 7500},
  {"name": "RIM PH TURB0 R", "price": 11000, "buyPrice": 9000},
  {"name": "RIM SPORT SZ26/27", "price": 10000, "buyPrice": 8500},
  {"name": "RIM SZ27", "price": 12000, "buyPrice": 10000},
  {"name": "RING PISTON 125", "price": 2500, "buyPrice": 1800},
  {"name": "RING PISTON 150 KING", "price": 5000, "buyPrice": 4000},
  {"name": "RING PISTON 150 SINO", "price": 7000, "buyPrice": 6000},
  {"name": "RING PISTON 150 TAW", "price": 3500, "buyPrice": 3000},
  {"name": "RING PISTON 150 TOP V6", "price": 2500, "buyPrice": 1900},
  {"name": "RING PISTON 150 YUAO+", "price": 2500, "buyPrice": 1800},
  {"name": "RING PISTON 150++", "price": 2500, "buyPrice": 2000},
  {"name": "RING PISTON 180 SINO ONLY", "price": 8000, "buyPrice": 7000},
  {"name": "RING PISTON 180-6 SINO", "price": 8000, "buyPrice": 7000},
  {"name": "RING PISTON 250 GUTA", "price": 3500, "buyPrice": 2500},
  {"name": "RING PISTON 250 SINO", "price": 9000, "buyPrice": 8000},
  {"name": "RING PISTON AUJIO", "price": 4000, "buyPrice": 3000},
  {"name": "RING PISTON BM 150", "price": 3500, "buyPrice": 2000},
  {"name": "RING PISTON BMX125", "price": 3500, "buyPrice": 3000},
  {"name": "RING PISTON CBF", "price": 6000, "buyPrice": 5000},
  {"name": "RING PISTON CC200", "price": 3500, "buyPrice": 2500},
  {"name": "RING PISTON GUTA 250 SINO", "price": 9000, "buyPrice": 8000},
  {"name": "RING PISTON KING P9A", "price": 6000, "buyPrice": 5000},
  {"name": "RING PISTON KINGLION T/CHAIN", "price": 7000, "buyPrice": 6000},
  {"name": "RING PISTON P9 YUAO", "price": 3500, "buyPrice": 3000},
  {"name": "RING PISTON RGM 250", "price": 3500, "buyPrice": 3000},
  {"name": "RING PISTON SINO GUTA CC200", "price": 8000, "buyPrice": 7000},
  {"name": "RING PISTON SP", "price": 3500, "buyPrice": 2500},
  {"name": "RING PISTON TVS", "price": 4000, "buyPrice": 2700},
  {"name": "RIVAS GUTA SINO 250", "price": 82000, "buyPrice": 76000},
  {"name": "RIVAS KAWAIDA", "price": 65000, "buyPrice": 50000},
  {"name": "ROLA 152312", "price": 1500, "buyPrice": 1000},
  {"name": "ROLA 152712", "price": 2000, "buyPrice": 1500},
  {"name": "ROLA BEARING MTB", "price": 400, "buyPrice": 250},
  {"name": "ROLA BEARING MTB BIG", "price": 700, "buyPrice": 450},
  {"name": "ROLA COVER 1010", "price": 1000, "buyPrice": 800},
  {"name": "ROLA GOLOLI MTB", "price": 300, "buyPrice": 175},
  {"name": "ROLA PIPE", "price": 6000, "buyPrice": 5000},
  {"name": "ROLA SAPLAY R", "price": 500, "buyPrice": 350},
  {"name": "RPM CABLE BM", "price": 1700, "buyPrice": 1400},
  {"name": "RPM CABLE GN", "price": 1300, "buyPrice": 1000},
  {"name": "RPM SHAFT", "price": 1500, "buyPrice": 1000},
  {"name": "SAHAN MTB BIG KIJIVU", "price": 10000, "buyPrice": 8000},
  {"name": "SAHAN MTB NDOGO", "price": 10000, "buyPrice": 8000},
  {"name": "SAHAN PH", "price": 8500, "buyPrice": 7200},
  {"name": "SAHAN SEWA", "price": 8000, "buyPrice": 7200},
  {"name": "SAHANI BMX", "price": 18000, "buyPrice": 12000},
  {"name": "SAPLAY F", "price": 2500, "buyPrice": 1800},
  {"name": "SAPLAY R", "price": 4500, "buyPrice": 4000},
  {"name": "SAPLAY R BIG", "price": 6000, "buyPrice": 4000},
  {"name": "SAPOTA TOTO", "price": 6500, "buyPrice": 5200},
  {"name": "SAPOTA TOTO WAKA", "price": 6500, "buyPrice": 5200},
  {"name": "SAPRESA BM", "price": 1200, "buyPrice": 1000},
  {"name": "SAPRESA GN", "price": 500, "buyPrice": 350},
  {"name": "SAPRESA NGK", "price": 8500, "buyPrice": 7500},
  {"name": "SAPRESA PLUG", "price": 500, "buyPrice": 300},
  {"name": "SEAL 32-44", "price": 500, "buyPrice": 300},
  {"name": "SEAL 14-28", "price": 500, "buyPrice": 300},
  {"name": "SEAL 16-28", "price": 500, "buyPrice": 300},
  {"name": "SEAL 20-34", "price": 500, "buyPrice": 300},
  {"name": "SEAL 20-35", "price": 500, "buyPrice": 200},
  {"name": "SEAL 25-52", "price": 4500, "buyPrice": 3000},
  {"name": "SEAL 27-37 CG", "price": 1200, "buyPrice": 700},
  {"name": "SEAL 27-38", "price": 1500, "buyPrice": 800},
  {"name": "SEAL 27-52", "price": 3000, "buyPrice": 2000},
  {"name": "SEAL 29-38", "price": 1500, "buyPrice": 1000},
  {"name": "SEAL 30-40", "price": 750, "buyPrice": 500},
  {"name": "SEAL 30-42", "price": 750, "buyPrice": 400},
  {"name": "SEAL 31-43", "price": 500, "buyPrice": 300},
  {"name": "SEAL 32/43", "price": 500, "buyPrice": 300},
  {"name": "SEAL 42-55", "price": 3000, "buyPrice": 2000},
  {"name": "SEAL 50-63", "price": 3000, "buyPrice": 2000},
  {"name": "SEAL 55 -75", "price": 3000, "buyPrice": 2000},
  {"name": "SEAL BM PC", "price": 600, "buyPrice": 500},
  {"name": "SEAL GEAR LIVER BM", "price": 500, "buyPrice": 250},
  {"name": "SEAL GUTA 30-47", "price": 2500, "buyPrice": 2000},
  {"name": "SEAL GUTA MIX", "price": 1500, "buyPrice": 500},
  {"name": "SEAL KIOO GN", "price": 1000, "buyPrice": 800},
  {"name": "SEAL KIT GN", "price": 1200, "buyPrice": 900},
  {"name": "SEAL KITI BM", "price": 1500, "buyPrice": 1000},
  {"name": "SEAL MIGUU SINO", "price": 4500, "buyPrice": 3800},
  {"name": "SEAL SHOKUP 31/43 PAIR", "price": 1000, "buyPrice": 600},
  {"name": "SEAL SHOKUP CG", "price": 600, "buyPrice": 450},
  {"name": "SEAL SHOKUP GUTA SINO", "price": 4500, "buyPrice": 3800},
  {"name": "SEAL SHOKUP TVS", "price": 600, "buyPrice": 450},
  {"name": "SEAL WATER PUMP", "price": 5000, "buyPrice": 4000},
  {"name": "SEAT BM", "price": 30000, "buyPrice": 25000},
  {"name": "SEAT CG", "price": 25000, "buyPrice": 20000},
  {"name": "SEAT COVER BALL", "price": 4000, "buyPrice": 3500},
  {"name": "SEAT COVER GN", "price": 3500, "buyPrice": 3000},
  {"name": "SEAT COVER KINGLION", "price": 4000, "buyPrice": 3000},
  {"name": "SEAT COVER PH", "price": 1000, "buyPrice": 600},
  {"name": "SEAT HYROD", "price": 39000, "buyPrice": 35000},
  {"name": "SEAT KING GN", "price": 40000, "buyPrice": 38000},
  {"name": "SEAT SINO KAWAIDA", "price": 35000, "buyPrice": 31000},
  {"name": "SEAT SINO YAI", "price": 40000, "buyPrice": 38000},
  {"name": "SEAT SINORAY UPELE", "price": 38000, "buyPrice": 34000},
  {"name": "SELECTA GEAR", "price": 1500, "buyPrice": 1000},
  {"name": "SELECTOR GEAR FULL", "price": 2500, "buyPrice": 1500},
  {"name": "SENSA GEAR CC 200", "price": 5000, "buyPrice": 3500},
  {"name": "SENSER GEAR GN", "price": 2000, "buyPrice": 1500},
  {"name": "SENSER GEAR GUTTA", "price": 4500, "buyPrice": 3500},
  {"name": "SENSER REJETA GUTA", "price": 4000, "buyPrice": 3000},
  {"name": "SHAFT SEHEWA", "price": 4500, "buyPrice": 3500},
  {"name": "SHAFT SPORKET BM 5G", "price": 6000, "buyPrice": 4000},
  {"name": "SHAFT SPORKET GUTA SINO", "price": 9000, "buyPrice": 7000},
  {"name": "SHAFT STAND BIG", "price": 1500, "buyPrice": 1200},
  {"name": "SHAFTI SPORKET BM", "price": 5500, "buyPrice": 3800},
  {"name": "SHAFTI SPORKET GN", "price": 3500, "buyPrice": 2500},
  {"name": "SHINGO MTB", "price": 3500, "buyPrice": 3000},
  {"name": "SHOCK UP RUBBER BM", "price": 2500, "buyPrice": 1600},
  {"name": "SHOKUP BM F", "price": 65000, "buyPrice": 60000},
  {"name": "SHOKUP CG F", "price": 48000, "buyPrice": 45000},
  {"name": "SHOKUP F GUTA SINO", "price": 185000, "buyPrice": 168000},
  {"name": "SHOKUP F SANMOTO", "price": 65000, "buyPrice": 62000},
  {"name": "SHOKUP F TVS", "price": 65000, "buyPrice": 55000},
  {"name": "SHOKUP GN F", "price": 65000, "buyPrice": 55000},
  {"name": "SHOKUP GUTA KAVU", "price": 50000, "buyPrice": 45000},
  {"name": "SHOKUP KINGLION GN F", "price": 65000, "buyPrice": 60000},
  {"name": "SHOKUP KINGLION R", "price": 39000, "buyPrice": 36000},
  {"name": "SHOKUP MTB TRED", "price": 25000, "buyPrice": 23000},
  {"name": "SHOKUP R APSONIC", "price": 35000, "buyPrice": 33000},
  {"name": "SHOKUP R BM", "price": 35000, "buyPrice": 31000},
  {"name": "SHOKUP RNSINO BLACK", "price": 38000, "buyPrice": 35000},
  {"name": "SHOKUP R DABLE SPRING GN", "price": 35000, "buyPrice": 31000},
  {"name": "SHOKUP R SANMOTO", "price": 40000, "buyPrice": 35000},
  {"name": "SHOKUP R SINO SILVER", "price": 38000, "buyPrice": 35000},
  {"name": "SHOKUP R V6", "price": 35000, "buyPrice": 30000},
  {"name": "SHOKUP SINO KAWAIDA F", "price": 80000, "buyPrice": 72000},
  {"name": "SHOKUP SINO MAYAI F", "price": 80000, "buyPrice": 72000},
  {"name": "SHOKUP TVS 125 R", "price": 36000, "buyPrice": 30000},
  {"name": "SHOKUP XL", "price": 36000, "buyPrice": 33000},
  {"name": "SHOW SHOKUP KING", "price": 5000, "buyPrice": 4000},
  {"name": "SHOW SHOKUP KING SILVER", "price": 4000, "buyPrice": 3000},
  {"name": "SHOW SHOKUP SINO YAI", "price": 12000, "buyPrice": 10000},
  {"name": "SHOW SHOKUP SINORAY BLK", "price": 5000, "buyPrice": 4000},
  {"name": "SHOW SHOKUP SINORAY SILVER", "price": 5000, "buyPrice": 3000},
  {"name": "SHOW TAA SINO BLACK", "price": 10000, "buyPrice": 9000},
  {"name": "SHOW YA TAA SINO RED", "price": 10000, "buyPrice": 9000},
  {"name": "SIDE COVER 125 SILVER BM", "price": 9000, "buyPrice": 8000},
  {"name": "SIDE COVER BM X150 SILVER", "price": 9000, "buyPrice": 8000},
  {"name": "SIDE COVER KING FLOWER BLK", "price": 13000, "buyPrice": 12000},
  {"name": "SIDE COVER SINO YAI BLACK", "price": 16000, "buyPrice": 14000},
  {"name": "SIDE COVER 125 BM BLACK NEW", "price": 9000, "buyPrice": 8000},
  {"name": "SIDE COVER 150 BM BLACK NEW", "price": 9000, "buyPrice": 8000},
  {"name": "SIDE COVER 180 SHAVU BLACK KAWAIDA", "price": 18000, "buyPrice": 15000},
  {"name": "SIDE COVER 180 SINO BLACK", "price": 13000, "buyPrice": 11500},
  {"name": "SIDE COVER 180 SINO RED", "price": 13000, "buyPrice": 11500},
  {"name": "SIDE COVER AUJW BLK", "price": 6000, "buyPrice": 4000},
  {"name": "SIDE COVER AUJW RED", "price": 6000, "buyPrice": 4000},
  {"name": "SIDE COVER BJ100 BLK NA RED", "price": 10000, "buyPrice": 7000},
  {"name": "SIDE COVER BLACK BM", "price": 10000, "buyPrice": 7300},
  {"name": "SIDE COVER BM 150 BLACK", "price": 10000, "buyPrice": 8000},
  {"name": "SIDE COVER BM NEW BLACK", "price": 11000, "buyPrice": 9500},
  {"name": "SIDE COVER BM150 RED", "price": 10000, "buyPrice": 9000},
  {"name": "SIDE COVER BMX", "price": 12000, "buyPrice": 9000},
  {"name": "SIDE COVER CG BLACK", "price": 6500, "buyPrice": 4500},
  {"name": "SIDE COVER CG RED", "price": 6500, "buyPrice": 4500},
  {"name": "SIDE COVER GN 125 BLACK", "price": 5500, "buyPrice": 4000},
  {"name": "SIDE COVER GN 125 RED", "price": 5500, "buyPrice": 4000},
  {"name": "SIDE COVER GN 150 BLACK", "price": 5500, "buyPrice": 4000},
  {"name": "SIDE COVER GN 150 RED", "price": 5500, "buyPrice": 4500},
  {"name": "SIDE COVER GN BLUE", "price": 5000, "buyPrice": 4000},
  {"name": "SIDE COVER GN TAW", "price": 7000, "buyPrice": 6500},
  {"name": "SIDE COVER GUTA", "price": 45000, "buyPrice": 40000},
  {"name": "SIDE COVER HJ 125 BLACK", "price": 5500, "buyPrice": 5500},
  {"name": "SIDE COVER HJ 125 RED", "price": 6500, "buyPrice": 4500},
  {"name": "SIDE COVER HLX 125 BLACK", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER HLX 125 BLUE", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER HLX 125 RED", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER HLX 150 5GEAR BLACK", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER HLX 150 BLACK", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER HLX 150 BLUE", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER HLX 150 NEW", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER HLX 150 RED", "price": 14000, "buyPrice": 11000},
  {"name": "SIDE COVER KING YAI BLACK NEW", "price": 18000, "buyPrice": 14000},
  {"name": "SIDE COVER KING FLOWER RED", "price": 13000, "buyPrice": 12000},
  {"name": "SIDE COVER KING SIMBA BLACK", "price": 13000, "buyPrice": 12000},
  {"name": "SIDE COVER KING SIMBA RED", "price": 13000, "buyPrice": 12000},
  {"name": "SIDE COVER KL 150 CLASSIC BLACK", "price": 18000, "buyPrice": 14000},
  {"name": "SIDE COVER KL 150 RED", "price": 13000, "buyPrice": 12000},
  {"name": "SIDE COVER NEW BLACK 180", "price": 22000, "buyPrice": 20000},
  {"name": "SIDE COVER SINO 150 YAI RED", "price": 16000, "buyPrice": 15000},
  {"name": "SIDE COVER SINO BLACK KAWAIDA", "price": 13000, "buyPrice": 10000},
  {"name": "SIDE COVER SINO RED KAWAIDA", "price": 13000, "buyPrice": 10000},
  {"name": "SIDE MIRA GUTA", "price": 5500, "buyPrice": 4500},
  {"name": "SIDE MIRA HONDA", "price": 5000, "buyPrice": 4000},
  {"name": "SIDE MIRA KINGLION", "price": 7000, "buyPrice": 6000},
  {"name": "SIDE MIRA NDOGO ROUND", "price": 5000, "buyPrice": 4000},
  {"name": "SIDE MIRA TVS", "price": 5000, "buyPrice": 3800},
  {"name": "SIDE MIRROR BM KEGE", "price": 5000, "buyPrice": 4000},
  {"name": "SIDE MIRROR BM150", "price": 5000, "buyPrice": 3500},
  {"name": "SIDE MIRROR GN KING", "price": 7000, "buyPrice": 6000},
  {"name": "SIDE MIRROR NDOGO RANGI", "price": 5000, "buyPrice": 4000},
  {"name": "SIDE MIRROR ROUND BIG", "price": 5000, "buyPrice": 3400},
  {"name": "SILKON BIG BOX", "price": 33000, "buyPrice": 30000},
  {"name": "SILKON BIG PC", "price": 2800, "buyPrice": 2500},
  {"name": "SILKON NDOGO", "price": 1500, "buyPrice": 1200},
  {"name": "SILKON NDOGO BOX", "price": 18000, "buyPrice": 16500},
  {"name": "SOLUTION BIG", "price": 11000, "buyPrice": 9000},
  {"name": "SOLUTION NDOGO", "price": 4000, "buyPrice": 2700},
  {"name": "SPANA BB SET", "price": 6000, "buyPrice": 4400},
  {"name": "SPANA CHAIN GN", "price": 5000, "buyPrice": 4500},
  {"name": "SPANA FRAWIL", "price": 5500, "buyPrice": 3500},
  {"name": "SPANA JEMBE MTB", "price": 6000, "buyPrice": 5000},
  {"name": "SPANA SPOKU", "price": 1000, "buyPrice": 750},
  {"name": "SPEED GEAR BM", "price": 3500, "buyPrice": 2700},
  {"name": "SPEED GEAR GN", "price": 3000, "buyPrice": 2500},
  {"name": "SPEED METER BM", "price": 3000, "buyPrice": 2500},
  {"name": "SPEED METER CABLE TVS", "price": 2000, "buyPrice": 1500},
  {"name": "SPEED MITA CABLE BM", "price": 1700, "buyPrice": 1400},
  {"name": "SPEED MITA CABLE GN", "price": 1300, "buyPrice": 1100},
  {"name": "SPEED MITA CABLE GUTA", "price": 3500, "buyPrice": 3000},
  {"name": "SPOCKET COVER BM", "price": 4000, "buyPrice": 3000},
  {"name": "SPOCKET COVER TVS", "price": 4000, "buyPrice": 3000},
  {"name": "SPOK MTB SZ26", "price": 9000, "buyPrice": 8000},
  {"name": "SPOKERT F TVS", "price": 1500, "buyPrice": 1000},
  {"name": "SPOKU PH", "price": 9000, "buyPrice": 7200},
  {"name": "SPOKU SZ 24", "price": 10000, "buyPrice": 9000},
  {"name": "SPOKU SZ 26 MTB", "price": 10000, "buyPrice": 9000},
  {"name": "SPOKU SZ 26 SPORT", "price": 12000, "buyPrice": 10000},
  {"name": "SPOKU SZ 27 SPORT", "price": 8500, "buyPrice": 6800},
  {"name": "SPOKU SZ20", "price": 9000, "buyPrice": 7000},
  {"name": "SPOKU TURBO", "price": 15000, "buyPrice": 13000},
  {"name": "SPONCH CLEANER BM", "price": 3500, "buyPrice": 2000},
  {"name": "SPONCH CLEANER GN", "price": 1000, "buyPrice": 650},
  {"name": "SPONCH STERLING", "price": 3500, "buyPrice": 2500},
  {"name": "SPORKET F BM", "price": 1500, "buyPrice": 1000},
  {"name": "SPORKET F GN", "price": 1200, "buyPrice": 1000},
  {"name": "SPORKET F SINO", "price": 1500, "buyPrice": 1000},
  {"name": "SPORKET F T18", "price": 3000, "buyPrice": 2500},
  {"name": "SPORKET F TIMING", "price": 4000, "buyPrice": 3500},
  {"name": "SPORKET F TIMING CHAIN", "price": 3000, "buyPrice": 2000},
  {"name": "SPORKET F TVS", "price": 1500, "buyPrice": 1200},
  {"name": "SPORKET F WITH LOCK", "price": 1200, "buyPrice": 900},
  {"name": "SPORKET KINGLION F", "price": 2000, "buyPrice": 1500},
  {"name": "SPORKET SET BM", "price": 6500, "buyPrice": 5500},
  {"name": "SPORKET SET CG", "price": 6000, "buyPrice": 5000},
  {"name": "SPORKET SET GN", "price": 6000, "buyPrice": 4000},
  {"name": "SPORKET T30 NYUMA", "price": 8500, "buyPrice": 7500},
  {"name": "SPORKET T36 NYUMA", "price": 8500, "buyPrice": 7500},
  {"name": "SPORKET TIMING CHAIN BM JUU", "price": 3000, "buyPrice": 2000},
  {"name": "SPORKET XL SET", "price": 8000, "buyPrice": 7000},
  {"name": "SPORT LIGHT 52 BEADS MACHO NYINGI", "price": 13000, "buyPrice": 11000},
  {"name": "SPORT LIGHT ALM", "price": 13000, "buyPrice": 11500},
  {"name": "SPORT LIGHT BB2208", "price": 13000, "buyPrice": 11000},
  {"name": "SPORT LIGHT BLACK", "price": 3000, "buyPrice": 2500},
  {"name": "SPORT LIGHT BOLT NEW", "price": 3500, "buyPrice": 3000},
  {"name": "SPORT LIGHT BULB", "price": 4000, "buyPrice": 3000},
  {"name": "SPORT LIGHT BULB GN", "price": 5000, "buyPrice": 4000},
  {"name": "SPORT LIGHT CG", "price": 14000, "buyPrice": 10000},
  {"name": "SPORT LIGHT FUVU", "price": 35000, "buyPrice": 32000},
  {"name": "SPORT LIGHT FUVU RAHISI", "price": 20000, "buyPrice": 18000},
  {"name": "SPORT LIGHT FUVU WAKAWAKA NJE", "price": 34000, "buyPrice": 31000},
  {"name": "SPORT LIGHT JICHO", "price": 5000, "buyPrice": 4000},
  {"name": "SPORT LIGHT JICHO 2", "price": 7000, "buyPrice": 6000},
  {"name": "SPORT LIGHT KIJANI PAIR", "price": 8000, "buyPrice": 7000},
  {"name": "SPORT LIGHT M 3 KIBATI", "price": 13000, "buyPrice": 11000},
  {"name": "SPORT LIGHT MACHO 12", "price": 10000, "buyPrice": 8000},
  {"name": "SPORT LIGHT MACHO3 MOTORDAFISH", "price": 10000, "buyPrice": 7000},
  {"name": "SPORT LIGHT MAINA", "price": 12000, "buyPrice": 11000},
  {"name": "SPORT LIGHT MKANDA", "price": 3500, "buyPrice": 3000},
  {"name": "SPORT LIGHT MWANGA ORG", "price": 15000, "buyPrice": 13000},
  {"name": "SPORT LIGHT NEW", "price": 17000, "buyPrice": 15000},
  {"name": "SPORT LIGHT ORG NO2", "price": 12000, "buyPrice": 10000},
  {"name": "SPORT LIGHT PANA", "price": 12000, "buyPrice": 10000},
  {"name": "SPORT LIGHT RANGI MACHO 2 NEW", "price": 45000, "buyPrice": 40000},
  {"name": "SPORT LIGHT SHANGA", "price": 1200, "buyPrice": 1000},
  {"name": "SPORT LIGHT SQUARE CG", "price": 15000, "buyPrice": 13500},
  {"name": "SPORT LIGHT SUPER MACHO 4", "price": 14000, "buyPrice": 12000},
  {"name": "SPORT LIGHT T2", "price": 13000, "buyPrice": 11000},
  {"name": "SPRAY BLACK", "price": 3000, "buyPrice": 2500},
  {"name": "SPRAY KIJANI", "price": 2750, "buyPrice": 2000},
  {"name": "SPRING BREAK BM", "price": 1000, "buyPrice": 300},
  {"name": "SPRING JEMB CG", "price": 300, "buyPrice": 200},
  {"name": "SPRING JEMBE BREAK GN", "price": 300, "buyPrice": 150},
  {"name": "SPRING KIKI BM", "price": 3500, "buyPrice": 2000},
  {"name": "SPRING SET BRAKE GUTA", "price": 5000, "buyPrice": 4000},
  {"name": "SPRING SET GN", "price": 1000, "buyPrice": 800},
  {"name": "SPRING SET GUTA R", "price": 115000, "buyPrice": 97000},
  {"name": "SPRING SHOKUP F", "price": 3000, "buyPrice": 2500},
  {"name": "SPRING SHOKUP GN", "price": 5500, "buyPrice": 4500},
  {"name": "SPRING SHOKUP GUTA", "price": 125000, "buyPrice": 100000},
  {"name": "SPRING SHOKUP MTB", "price": 7000, "buyPrice": 6000},
  {"name": "SPRING STAND BIG", "price": 350, "buyPrice": 200},
  {"name": "SPRING STAND BM", "price": 2000, "buyPrice": 1000},
  {"name": "SPRING STAND NDOGO", "price": 350, "buyPrice": 200},
  {"name": "SPRING VALVE BM", "price": 3500, "buyPrice": 2000},
  {"name": "SPRING VALVE GN", "price": 3000, "buyPrice": 2300},
  {"name": "STAD GUTA", "price": 2500, "buyPrice": 2000},
  {"name": "STAD SPORKET BM", "price": 1200, "buyPrice": 1000},
  {"name": "STAD SPORKET CG", "price": 1000, "buyPrice": 900},
  {"name": "STAD SPORKET GN", "price": 1200, "buyPrice": 800},
  {"name": "STAND BETTRY", "price": 3500, "buyPrice": 2500},
  {"name": "STAND BIG BM", "price": 12000, "buyPrice": 8500},
  {"name": "STAND BIG GN", "price": 7000, "buyPrice": 6000},
  {"name": "STAND BIG KINGLION", "price": 10000, "buyPrice": 9000},
  {"name": "STAND BIG SINO", "price": 10000, "buyPrice": 9000},
  {"name": "STAND KIBOBO ALMNM", "price": 2400, "buyPrice": 2000},
  {"name": "STAND KUBWA KING LION", "price": 10000, "buyPrice": 9000},
  {"name": "STAND KUBWA SINO", "price": 11000, "buyPrice": 9500},
  {"name": "STAND MAJI ALUM", "price": 3000, "buyPrice": 2000},
  {"name": "STAND MTB", "price": 3000, "buyPrice": 2200},
  {"name": "STAND NDOGO BM", "price": 2500, "buyPrice": 2000},
  {"name": "STAND NDOGO GN", "price": 2500, "buyPrice": 2000},
  {"name": "STAND NDOGO KING", "price": 3500, "buyPrice": 2500},
  {"name": "STAND NDOGO SINO", "price": 5000, "buyPrice": 4000},
  {"name": "STAND PH", "price": 7500, "buyPrice": 7000},
  {"name": "STATA MOTOR TVS 125", "price": 28000, "buyPrice": 24000},
  {"name": "STATER MOTOR 180 SINO", "price": 32000, "buyPrice": 30000},
  {"name": "STATER MOTOR BM150 4G", "price": 24000, "buyPrice": 20000},
  {"name": "STATER MOTOR BMX150", "price": 26000, "buyPrice": 22000},
  {"name": "STATER MOTOR CBF", "price": 35000, "buyPrice": 32000},
  {"name": "STATER MOTOR GN", "price": 16500, "buyPrice": 15000},
  {"name": "STATER MOTOR GUTA", "price": 23000, "buyPrice": 20000},
  {"name": "STATER MOTOR KING", "price": 25000, "buyPrice": 22000},
  {"name": "STATER MOTOR SINO 150", "price": 22000, "buyPrice": 20000},
  {"name": "STATER MOTOR SINO 250", "price": 35000, "buyPrice": 32000},
  {"name": "STATER MOTOR TAW", "price": 18000, "buyPrice": 16000},
  {"name": "STATER MOTOR TVS", "price": 35000, "buyPrice": 30000},
  {"name": "STERLING BM", "price": 7000, "buyPrice": 5500},
  {"name": "STERLING GN", "price": 6500, "buyPrice": 5600},
  {"name": "STERLING KINGLION", "price": 10000, "buyPrice": 9000},
  {"name": "STERLING MTB", "price": 10000, "buyPrice": 8000},
  {"name": "STERLING PH", "price": 10000, "buyPrice": 8000},
  {"name": "STERLING ROAD PH", "price": 5000, "buyPrice": 3500},
  {"name": "STERLING SINO", "price": 11000, "buyPrice": 10000},
  {"name": "BREAK BM", "price": 1500, "buyPrice": 900},
  {"name": "STICK BREAK CC200 GUTTA", "price": 6000, "buyPrice": 5000},
  {"name": "STICK BREAK GN", "price": 1000, "buyPrice": 700},
  {"name": "STICK OIL", "price": 500, "buyPrice": 300},
  {"name": "STOP ENGINE GUTA", "price": 8000, "buyPrice": 7000},
  {"name": "STOP ENGINE SINO", "price": 8000, "buyPrice": 7000},
  {"name": "STOP INGINE BM", "price": 5000, "buyPrice": 4000},
  {"name": "STOP INGINE GN", "price": 4000, "buyPrice": 3500},
  {"name": "STOP INGINE NEW", "price": 5000, "buyPrice": 4000},
  {"name": "STUDY ENGINE GN", "price": 3500, "buyPrice": 2500},
  {"name": "SUPER GLUE", "price": 300, "buyPrice": 200},
  {"name": "SWICH FUNGUO GUTA KAWAIDA Q7", "price": 5000, "buyPrice": 3500},
  {"name": "SWICH FUNGUO BM", "price": 6000, "buyPrice": 5000},
  {"name": "SWICH FUNGUO CG", "price": 3000, "buyPrice": 2500},
  {"name": "SWICH FUNGUO GN", "price": 3500, "buyPrice": 3000},
  {"name": "SWICH FUNGUO GN SINO", "price": 6000, "buyPrice": 6000},
  {"name": "SWICH FUNGUO GN TOP", "price": 4000, "buyPrice": 3500},
  {"name": "SWICH FUNGUO GUTA KING", "price": 6000, "buyPrice": 4000},
  {"name": "SWICH FUNGUO GUTA SINO", "price": 6000, "buyPrice": 4000},
  {"name": "SWICH FUNGUO TVS", "price": 7000, "buyPrice": 5000},
  {"name": "SWITCH FUNGUO BM", "price": 6000, "buyPrice": 5000},
  {"name": "SWITCH FUNGUO GN", "price": 3500, "buyPrice": 2500},
  {"name": "SWITCH FUNGUO KING", "price": 5000, "buyPrice": 4000},
  {"name": "SWITCH FUNGUO RGM", "price": 4000, "buyPrice": 3000},
  {"name": "SWITCH FUNGUO SINO 250", "price": 6000, "buyPrice": 5000},
  {"name": "SWITCH FUNGUO SINO GN", "price": 8000, "buyPrice": 4000},
  {"name": "SWITCH FUNGUO SINO YAI", "price": 8000, "buyPrice": 7000},
  {"name": "SWITCH FUNGUO TOP RICH", "price": 4000, "buyPrice": 3300},
  {"name": "SWITCH FUNGUO TVS", "price": 6000, "buyPrice": 5000},
  {"name": "SWITCH KUSHOTO OLD", "price": 6000, "buyPrice": 5000},
  {"name": "T YA CHINI GUTA", "price": 38000, "buyPrice": 33000},
  {"name": "TAA KAPORI SINO R", "price": 13000, "buyPrice": 11500},
  {"name": "TAA MTB BETTRY R/F", "price": 7500, "buyPrice": 6500},
  {"name": "TAA YA GUTA FKN\\KING", "price": 8000, "buyPrice": 7000},
  {"name": "TAA ZA KUCHAJI/HORN", "price": 8000, "buyPrice": 7000},
  {"name": "TAIL LAMP BM", "price": 5000, "buyPrice": 4000},
  {"name": "TAIL LAMP CG", "price": 8000, "buyPrice": 7000},
  {"name": "TAIL LAMP GLASS AUJIO", "price": 3000, "buyPrice": 2000},
  {"name": "TAIL LAMP GLASS GN", "price": 2500, "buyPrice": 1800},
  {"name": "TAIL LAMP GLASS XL", "price": 2000, "buyPrice": 1800},
  {"name": "TAIL LAMP GN", "price": 10000, "buyPrice": 8500},
  {"name": "TAIL LAMP GUTA KINGLION", "price": 8500, "buyPrice": 7000},
  {"name": "TAIL LAMP GUTA SINO BIG", "price": 6000, "buyPrice": 4500},
  {"name": "TAIL LAMP GUTA SINO NDOGO", "price": 6000, "buyPrice": 4500},
  {"name": "TAIL LAMP HLX", "price": 4500, "buyPrice": 4000},
  {"name": "TAIL LAMP LENS BM", "price": 2500, "buyPrice": 1000},
  {"name": "TAIL LAMP R SIMBA", "price": 15000, "buyPrice": 13000},
  {"name": "TAIL LAMP XL", "price": 4500, "buyPrice": 4000},
  {"name": "TAIL LAMP XL UREMBO", "price": 10000, "buyPrice": 9000},
  {"name": "TAILAMP AUJIO KAWAIDA", "price": 12000, "buyPrice": 10000},
  {"name": "TAILAMP AUJIO SINO", "price": 13000, "buyPrice": 11000},
  {"name": "TAILAMP GLASS HLX", "price": 2500, "buyPrice": 1500},
  {"name": "TAILAMP YANGA", "price": 14000, "buyPrice": 12000},
  {"name": "TANG BLACK BM OLD", "price": 70000, "buyPrice": 65000},
  {"name": "TANG BLACK SINO", "price": 65000, "buyPrice": 64000},
  {"name": "TANG BMX 125 BLACK NEW", "price": 70000, "buyPrice": 65000},
  {"name": "TANG BOXER BLACK RED", "price": 70000, "buyPrice": 65000},
  {"name": "TANG CG", "price": 45000, "buyPrice": 43000},
  {"name": "TANG FLOWER BLACK", "price": 65000, "buyPrice": 60000},
  {"name": "TANG FLOWER RED", "price": 65000, "buyPrice": 60000},
  {"name": "TANG GUTA SINO", "price": 90000, "buyPrice": 80000},
  {"name": "TANG KING YAI RED", "price": 80000, "buyPrice": 78000},
  {"name": "TANG RED SINO", "price": 65000, "buyPrice": 60500},
  {"name": "TANG SIMBA BLACK", "price": 65000, "buyPrice": 60000},
  {"name": "TANG SIMBA RED", "price": 65000, "buyPrice": 60000},
  {"name": "TANG SINO MAYAI BLACK", "price": 77000, "buyPrice": 72000},
  {"name": "TANG SINO MAYAI RED", "price": 77000, "buyPrice": 72000},
  {"name": "TANK MAJI GUTA", "price": 45000, "buyPrice": 38000},
  {"name": "TAPET LOW BM", "price": 10000, "buyPrice": 8000},
  {"name": "TAPET LOW BMX125", "price": 10000, "buyPrice": 8000},
  {"name": "TAPET LOW GN", "price": 3500, "buyPrice": 3000},
  {"name": "TAPET LOW KINGLION", "price": 6000, "buyPrice": 5000},
  {"name": "TAPET LOW SINO", "price": 6000, "buyPrice": 5000},
  {"name": "TAPET LOW SINO YAI", "price": 12000, "buyPrice": 10000},
  {"name": "TAPET LOW TAW", "price": 4000, "buyPrice": 3000},
  {"name": "TAPET LOW YUAO", "price": 4000, "buyPrice": 3500},
  {"name": "TAPET TIMING CHAIN 180 SINO", "price": 12000, "buyPrice": 10000},
  {"name": "TAPET UP 150 GN", "price": 6000, "buyPrice": 4500},
  {"name": "TAPET UP GUTTA", "price": 12000, "buyPrice": 9000},
  {"name": "TAPET UP SINO GUTA", "price": 17000, "buyPrice": 15000},
  {"name": "TENSHEN RABA BM", "price": 3000, "buyPrice": 2000},
  {"name": "TENSHEN RABA TVS", "price": 3500, "buyPrice": 3000},
  {"name": "TENSHENA RABA SINO 150-6", "price": 9000, "buyPrice": 7500},
  {"name": "TERMINAL WIRE RED", "price": 1000, "buyPrice": 500},
  {"name": "TERMINAL WIRE BLACK", "price": 1000, "buyPrice": 500},
  {"name": "TERMINAL/FIUZ", "price": 1000, "buyPrice": 700},
  {"name": "TIMING CHAIN BM", "price": 3000, "buyPrice": 2000},
  {"name": "TIMING CHAIN KING", "price": 10000, "buyPrice": 9000},
  {"name": "TIMING CHAIN SINO", "price": 10000, "buyPrice": 7000},
  {"name": "TIMING CHAIN TVS", "price": 3000, "buyPrice": 2500},
  {"name": "TOOL BOX", "price": 3000, "buyPrice": 2000},
  {"name": "TYRE JUU BM", "price": 16000, "buyPrice": 14500},
  {"name": "TYRE CHINI BM", "price": 16000, "buyPrice": 12000},
  {"name": "TOP CHINI CG", "price": 12000, "buyPrice": 9000},
  {"name": "TYRE CHINI SINO KAWAIDA", "price": 22000, "buyPrice": 19000},
  {"name": "TYRE CHINI SINO YAI 150", "price": 22000, "buyPrice": 20000},
  {"name": "TOP COVER", "price": 12000, "buyPrice": 10000},
  {"name": "TOP COVER BM", "price": 8000, "buyPrice": 6000},
  {"name": "TYRE JUU GN", "price": 8500, "buyPrice": 7500},
  {"name": "TYRE JUU SINO GN", "price": 18000, "buyPrice": 15000},
  {"name": "TOP JUU SINO GUTA", "price": 38000, "buyPrice": 30000},
  {"name": "TYRE STERLING YA CHINI GN", "price": 10000, "buyPrice": 9000},
  {"name": "TOTAL HIPER CTN", "price": 115000, "buyPrice": 110000},
  {"name": "TOTAL HIPER PC", "price": 9700, "buyPrice": 9500},
  {"name": "TOTAL QUARTS CTN", "price": 130000, "buyPrice": 115000},
  {"name": "TOTAL QUARTS PC", "price": 12100, "buyPrice": 11000},
  {"name": "TRYE 90/90", "price": 43000, "buyPrice": 38000},
  {"name": "TRYE SZ 29", "price": 20000, "buyPrice": 17000},
  {"name": "TUBE 110-16", "price": 5000, "buyPrice": 4000},
  {"name": "TUBE 110-17", "price": 4500, "buyPrice": 4000},
  {"name": "TUBE 300/18", "price": 3500, "buyPrice": 3000},
  {"name": "TUBE 300-17", "price": 4000, "buyPrice": 3000},
  {"name": "TUBE 400-8", "price": 4000, "buyPrice": 3500},
  {"name": "TUBE 410-18", "price": 5000, "buyPrice": 4400},
  {"name": "TUBE 500-12", "price": 6000, "buyPrice": 5300},
  {"name": "TUBE HARTEX MTB 26", "price": 3200, "buyPrice": 2800},
  {"name": "TUBE HARTEX PH", "price": 3000, "buyPrice": 2800},
  {"name": "TUBE MTB NALI GARI", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE MTB RALSON PANA", "price": 5500, "buyPrice": 4500},
  {"name": "TUBE MTB SZ 29", "price": 13000, "buyPrice": 11000},
  {"name": "TUBE MTB SZ24", "price": 3200, "buyPrice": 2600},
  {"name": "TUBE MTB SZ26", "price": 3200, "buyPrice": 2500},
  {"name": "TUBE PH", "price": 3000, "buyPrice": 2000},
  {"name": "TUBE SPORT 28 NALI NDEFU", "price": 9000, "buyPrice": 8000},
  {"name": "TUBE SPORT SZ24", "price": 2600, "buyPrice": 2200},
  {"name": "TUBE SZ 275/21", "price": 5000, "buyPrice": 4000},
  {"name": "TUBE SZ12", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE SZ14", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE SZ16", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE SZ18", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE SZ20", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE SZ22", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE SZ26 SPORT", "price": 3000, "buyPrice": 2500},
  {"name": "TUBE SZ27", "price": 3000, "buyPrice": 2500},
  {"name": "TULBOX", "price": 3000, "buyPrice": 2500},
  {"name": "TURBO", "price": 10000, "buyPrice": 8500},
  {"name": "TWITER", "price": 3500, "buyPrice": 2500},
  {"name": "TYRE 110\\16 SINORAY KASHATA", "price": 55000, "buyPrice": 51000},
  {"name": "TYRE 100\\17 D LIFE R", "price": 52000, "buyPrice": 48000},
  {"name": "TYRE 100\\17 BM KINGLION R KASHATA", "price": 45000, "buyPrice": 40000},
  {"name": "TYRE 100\\17 SINO RAHISI", "price": 54000, "buyPrice": 48000},
  {"name": "TYRE 110/16", "price": 55000, "buyPrice": 51000},
  {"name": "TYRE 110/16 CC KASHATA", "price": 47000, "buyPrice": 42000},
  {"name": "TYRE 110/16 CC TOLEO", "price": 47000, "buyPrice": 42000},
  {"name": "TYRE 110/16 D.LIFE KASHATA", "price": 53000, "buyPrice": 48000},
  {"name": "TYRE 110/16 D.LIFE TOLEO", "price": 53000, "buyPrice": 48000},
  {"name": "TYRE 110/16 KINGLION", "price": 53000, "buyPrice": 50000},
  {"name": "TYRE 110/16 MITCHEL", "price": 46000, "buyPrice": 44000},
  {"name": "TYRE 110/16 SINORAY", "price": 55000, "buyPrice": 50000},
  {"name": "TYRE 110/16 TOP", "price": 56000, "buyPrice": 52000},
  {"name": "TYRE 110/17 CC", "price": 48000, "buyPrice": 42000},
  {"name": "TYRE 110/17 D.LIFE", "price": 52000, "buyPrice": 47000},
  {"name": "TYRE 110/17 SINORAY KASHATA", "price": 60000, "buyPrice": 55000},
  {"name": "TYRE 110/16 SINO TOLEO", "price": 55000, "buyPrice": 50000},
  {"name": "TYRE 110-16 OLAWE", "price": 42000, "buyPrice": 37000},
  {"name": "TYRE 110X16 SANMOTO", "price": 58000, "buyPrice": 53000},
  {"name": "TYRE 275/17 D.LIFE", "price": 36000, "buyPrice": 33000},
  {"name": "TYRE 275/17 APEX", "price": 36000, "buyPrice": 31000},
  {"name": "TYRE 275/17 TUBELESS SINO", "price": 38000, "buyPrice": 36000},
  {"name": "TYRE 275/18 CC TUBELESS", "price": 36000, "buyPrice": 31000},
  {"name": "TYRE 275/18 D.LIFE KASHATA", "price": 35000, "buyPrice": 30000},
  {"name": "TYRE 275/18 D.LIFE TOLEO", "price": 35000, "buyPrice": 30000},
  {"name": "TYRE 275/18 SANMOTO", "price": 38000, "buyPrice": 35000},
  {"name": "TYRE 275/18 SINO", "price": 33000, "buyPrice": 30000},
  {"name": "TYRE 275/18 TUBE", "price": 30000, "buyPrice": 26000},
  {"name": "TYRE 275\\18 CC TOLEO", "price": 36000, "buyPrice": 32000},
  {"name": "TYRE 300/17 DOUBLE LIFE", "price": 36000, "buyPrice": 33000},
  {"name": "TYRE 300/17 KING", "price": 43000, "buyPrice": 40000},
  {"name": "TYRE 300/17 TUBELESS CC", "price": 36000, "buyPrice": 32500},
  {"name": "TYRE 300\\17 KINGLION F", "price": 42000, "buyPrice": 38000},
  {"name": "TYRE 300-18 CC KASHATA TUBELESS", "price": 36000, "buyPrice": 32000},
  {"name": "TYRE 350/18", "price": 54000, "buyPrice": 51000},
  {"name": "TYRE 410/18", "price": 50000, "buyPrice": 48000},
  {"name": "TYRE 500/12 SINO", "price": 95000, "buyPrice": 88000},
  {"name": "TYRE BM 100/17 HAIROD", "price": 52000, "buyPrice": 47000},
  {"name": "TYRE DIAMOND PH", "price": 9000, "buyPrice": 8200},
  {"name": "TYRE F FARASI", "price": 30000, "buyPrice": 28000},
  {"name": "TYRE GUTA MICHELIN", "price": 75000, "buyPrice": 70000},
  {"name": "TYRE HARTEX PH", "price": 15000, "buyPrice": 12000},
  {"name": "TYRE 500/12 GUTA KATAPILA", "price": 80000, "buyPrice": 75000},
  {"name": "TYRE KINGSTONE 110/16", "price": 60000, "buyPrice": 54000},
  {"name": "TYRE KINGSTONE 275/18", "price": 40000, "buyPrice": 34000},
  {"name": "TYRE MTB HARTEX 26", "price": 13000, "buyPrice": 9500},
  {"name": "TYRE MTB METRO PANA", "price": 15000, "buyPrice": 13000},
  {"name": "TYRE MTB RALSON 26", "price": 13500, "buyPrice": 11500},
  {"name": "TYRE MTB SZ24", "price": 10000, "buyPrice": 9000},
  {"name": "TYRE MTB SZ26 MTB RAHISI", "price": 11000, "buyPrice": 8500},
  {"name": "TYRE R FARASI", "price": 40000, "buyPrice": 37000},
  {"name": "TYRE RALSON SZ20", "price": 9000, "buyPrice": 8000},
  {"name": "TYRE SIZE 14", "price": 6500, "buyPrice": 5000},
  {"name": "TYRE SONLNK GUTA", "price": 88000, "buyPrice": 80000},
  {"name": "TYRE SZ12", "price": 7000, "buyPrice": 5500},
  {"name": "TYRE SZ14", "price": 9000, "buyPrice": 7500},
  {"name": "TYRE SZ16", "price": 9000, "buyPrice": 7500},
  {"name": "TYRE SZ18", "price": 10000, "buyPrice": 8500},
  {"name": "TYRE SZ20", "price": 9500, "buyPrice": 8000},
  {"name": "TYRE SZ22", "price": 10000, "buyPrice": 8000},
  {"name": "TYRE SZ24 SPORT", "price": 10000, "buyPrice": 8500},
  {"name": "TYRE SZ26 SPORT HARTEX", "price": 10000, "buyPrice": 8600},
  {"name": "TYRE SZ27 SPORT", "price": 11000, "buyPrice": 9200},
  {"name": "TYRE SZ28 HARTEX SPORT", "price": 11000, "buyPrice": 9500},
  {"name": "TYRE TOPRICH KASHATA R", "price": 75000, "buyPrice": 70000},
  {"name": "U BOLT", "price": 500, "buyPrice": 350},
  {"name": "U BOLT GUTA", "price": 5000, "buyPrice": 4000},
  {"name": "ULANGA MACHO 12", "price": 8000, "buyPrice": 7000},
  {"name": "UMA AVON", "price": 13500, "buyPrice": 11400},
  {"name": "UMA MTB CHUCHU", "price": 7500, "buyPrice": 6500},
  {"name": "UMA PH ACL", "price": 10000, "buyPrice": 9000},
  {"name": "UMA SZ 20", "price": 5500, "buyPrice": 4500},
  {"name": "UNYAYO BULLDOG", "price": 3000, "buyPrice": 2500},
  {"name": "UREMBO MACHO", "price": 5000, "buyPrice": 4000},
  {"name": "UREMBO SPOKU RANGI", "price": 7000, "buyPrice": 6000},
  {"name": "UZI MOTA BM", "price": 300, "buyPrice": 100},
  {"name": "UZI MOTO GUTA", "price": 1500, "buyPrice": 800},
  {"name": "UZI MOTO MNENE", "price": 300, "buyPrice": 100},
  {"name": "VALI NALI NDANI", "price": 150, "buyPrice": 100},
  {"name": "VALI SPECIAL", "price": 250, "buyPrice": 150},
  {"name": "VALVE INGINE TVS", "price": 3000, "buyPrice": 2000},
  {"name": "VALVE ENGINE BM", "price": 3000, "buyPrice": 2000},
  {"name": "VALVE GARD BM", "price": 2000, "buyPrice": 1500},
  {"name": "VALVE GARD GN", "price": 2000, "buyPrice": 1500},
  {"name": "VALVE GUIDE BM", "price": 2500, "buyPrice": 2000},
  {"name": "VALVE GUIDE TVS 150", "price": 2000, "buyPrice": 1500},
  {"name": "VALVE INGINE 180 SINO", "price": 8000, "buyPrice": 7000},
  {"name": "VALVE INGINE 200 SINO", "price": 10000, "buyPrice": 9000},
  {"name": "VALVE INGINE BM 150", "price": 3500, "buyPrice": 2500},
  {"name": "VALVE INGINE BMX 125", "price": 3500, "buyPrice": 3000},
  {"name": "VALVE INGINE CBF", "price": 6000, "buyPrice": 5000},
  {"name": "VALVE INGINE CC200 KICHWA REFU", "price": 4000, "buyPrice": 3000},
  {"name": "VALVE INGINE KINGLION", "price": 5000, "buyPrice": 4000},
  {"name": "VALVE INGINE SINO 150", "price": 7500, "buyPrice": 6500},
  {"name": "VALVE INGINE SINO CC250", "price": 11000, "buyPrice": 9000},
  {"name": "VALVE INGNINE 125 BMX", "price": 3500, "buyPrice": 2500},
  {"name": "VALVE INGNINE 125 GN", "price": 2000, "buyPrice": 1500},
  {"name": "VALVE INGNINE 150 YUAO", "price": 2000, "buyPrice": 1500},
  {"name": "VALVE INGNINE GUTA CC200", "price": 4000, "buyPrice": 3000},
  {"name": "VALVE INGNINE GUTA CC250", "price": 4000, "buyPrice": 3000},
  {"name": "VALVE INGNINE KINGLION 150", "price": 7000, "buyPrice": 6000},
  {"name": "VALVE INGNINE KINGLION T/CHAIN", "price": 12000, "buyPrice": 10000},
  {"name": "VALVE INGNINE SINO CC200", "price": 10000, "buyPrice": 8000},
  {"name": "VALVE SEAL BM", "price": 500, "buyPrice": 150},
  {"name": "VALVE SEAL GN", "price": 300, "buyPrice": 150},
  {"name": "VALVE SEAL TVS", "price": 1000, "buyPrice": 500},
  {"name": "VALVU KEY SPAANA", "price": 700, "buyPrice": 500},
  {"name": "VIBATI KINGLION", "price": 1500, "buyPrice": 1000},
  {"name": "VIBATI KINGLION COMP", "price": 4000, "buyPrice": 3000},
  {"name": "VIBATI MADGUD SINO", "price": 2000, "buyPrice": 1500},
  {"name": "VIBATI SHOKUP", "price": 3000, "buyPrice": 2500},
  {"name": "VIBATI SHOKUP SKGO", "price": 2000, "buyPrice": 1500},
  {"name": "VIBATI SINO NEW", "price": 2000, "buyPrice": 1500},
  {"name": "VIBATI TOYO", "price": 1000, "buyPrice": 700},
  {"name": "VIGOZ PAMP", "price": 2000, "buyPrice": 1250},
  {"name": "VIN TAPE DENKA", "price": 750, "buyPrice": 600},
  {"name": "VIN TAPE RAHISI", "price": 500, "buyPrice": 400},
  {"name": "VIRAKA BIG", "price": 2500, "buyPrice": 2000},
  {"name": "VIRAKA KATI", "price": 2000, "buyPrice": 1500},
  {"name": "VIRUNGU STERLING", "price": 6500, "buyPrice": 5000},
  {"name": "VISOR BM", "price": 2500, "buyPrice": 1600},
  {"name": "VISOR HLX", "price": 5000, "buyPrice": 4000},
  {"name": "WAKA WAKA POLICE MACHO 2", "price": 2000, "buyPrice": 1500},
  {"name": "WAKA WAKA POLICE MACHO 4", "price": 3000, "buyPrice": 2500},
  {"name": "WAKAWAKA SIMBA", "price": 3000, "buyPrice": 2000},
  {"name": "WAKAWAKA YANGA", "price": 3000, "buyPrice": 2000},
  {"name": "WATER PUMP", "price": 6000, "buyPrice": 5000},
  {"name": "WATER PUMP COMP SINO", "price": 20000, "buyPrice": 18000},
  {"name": "WATER PUMP GUTA KAWAIDA", "price": 12000, "buyPrice": 10000},
  {"name": "WIRE LOCK BIG", "price": 5000, "buyPrice": 4000},
  {"name": "WIRE PLUG", "price": 1200, "buyPrice": 1000},
  {"name": "WIRE RING BM", "price": 10000, "buyPrice": 9000},
  {"name": "WIRELOCK NO", "price": 4000, "buyPrice": 3500},
  {"name": "WIRELOCK STAR", "price": 4000, "buyPrice": 3500},
  {"name": "WIRERING GUTA CC200", "price": 4500, "buyPrice": 4000},
  {"name": "WIRERING GN TAW", "price": 12000, "buyPrice": 11000},
  {"name": "WIRERING GN YUAO", "price": 10000, "buyPrice": 9000},
  {"name": "WIRERING GUTA SINO", "price": 40000, "buyPrice": 35000},
  {"name": "WIRERING KING", "price": 20000, "buyPrice": 18000},
  {"name": "WIRERING SINORAI", "price": 20000, "buyPrice": 18000}
];

/* ---------- Picha za bidhaa (📷 piga kwa simu) ----------
   Picha inapigwa kwa kamera ya simu/tablet, inapunguzwa ukubwa (≈15KB) na kuhifadhiwa cloud
   (hati "pimg_<namba>"), kisha inaonekana kwenye Products, Dukani, Godown na Sales. */
const IMG_PRE = "pimg_";
const imgKey = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
function imgDocId(name) { let h = 2166136261; for (const ch of imgKey(name)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; } return IMG_PRE + h.toString(16); }
function photoOf(name) { return (STATE.images && STATE.images[imgKey(name)]) || ""; }
/* <img src> ya picha: blob URL fupi badala ya data URL ndefu — ukurasa unajengwa haraka na picha haisomwi upya kila mara */
const _photoUrls = new Map();
function photoSrc(name) {
  const d = photoOf(name); if (!d) return "";
  let u = _photoUrls.get(d);
  if (!u) {
    try { const i = d.indexOf(","), mime = (/^data:([^;,]+)/.exec(d) || [])[1] || "image/jpeg", bin = atob(d.slice(i + 1)), arr = new Uint8Array(bin.length);
      for (let k = 0; k < bin.length; k++) arr[k] = bin.charCodeAt(k);
      u = URL.createObjectURL(new Blob([arr], { type: mime })); } catch (e) { u = d; }
    _photoUrls.set(d, u);
  }
  return u;
}
function photoBox(name, cls = "ph-box") {
  const p = photoSrc(name);
  return p ? `<button type="button" class="${cls}" title="Badilisha au ondoa picha" onclick="event.stopPropagation();openPhotoTaker('${jsArg(name)}')"><img src="${p}" alt="" loading="lazy"></button>`
    : `<button type="button" class="${cls} ph-empty" title="Piga picha ya bidhaa hii" onclick="event.stopPropagation();openPhotoTaker('${jsArg(name)}')">📷<span>Weka picha</span></button>`;
}
function openPhotoTaker(name) { UI.photoTaker = { name: name || "", data: "", busy: false, msg: "" }; rerender(); setTimeout(() => { const el = document.getElementById("pt-name"); if (el && !name) el.focus(); }, 50); }
function closePhotoTaker() { UI.photoTaker = null; rerender(); }
function takePhotoNow() {
  const nameEl = document.getElementById("pt-name");
  if (nameEl) UI.photoTaker.name = nameEl.value.trim();
  if (!UI.photoTaker.name) { UI.photoTaker.msg = "Andika jina la bidhaa kwanza."; return rerender(); }
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*"; inp.setAttribute("capture", "environment");
  inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) shrinkPhoto(f).then((d) => { UI.photoTaker.data = d; UI.photoTaker.msg = ""; rerender(); }).catch((e) => { UI.photoTaker.msg = e.message; rerender(); }); };
  inp.click();
}
function shrinkPhoto(file, W = 300, H = 225) {
  return new Promise((ok, bad) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
      const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s;
      x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
      URL.revokeObjectURL(url);
      let q = 0.72, d = c.toDataURL("image/jpeg", q);
      while (d.length > 40000 && q > 0.35) { q -= 0.1; d = c.toDataURL("image/jpeg", q); }
      ok(d);
    };
    img.onerror = () => { URL.revokeObjectURL(url); bad(new Error("Picha haisomeki, jaribu tena.")); };
    img.src = url;
  });
}
function savePhotoTaker() {
  const t = UI.photoTaker; if (!t || !t.data) return;
  const nameEl = document.getElementById("pt-name"); if (nameEl) t.name = nameEl.value.trim();
  if (!t.name) { t.msg = "Andika jina la bidhaa."; return rerender(); }
  t.busy = true; rerender();
  STATE.images = STATE.images || {}; STATE.images[imgKey(t.name)] = t.data;   // show at once
  colRef.doc(imgDocId(t.name)).set({ name: t.name, key: imgKey(t.name), data: t.data, at: Date.now() })
    .then(() => { UI.photoTaker = null; UI.toastMsg = "✅ Picha imehifadhiwa"; rerender(); setTimeout(() => { UI.toastMsg = ""; rerender(); }, 2500); })
    .catch((e) => { t.busy = false; t.msg = "Haijahifadhiwa: " + e.message; rerender(); });
}
function removePhoto(name) {
  if (!confirm("Ondoa picha ya " + name + "?")) return;
  if (STATE.images) delete STATE.images[imgKey(name)];
  colRef.doc(imgDocId(name)).delete().catch(() => {});
  UI.photoTaker = null; rerender();
}
function renderPhotoTaker() {
  const t = UI.photoTaker; if (!t) return "";
  const existing = t.name ? photoOf(t.name) : "";
  return `<div class="modal-overlay"><div class="modal-stack" style="max-width:380px"><div class="panel" style="margin:0">
    <h3 style="margin-top:0">📷 Picha ya bidhaa</h3>
    <label class="due-label">Bidhaa unayopiga picha</label>
    <input id="pt-name" list="product-datalist" class="field" placeholder="Andika jina la bidhaa…" value="${esc(t.name)}">
    <div class="pt-prev">${t.data ? `<img src="${t.data}" alt="">` : existing ? `<img src="${existing}" alt=""><span class="pt-tag">Picha iliyopo</span>` : `<span>Bado hakuna picha</span>`}</div>
    ${t.msg ? `<p class="settings-msg err">${esc(t.msg)}</p>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      <button class="btn btn-primary" onclick="takePhotoNow()">📷 ${t.data || existing ? "Piga tena" : "Piga picha"}</button>
      ${t.data ? `<button class="btn btn-primary" style="background:#14a37f" ${t.busy ? "disabled" : ""} onclick="savePhotoTaker()">💾 ${t.busy ? "Inahifadhi…" : "Hifadhi"}</button>` : ""}
      ${existing && !t.data ? `<button class="btn btn-ghost" onclick="removePhoto('${jsArg(t.name)}')">🗑️ Ondoa</button>` : ""}
      <button class="btn btn-ghost" onclick="closePhotoTaker()">Funga</button>
    </div>
  </div></div></div>`;
}

function renderProductsPage() {
  const active = STATE.products.filter((p) => !p.deleted);
  const trashed = STATE.products.filter((p) => p.deleted).sort((a, b) => a.name.localeCompare(b.name));

  return `
  <div class="panel">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;flex-wrap:wrap;gap:8px">
      <h3 style="margin:0">Your Products (${active.length})</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm btn-primary photo-fab" style="background:#14a37f" onclick="openPhotoTaker('')">📷 Piga picha ya bidhaa</button>
      <button class="btn btn-sm btn-primary" onclick="importBulkProducts()">⬇️ Import Full Parts List (${BULK_PRODUCTS.length})</button></div>
    </div>
    <input id="product-search-input" type="search" autocomplete="off" class="field field-sm" style="max-width:280px;margin-bottom:12px" placeholder="🔍 Search product..." value="${esc(UI.productSearch || "")}" oninput="UI.productSearch=this.value;softRerender();">
    ${renderProductsByLetter(active)}
  </div>
  ${renderNameLinkPanel()}
  ${renderSimilarPanel()}
  ${renderZeroPanel()}

  <div class="panel settings-panel" style="margin-top:16px">
    <h3>➕ Add Product</h3>
    <input id="pr-name" class="field" placeholder="Product name">
    <input id="pr-price" class="field" type="text" inputmode="decimal" placeholder="Selling price (TSh)" oninput="this.value=sanitizeNum(this.value)">
    <input id="pr-buy" class="field" type="text" inputmode="decimal" placeholder="Buying price (TSh) — optional" oninput="this.value=sanitizeNum(this.value)">
    <div style="border:1px dashed var(--line);border-radius:8px;padding:10px;margin:4px 0 10px">
      <div style="font-size:12.5px;font-weight:700;margin-bottom:6px">📦 Ingiza moja kwa moja kwenye stock (hiari)</div>
      <input id="pr-qty" class="field" type="text" inputmode="decimal" placeholder="Idadi uliyopokea — acha wazi kama huingizi stock" oninput="this.value=sanitizeNum(this.value)">
      <select id="pr-store" class="field">
        <option value="dukani">🏪 Dukani</option>
        <option value="godown">🏭 Godown</option>
      </select>
      <input id="pr-supplier" class="field" placeholder="Supplier — hiari">
    </div>
    ${UI.userMsg && UI.userMsg.forProduct ? `<p class="settings-msg ${UI.userMsg.ok ? "ok" : "err"}">${esc(UI.userMsg.text)}</p>` : ""}
    <button class="btn btn-primary" onclick="addProduct()">Add Product</button>
  </div>

  <button class="history-toggle" onclick="UI.showProductTrash=!UI.showProductTrash;rerender();">
    🗑️ Trash (${trashed.length}) ${UI.showProductTrash ? "▲" : "▼"}
  </button>
  ${UI.showProductTrash ? `
    <div class="history-list">
      ${trashed.length === 0 ? `<p class="empty-note">Trash is empty.</p>` : trashed.map((p) => `
        <div class="history-row">
          <div class="history-row-main"><span class="history-name">${esc(p.name)}</span><span class="history-detail">${fmt(p.price)}</span></div>
          <div style="display:flex;gap:6px">
            <button class="icon-btn restore" onclick="restoreProduct('${p.id}')">↩️</button>
            <button class="icon-btn" onclick="permanentlyDeleteProduct('${p.id}')">❌</button>
          </div>
        </div>`).join("")}
    </div>` : ""}
  `;
}
function addProduct() {
  const name = document.getElementById("pr-name").value.trim();
  const price = Number(document.getElementById("pr-price").value);
  if (!name) { UI.userMsg = { ok: false, text: "Enter a product name.", forProduct: true }; return rerender(); }
  if (STATE.products.some((p) => !p.deleted && normName(p.name) === normName(name))) {
    UI.userMsg = { ok: false, text: "That product already exists.", forProduct: true }; return rerender();
  }
  const buyVal = document.getElementById("pr-buy").value;
  const qty = Number(document.getElementById("pr-qty").value) || 0;
  const store = document.getElementById("pr-store").value === "godown" ? "godown" : "dukani";
  const supplier = document.getElementById("pr-supplier").value.trim();
  STATE.products.push({ id: uid(), name, price: price || 0, ...(buyVal ? { buyPrice: Number(buyVal) } : {}) });
  // new product received: put it straight into the chosen store's stock
  if (qty > 0) {
    let item = storeItems(store).find((it) => normName(it.name) === normName(name));
    if (!item) {
      item = { id: uid(), name, category: guessCategory(name), lowStockLimit: null, store };
      STATE.stockItems.push(item);
    }
    STATE.stockMovements.push({ id: uid(), itemId: item.id, type: "in", qty, supplier: supplier || "Bidhaa mpya", date: todayStr(), price: buyVal ? Number(buyVal) : null });
  }
  if (buyVal) setBuyPriceEverywhere(name, Number(buyVal));
  if (buyVal || qty > 0) saveStockItems();
  if (qty > 0) saveStockMovements();
  saveProducts();
  UI.userMsg = { ok: true, text: qty > 0 ? `${name} added — ${qty} imeingia ${store === "godown" ? "Godown" : "Dukani"}.` : `${name} added.`, forProduct: true };
  rerender();
}
// Rename a product everywhere it is linked by name: stock items (Dukani + Godown), its photo,
// and the POS wholesale price. Past sales keep the name they were recorded with.
function renameProduct(prod, newName) {
  const oldName = prod.name, oldL = normName(oldName), newL = normName(newName);
  if (!newName || oldL === newL && oldName === newName) return true;
  if (oldL !== newL && STATE.products.some((x) => !x.deleted && x.id !== prod.id && normName(x.name) === newL)) {
    alert("Kuna bidhaa nyingine yenye jina \"" + newName + "\" tayari."); return false;
  }
  STATE.products = STATE.products.map((x) => (x.id === prod.id ? { ...x, name: newName } : x));
  let stockChanged = false;
  STATE.stockItems = STATE.stockItems.map((it) => (normName(it.name) === oldL ? (stockChanged = true, { ...it, name: newName }) : it));
  if (stockChanged) saveStockItems();
  // photo follows the new name
  const pic = photoOf(oldName);
  if (pic && oldL !== newL) {
    STATE.images[imgKey(newName)] = pic; delete STATE.images[imgKey(oldName)];
    colRef.doc(imgDocId(newName)).set({ name: newName, key: imgKey(newName), data: pic, at: Date.now() }).then(() => colRef.doc(imgDocId(oldName)).delete()).catch(() => {});
  }
  // POS wholesale price is stored by a normalised name
  const norm = (n) => (n || "").toLowerCase().replace(/[.,'"`]/g, "").replace(/\s+/g, " ").trim();
  const wp = STATE.posWholePrices || {};
  if (wp[norm(oldName)] != null && norm(oldName) !== norm(newName)) {
    const FV = firebase.firestore.FieldValue;
    colRef.doc("pos_settings").set({ wholePrices: { [norm(newName)]: wp[norm(oldName)], [norm(oldName)]: FV.delete() } }, { merge: true }).catch(() => {});
  }
  return true;
}
function saveProductPrice(id) {
  const val = Number(document.getElementById("edit-price-" + id).value) || 0;
  const buyRaw = document.getElementById("edit-buy-" + id).value;
  const nameEl = document.getElementById("edit-name-" + id);
  const prod0 = STATE.products.find((p) => p.id === id);
  if (prod0 && nameEl) {
    const nn = nameEl.value.trim().replace(/\s+/g, " ");
    if (!nn) { alert("Jina la bidhaa haliwezi kuwa tupu."); return; }
    if (!renameProduct(prod0, nn)) return;
  }
  const prod = STATE.products.find((p) => p.id === id);
  STATE.products = STATE.products.map((p) => (p.id === id ? { ...p, price: val } : p));
  if (prod && buyRaw !== "") { setBuyPriceEverywhere(prod.name, Number(buyRaw)); saveStockItems(); }
  saveProducts();
  UI.editingProductId = null;
  rerender();
}
function trashProduct(id) {
  STATE.products = STATE.products.map((p) => (p.id === id ? { ...p, deleted: true, deletedDate: todayStr() } : p));
  saveProducts();
  rerender();
}
function restoreProduct(id) {
  STATE.products = STATE.products.map((p) => (p.id === id ? { ...p, deleted: false, deletedDate: null } : p));
  saveProducts();
  rerender();
}
function permanentlyDeleteProduct(id) {
  if (!confirm("Permanently delete this product? This cannot be undone.")) return;
  STATE.products = STATE.products.filter((p) => p.id !== id);
  saveProducts();
  rerender();
}
function renderProductsByLetter(active) {
  const search = (UI.productSearch || "").trim().toLowerCase();
  const items = active.filter((p) => !search || p.name.toLowerCase().includes(search)).sort((a, b) => a.name.localeCompare(b.name));
  if (items.length === 0) return `<p class="empty-note">No products found.</p>`;
  const groups = {};
  items.forEach((p) => { const l = (p.name[0] || "#").toUpperCase(); (groups[l] = groups[l] || []).push(p); });
  const letters = Object.keys(groups).sort();
  const forceOpen = !!search;
  if (!UI.openProductLetters) UI.openProductLetters = {};
  return letters.map((letter) => {
    const list = groups[letter];
    const isOpen = forceOpen || UI.openProductLetters[letter];
    return `
    <div style="border:1px solid var(--line);border-radius:8px;margin-bottom:8px;overflow:hidden">
      <button class="history-toggle" style="width:100%;justify-content:space-between;padding:10px 12px;margin:0" onclick="UI.openProductLetters['${letter}']=!UI.openProductLetters['${letter}'];rerender();">
        <span>\ud83d\udcc1 ${letter} (${list.length})</span>
        <span>${isOpen ? "\u25b2" : "\u25bc"}</span>
      </button>
      ${isOpen ? `
      <div class="tile-grid" style="padding:8px">
        ${list.map((p) => `
          <div class="tile-card">
            ${photoBox(p.name)}
            <div class="tc-body">
            ${UI.editingProductId === p.id ? `
              <label style="font-size:11px;color:#6b7280">Name</label>
              <input id="edit-name-${p.id}" class="field field-sm" type="text" value="${esc(p.name)}">
              <label style="font-size:11px;color:#6b7280">Sell</label>
              <input id="edit-price-${p.id}" class="field field-sm" type="text" inputmode="decimal" value="${p.price}" oninput="this.value=sanitizeNum(this.value)">
              <label style="font-size:11px;color:#6b7280">Buy</label>
              <input id="edit-buy-${p.id}" class="field field-sm" type="text" inputmode="decimal" value="${p.buyPrice != null ? p.buyPrice : ""}" placeholder="—" oninput="this.value=sanitizeNum(this.value)">
              <div style="display:flex;gap:6px;margin-top:6px"><button class="btn btn-sm btn-primary" onclick="saveProductPrice('${p.id}')">Save</button>
              <button class="btn btn-sm btn-ghost" onclick="UI.editingProductId=null;rerender();">Cancel</button></div>
            ` : `
              <div class="tc-name">${esc(p.name)}</div>
              <div class="tc-price">${fmt(p.price)}</div>
              <div class="tc-sub">Buy ${p.buyPrice != null ? fmt(p.buyPrice) : "—"}${p.buyPrice != null && Number(p.price) > 0 ? ` · <strong style="color:${p.price - p.buyPrice >= 0 ? "var(--green)" : "#dc2636"}">${p.price - p.buyPrice >= 0 ? "Profit" : "Loss"} ${fmt(Math.abs(p.price - p.buyPrice))}</strong>` : ""}</div>
              <div class="tc-actions">
                <button class="icon-btn" title="Picha" onclick="openPhotoTaker('${jsArg(p.name)}')">📷</button>
                <button class="icon-btn" style="color:#1677ff" onclick="fungua('editingProductId','${p.id}')">✏️</button>
                <button class="icon-btn" onclick="trashProduct('${p.id}')">🗑️</button>
              </div>
            `}
            </div>
          </div>`).join("")}
      </div>` : ""}
    </div>`;
  }).join("");
}

function importBulkProducts() {
  const existingNames = new Set(STATE.products.map((p) => p.name.toLowerCase()));
  let added = 0;
  BULK_PRODUCTS.forEach((item) => {
    if (!existingNames.has(item.name.toLowerCase())) {
      STATE.products.push({ id: uid(), name: item.name, price: item.price, ...(item.buyPrice != null ? { buyPrice: item.buyPrice } : {}) });
      existingNames.add(item.name.toLowerCase());
      added++;
    }
  });
  saveProducts();
  UI.userMsg = { ok: true, text: `Imported ${added} new products (skipped duplicates).`, forProduct: true };
  rerender();
}


/* ---------- 💸 MATUMIZI (expenses) — same records the POS uses, so both apps and all reports agree ---------- */
const EXP_CATS = ["Kodi", "Umeme", "Maji", "Usafiri", "Chakula", "Mshahara", "Matengenezo", "Mengineyo"];
function monthStart() { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-01"; }
function expensesIn(from, to) { return (STATE.posExpenses || []).filter((x) => !x.deleted && x.amount > 0 && (x.date || "") >= from && (x.date || "") <= to); }
function renderExpensesPage() {
  if (!UI.expForm) UI.expForm = { category: "Mengineyo", amount: "", via: "Cash", date: todayStr(), note: "" };
  if (!UI.expFrom) UI.expFrom = monthStart();
  if (!UI.expTo) UI.expTo = todayStr();
  const f = UI.expForm;
  const list = expensesIn(UI.expFrom, UI.expTo).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const total = list.reduce((s, x) => s + x.amount, 0);
  const byCat = {}; list.forEach((x) => (byCat[x.category] = (byCat[x.category] || 0) + x.amount));
  return `
  <div class="panel settings-panel">
    <h3>➕ Andika matumizi</h3>
    <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px">${EXP_CATS.map((c) => `<button class="btn btn-sm ${f.category === c ? "btn-primary" : "btn-ghost"}" onclick="UI.expForm.category='${c}';rerender();">${c}</button>`).join("")}</div>
    <input id="ex-amt" class="field" type="text" inputmode="numeric" placeholder="Kiasi (TSh)" value="${esc(f.amount)}" oninput="this.value=sanitizeNum(this.value);UI.expForm.amount=this.value">
    <div class="mode-toggle" style="max-width:320px;margin:8px 0">
      <button class="mode-btn ${f.via === "Cash" ? "active" : ""}" onclick="UI.expForm.via='Cash';rerender();">💵 Cash</button>
      <button class="mode-btn ${f.via !== "Cash" ? "active" : ""}" onclick="UI.expForm.via='Simu/Benki';rerender();">📱 Simu/Benki</button>
    </div>
    <label class="due-label">📅 Tarehe</label>
    <input id="ex-date" class="field" type="date" value="${esc(f.date)}" onchange="UI.expForm.date=this.value">
    <input id="ex-note" class="field" placeholder="Maelezo (mf. bodaboda kuleta mzigo)" value="${esc(f.note)}" oninput="UI.expForm.note=this.value">
    ${UI.expMsg ? `<p class="settings-msg ${UI.expMsg.ok ? "ok" : "err"}">${esc(UI.expMsg.text)}</p>` : ""}
    <button class="btn btn-primary" onclick="saveMainExpense()">💾 Hifadhi matumizi</button>
    <p style="font-size:11.5px;color:#6b7280;margin:8px 0 0">Matumizi haya yanaonekana pia kwenye POS (💸 Matumizi), na yanapunguzwa kwenye faida halisi ya Reports.</p>
  </div>
  <div class="panel" style="margin-top:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
      <h3 style="margin:0">💸 Matumizi <span style="color:#dc2636">${fmt(total)}</span></h3>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <input class="field field-sm" style="width:auto" type="date" value="${esc(UI.expFrom)}" onchange="UI.expFrom=this.value;rerender();">
        <span>→</span>
        <input class="field field-sm" style="width:auto" type="date" value="${esc(UI.expTo)}" onchange="UI.expTo=this.value;rerender();">
      </div>
    </div>
    ${Object.keys(byCat).length ? `<p style="font-size:12px;color:#6b7280;margin:0 0 10px">${Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => `${esc(c)}: <b>${fmt(v)}</b>`).join(" · ")}</p>` : ""}
    ${list.length ? `<table class="recent-table"><tbody>${list.map((x) => `<tr>
      <td><strong>${esc(x.category)}</strong><div style="font-size:11px;color:#8290a4">${esc(x.date)} · ${x.via === "Cash" ? "💵 Cash" : "📱 Simu/Benki"} · ${esc(x.userName || "")}</div>${x.note ? `<div style="font-size:12px">${esc(x.note)}</div>` : ""}</td>
      <td style="text-align:right;font-weight:700;color:#dc2636">${fmt(x.amount)}</td>
      <td style="text-align:right"><button class="icon-btn" onclick="deleteMainExpense('${esc(x.id)}')">🗑️</button></td></tr>`).join("")}</tbody></table>`
      : `<p class="empty-note">Hakuna matumizi kwenye kipindi hiki.</p>`}
  </div>`;
}
function saveMainExpense() {
  const f = UI.expForm, amt = Number(f.amount) || 0;
  if (amt <= 0) { UI.expMsg = { ok: false, text: "Andika kiasi cha matumizi." }; return rerender(); }
  if (!colRef) { UI.expMsg = { ok: false, text: "Hakuna mtandao wa cloud — jaribu tena." }; return rerender(); }
  const date = f.date || todayStr(), id = uid();
  const created = date === todayStr() ? Date.now() : new Date(date + "T12:00:00").getTime();
  const x = { id, createdAt: created, date, category: f.category, amount: amt, via: f.via === "Cash" ? "Cash" : "Simu/Benki", note: (f.note || "").trim(), userId: "main", userName: "Mfumo mkuu", deleted: false };
  STATE.posExpenses = (STATE.posExpenses || []).concat([x]);
  colRef.doc("posexp_" + id).set(x).then(onSaveSuccess).catch(onSaveError);
  UI.expForm = { category: f.category, amount: "", via: f.via, date: todayStr(), note: "" };
  UI.expMsg = { ok: true, text: `Imehifadhiwa: ${x.category} · ${fmt(amt)}` };
  rerender();
}
function deleteMainExpense(id) {
  const x = (STATE.posExpenses || []).find((y) => y.id === id); if (!x) return;
  if (!confirm(`Futa matumizi ya ${fmt(x.amount)} (${x.category})?`)) return;
  x.deleted = true;
  colRef.doc("posexp_" + id).set({ deleted: true, deletedAt: Date.now(), deletedBy: "Mfumo mkuu" }, { merge: true }).then(onSaveSuccess).catch(onSaveError);
  rerender();
}

/* ---------- DASHBOARD ---------- */
/* ---------- DASHBOARD (kituo cha biashara) ---------- */
function dbDay(d, n) { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
function dbShort(n) { n = Number(n) || 0; const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M" : a >= 1e3 ? Math.round(n / 1e3) + "k" : String(Math.round(n)); }
function dbDelta(cur, prev) {
  if (!prev && !cur) return `<span class="db-delta eq">—</span>`;
  if (!prev) return `<span class="db-delta up">▲ mpya</span>`;
  const p = Math.round(((cur - prev) / prev) * 100);
  return p === 0 ? `<span class="db-delta eq">0%</span>` : `<span class="db-delta ${p > 0 ? "up" : "dn"}">${p > 0 ? "▲" : "▼"} ${Math.abs(p)}%</span>`;
}
function dbSpark(vals) {
  const w = 96, h = 32, max = Math.max(1, ...vals), pts = vals.map((v, i) => [(i / Math.max(1, vals.length - 1)) * (w - 4) + 2, h - 3 - (v / max) * (h - 8)]);
  const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
  const last = pts[pts.length - 1];
  return `<svg class="db-spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d} L${w - 2} ${h} L2 ${h}Z" fill="currentColor" opacity=".1"/><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2.6" fill="currentColor"/></svg>`;
}
function dbNice(v) { if (v <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; }
function dbChart(days) {
  const narrow = window.innerWidth < 700, W = narrow ? 380 : 760, H = narrow ? 220 : 250, L = narrow ? 34 : 46, R = 8, T = 16, B = 30;
  const max = dbNice(Math.max(...days.map((d) => d.total))), cw = (W - L - R) / days.length, y = (v) => T + (H - T - B) * (1 - v / max);
  const DOW = ["J'pi", "J'tt", "J'nn", "J'tn", "Alh", "Iju", "J'mo"];
  let g = "";
  for (let i = 0; i <= 4; i++) { const v = (max * i) / 4, yy = y(v); g += `<line x1="${L}" x2="${W - R}" y1="${yy}" y2="${yy}" class="db-grid"/><text x="${L - 7}" y="${yy + 4}" text-anchor="end" class="db-axis">${dbShort(v)}</text>`; }
  const best = days.reduce((a, d, i) => (d.total > days[a].total ? i : a), 0);
  days.forEach((d, i) => {
    const bw = Math.min(34, cw * 0.62), x = L + i * cw + (cw - bw) / 2, yt = y(d.total), yp = y(Math.max(0, d.profit)), dt = new Date(d.date + "T12:00:00Z"), last = i === days.length - 1;
    g += `<rect x="${x}" y="${yt}" width="${bw}" height="${Math.max(0, H - B - yt)}" rx="4" class="db-bar"><title>${d.date} — mauzo ${fmt(d.total)}${UI.financialsUnlocked ? " · faida " + fmt(d.profit) : ""}</title></rect>`;
    if (UI.financialsUnlocked) g += `<rect x="${x + bw * 0.25}" y="${yp}" width="${bw * 0.5}" height="${Math.max(0, H - B - yp)}" rx="3" class="db-bar2"></rect>`;
    if (d.total && i === best) g += `<text x="${x + bw / 2}" y="${yt - 6}" text-anchor="middle" class="db-axis db-strong">${dbShort(d.total)}</text>`;
    if (!narrow || i % 2 === (days.length - 1) % 2) g += `<text x="${x + bw / 2}" y="${H - 9}" text-anchor="middle" class="db-axis${last ? " db-strong" : ""}">${last ? "Leo" : narrow ? dt.getUTCDate() : DOW[dt.getUTCDay()] + " " + dt.getUTCDate()}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Mauzo kwa siku 14 zilizopita" class="db-chart">${g}</svg>`;
}
const DB_ICON = {
  cart: '<path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6.2"/><circle cx="10" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  cal: '<rect x="3" y="4.5" width="18" height="16" rx="2.5"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  inbox: '<path d="M12 3v11M8 10l4 4 4-4"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
};
const dbIc = (k, cls) => `<svg class="${cls || "db-ico"}" viewBox="0 0 24 24" aria-hidden="true">${DB_ICON[k]}</svg>`;
function dbDonut(parts, total, label, unit, count) {
  const R = 54, C = 2 * Math.PI * R; let off = 0;
  const segs = parts.map((p) => { const len = total ? (p.v / total) * C : 0; const el = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${p.c}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(p.k)}: ${count ? p.v : fmt(p.v)}</title></circle>`; off += len; return el; }).join("");
  return `<svg viewBox="0 0 140 140" class="db-donut" role="img" aria-label="${esc(label)}"><circle cx="70" cy="70" r="${R}" fill="none" class="db-donut-bg" stroke-width="22"/>${segs}
    <text x="70" y="67" text-anchor="middle" class="db-donut-v">${count ? total : dbShort(total)}</text><text x="70" y="85" text-anchor="middle" class="db-donut-l">${esc(unit || "TSh")}</text></svg>`;
}
function dbTopBars(items) {
  const max = Math.max(1, ...items.map((x) => x.qty));
  return `<div class="db-hb">${items.map((x, i) => `<div class="db-hbr"><span class="db-n">${i + 1}</span><div class="db-hbm"><div class="db-hbt"><b title="${esc(x.name)}">${esc(x.name)}</b><span>${x.qty} pcs</span></div>
    <div class="db-hbbar"><i style="width:${Math.max(4, Math.round((x.qty / max) * 100))}%"></i></div><small>${fmt(x.total)}</small></div></div>`).join("")}</div>`;
}
DB_ICON.users = '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>';
DB_ICON.alert = '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>';
DB_ICON.wallet = '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z"/><circle cx="16" cy="14.5" r="1.3"/>';
DB_ICON.truck = '<path d="M2 6h11v10H2zM13 10h4l4 4v2h-8z"/><circle cx="6" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>';
DB_ICON.money = '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/>';
DB_ICON.edit = '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>';
function renderDashboard() {
  const fin = !!UI.financialsUnlocked;
  const t = todayStr(), m0 = t.slice(0, 8) + "01";
  const lines = reportLines().filter((x) => (x.date || "") >= m0);
  const top = {}; lines.forEach((x) => { const k = x.itemName || "—"; (top[k] = top[k] || { name: k, qty: 0, total: 0 }); top[k].qty += x.qty || 0; top[k].total += x.total || 0; });
  const topItems = Object.values(top).sort((a, b) => b.qty - a.qty).slice(0, 5);
  const expTotal = expensesIn(m0, t).reduce((a, x) => a + Number(x.amount || 0), 0);

  // bidhaa na stock
  const prods = STATE.products.filter((x) => !x.deleted);
  const items = STATE.stockItems;
  const nD = storeItems("dukani").length, nG = storeItems("godown").length;
  const zero = items.filter((it) => isZeroStock(it)), low = items.filter((it) => isLowStock(it) && !isZeroStock(it));
  const PAL = ["#B8932F", "#0E0E10", "#E3C46A", "#6B5A3A", "#D9CBA3", "#8C8778"];   // Luxury
  const cats = {}; items.forEach((it) => { const k = it.category || "Mengineyo"; cats[k] = (cats[k] || 0) + 1; });
  let catList = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  if (catList.length > 6) { const rest = catList.slice(5).reduce((a, x) => a + x[1], 0); catList = [...catList.slice(0, 5), ["Mengineyo", rest]]; }
  const catParts = catList.map(([k, v], i) => ({ k, v, c: PAL[i % PAL.length] }));

  // wasambazaji (kutoka mizigo iliyopokelewa)
  const sup = new Set();
  (STATE.deliveries || []).filter((d) => !d.archived && d.supplier).forEach((d) => sup.add(String(d.supplier).trim().toLowerCase()));
  STATE.stockMovements.filter((m) => m.type === "in" && m.supplier && !/^(bidhaa mpya|godown transfer)$/i.test(m.supplier)).forEach((m) => sup.add(String(m.supplier).trim().toLowerCase()));

  // shughuli za karibuni
  const day = (d) => Date.parse((d || "1970-01-01") + "T12:00:00");
  const acts = [], since = dbDay(t, -14), recentOk = (d) => (d || "") >= since;
  (STATE.posSales || []).filter((x) => !x.deleted && recentOk(x.date)).forEach((x) => acts.push({ ts: x.createdAt || day(x.date), ic: "cart", tone: "green", title: "Mauzo " + (x.no || ""), sub: (x.customer || "Mteja wa kawaida") + " · spea " + (x.items || []).reduce((a, i) => a + (Number(i.qty) || 0), 0), amt: fin ? fmt(x.total) : "" }));
  STATE.sales.filter((x) => recentOk(x.date)).forEach((x) => acts.push({ ts: x.createdAt || day(x.date), ic: "cart", tone: "green", title: "Mauzo: " + (x.itemName || ""), sub: (x.customer || "Mteja wa kawaida") + " · " + x.qty + " pcs", amt: fin ? fmt(x.total) : "" }));
  (STATE.deliveries || []).filter((d) => !d.archived && recentOk(d.date)).forEach((d) => acts.push({ ts: d.createdAt || day(d.date), ic: "truck", tone: "blue", title: "Mzigo umepokelewa", sub: (d.supplier || "Msambazaji") + " · bidhaa " + (d.rows || []).length + " · " + ((d.store || "dukani") === "godown" ? "Godown" : "Dukani"), amt: "" }));
  STATE.entries.filter((e) => !e.archived).forEach((e) => (e.payments || []).filter((p) => recentOk(p.date)).forEach((p) => acts.push({ ts: p.createdAt || day(p.date), ic: "money", tone: "purple", title: e.kind === "owed_to_me" ? "Malipo: " + e.name : "Umemlipa " + e.name, sub: e.kind === "owed_to_me" ? "deni limepungua" : "deni lako limepungua", amt: fmt(p.amount) })));
  acts.sort((a, b) => b.ts - a.ts);
  const alerts = zero.slice(0, 2).map((it) => ({ ts: Date.now(), ic: "alert", tone: "red", title: "Stock imeisha", sub: it.name + " · " + ((it.store || "dukani") === "godown" ? "Godown" : "Dukani"), amt: "" }));
  const feed = [...alerts, ...acts].slice(0, 5);
  const when = (ts) => { const d = new Date(ts); return d.getDate() + " " + ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ago", "Sep", "Okt", "Nov", "Des"][d.getMonth()] + " · " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };

  // bidhaa za karibuni (zilizoongezwa mwisho)
  const qtyByName = {}; items.forEach((it) => { const k = it.name.toLowerCase(); qtyByName[k] = (qtyByName[k] || 0) + qtyOf(it.id); });
  const itemByName = {}; items.forEach((it) => { itemByName[it.name.toLowerCase()] = itemByName[it.name.toLowerCase()] || it; });
  const recent = prods.slice(-6).reverse();

  const MON = ["Januari", "Februari", "Machi", "Aprili", "Mei", "Juni", "Julai", "Agosti", "Septemba", "Oktoba", "Novemba", "Desemba"], DOWL = ["Jumapili", "Jumatatu", "Jumanne", "Jumatano", "Alhamisi", "Ijumaa", "Jumamosi"];
  const now = new Date(), dt = new Date(t + "T12:00:00Z");
  const who = (STATE.settings && STATE.settings.ownerName) || "Eric";
  const lock = `<button class="db-lockw" onclick="setPage('reports')">${dbIc("lock", "db-ico-s")} Fungua kwa password ya ripoti</button>`;
  const kpi = (tone, icon, label, value, sub) => `<div class="db-kc ${tone}"><div class="db-kt">${dbIc(icon)}</div><div class="db-kb"><div class="db-kl">${label}</div><div class="db-kv">${value}</div><div class="db-ks">${sub}</div></div></div>`;
  const nameJs = jsArg;

  return `<div class="db">
  <section class="db-hero">
    <div><h1>Karibu, ${esc(who)}!</h1><p>Hiki ndicho kinachoendelea kwenye biashara yako ya spea leo.</p></div>
    <div class="db-heror">
      <div class="db-date">${dbIc("cal", "db-ico-d")}<div><b>${dt.getUTCDate()} ${MON[dt.getUTCMonth()].slice(0, 3)} ${dt.getUTCFullYear()}</b><small>${DOWL[dt.getUTCDay()]}, ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}</small></div></div>
      <button class="db-btn pri" onclick="setPage('mainstore')">${dbIc("inbox", "db-ico-s")} Pokea mzigo</button>
    </div>
  </section>

  <section class="db-kpis">
    ${kpi("blue", "box", "Bidhaa zote", prods.length.toLocaleString("en-US"), `Dukani ${nD} · Godown ${nG}`)}
    ${kpi("green", "wallet", "Matumizi ya mwezi huu", fin ? fmt(expTotal) : `<span class="db-dots">••••••</span>`, fin ? `<span class="db-kl-a" onclick="setPage('expenses')">Fungua matumizi →</span>` : lock)}
    ${kpi("orange", "alert", "Vitu vinavyoisha", (zero.length + low.length).toLocaleString("en-US"), zero.length + low.length ? `⚠ ${zero.length} zimeisha · ${low.length} ziko chini — agiza tena` : "✓ Stock iko sawa")}
    ${kpi("purple", "users", "Wasambazaji", sup.size.toLocaleString("en-US"), sup.size ? "kutoka mizigo uliyopokea" : "Bado hujarekodi mzigo")}
  </section>

  <section class="db-row">
    <div class="db-card db-span4">
      <div class="db-h"><h3>Zinazouzika zaidi · mwezi huu</h3></div>
      ${!fin ? `<div class="db-ok neutral db-center">${lock}</div>` : topItems.length ? dbTopBars(topItems) : `<div class="db-ok neutral">Bado hakuna mauzo mwezi huu</div>`}
    </div>
    <div class="db-card db-span4">
      <div class="db-h"><h3>Stock kwa kundi</h3><button class="db-link" onclick="setPage('products')">Bidhaa →</button></div>
      ${!catParts.length ? `<div class="db-ok neutral">Bado hakuna bidhaa kwenye stock</div>` : `<div class="db-donutw">${dbDonut(catParts, items.length, "Stock kwa kundi", "bidhaa", true)}<div class="db-keys">${catParts.map((p) => `<div><i style="background:${p.c}"></i><span>${esc(p.k)}</span><b>${Math.round((p.v / items.length) * 100)}%</b></div>`).join("")}</div></div>`}
    </div>
    <div class="db-card db-span4">
      <div class="db-h"><h3>Shughuli za karibuni</h3></div>
      ${!feed.length ? `<div class="db-ok neutral">Bado hakuna shughuli</div>` : `<div class="db-list">${feed.map((a) => `<div class="db-act"><span class="db-ai ${a.tone}">${dbIc(a.ic, "db-ico-a")}</span><div class="db-ln"><b>${esc(a.title)}</b><small>${esc(a.sub)}</small></div><div class="db-aw">${a.amt ? `<b>${a.amt}</b>` : ""}<small>${when(a.ts)}</small></div></div>`).join("")}</div>`}
    </div>
  </section>

  <section class="db-card">
    <div class="db-h"><h3>Bidhaa za karibuni</h3><button class="db-btn pri sm" onclick="setPage('products')">＋ Ongeza bidhaa</button></div>
    ${!recent.length ? `<div class="db-ok neutral">Bado hakuna bidhaa. Bonyeza ＋ Ongeza bidhaa.</div>` : `<div class="db-tw"><table class="db-t"><thead><tr><th>#</th><th>Picha</th><th>Jina la bidhaa</th><th>Kundi</th><th class="r">Stock</th><th class="r">Bei (TSh)</th><th>Hali</th><th></th></tr></thead><tbody>
      ${recent.map((pr, i) => { const k = pr.name.toLowerCase(), it = itemByName[k], q = qtyByName[k] || 0, st = !it ? ["mute", "Haipo stock"] : q <= 0 ? ["bad", "Imeisha"] : isLowStock(it) ? ["warn", "Inakaribia kuisha"] : ["good", "Ipo"];
        return `<tr><td class="m">${i + 1}</td><td>${photoBox(pr.name, "ph-box db-ph")}</td><td><b>${esc(pr.name)}</b></td><td class="m">${esc((it && it.category) || "—")}</td><td class="r">${it ? q : "—"}</td><td class="r">${Math.round(pr.price || 0).toLocaleString("en-US")}</td><td><span class="db-tag ${st[0]}">${st[1]}</span></td>
          <td><button class="db-ed" aria-label="Badilisha ${esc(pr.name)}" onclick="UI.productSearch='${nameJs(pr.name)}';setPage('products')">${dbIc("edit", "db-ico-s")}</button></td></tr>`; }).join("")}
    </tbody></table></div>`}
  </section>

  <div class="db-foot"><span>Stock bora · Kazi rahisi · Faida zaidi</span><span>Spea leo · Safari salama kesho</span></div>
  </div>`;
}

function statCard(label, value, sub, colorClass) {
  return `<div class="stat-card ${colorClass}"><h4>${label}</h4><h2>${value}</h2><p>${sub}</p></div>`;
}

function renderReminderBar(active) {
  const due = active.filter((e) => dueStatus(e));
  if (due.length === 0) return "";
  const toCollect = due.filter((e) => e.kind === "owed_to_me");
  const toPay = due.filter((e) => e.kind === "i_owe");
  return `
  <div class="reminder-bar">
    <div class="reminder-title">⚠️ Today's Reminders</div>
    ${toPay.length ? `<div class="reminder-group"><span class="reminder-group-label rust">You need to pay:</span>
      ${toPay.map((e) => `<span class="reminder-chip ${dueStatus(e)}">${esc(e.name)} — ${fmt(balanceOf(e))}</span>`).join("")}</div>` : ""}
    ${toCollect.length ? `<div class="reminder-group"><span class="reminder-group-label green">They need to pay you:</span>
      ${toCollect.map((e) => `<span class="reminder-chip ${dueStatus(e)}">${esc(e.name)} — ${fmt(balanceOf(e))}</span>`).join("")}</div>` : ""}
  </div>`;
}

/* ---------- ALERTS ---------- */
function renderAlerts() {
  const active = STATE.entries.filter((e) => !e.archived);
  const overdue = active.filter((e) => dueStatus(e) === "overdue");
  const dueToday = active.filter((e) => dueStatus(e) === "today");
  return `
  <div class="panel">
    <h3>🔴 Overdue (${overdue.length})</h3>
    ${overdue.length === 0 ? `<p class="empty-note">Nothing overdue. Well done!</p>` : overdue.map(alertRow).join("")}
  </div>
  <div class="panel" style="margin-top:16px">
    <h3>🕒 Due Today (${dueToday.length})</h3>
    ${dueToday.length === 0 ? `<p class="empty-note">Nothing due today.</p>` : dueToday.map(alertRow).join("")}
  </div>
  <div class="panel" style="margin-top:16px">
    <h3>🏪 Dukani Stock Alerts</h3>
    ${renderStockAlertGroup("dukani")}
  </div>
  <div class="panel" style="margin-top:16px">
    <h3>🏭 Godown Stock Alerts</h3>
    ${renderStockAlertGroup("godown")}
  </div>`;
}
function renderStockAlertGroup(store) {
  const low = storeItems(store).filter((it) => isLowStock(it) && !isZeroStock(it));
  const zero = storeItems(store).filter((it) => isZeroStock(it));
  if (low.length === 0 && zero.length === 0) return `<p class="empty-note">All stock levels are fine.</p>`;
  return `
    ${zero.map((it) => `
      <div class="alert">
        <div class="alert-icon overdue">⛔</div>
        <div class="alert-body"><strong>${esc(it.name)} is out of stock</strong><small>Zero remaining</small></div>
      </div>`).join("")}
    ${low.map((it) => `
      <div class="alert">
        <div class="alert-icon overdue">📦</div>
        <div class="alert-body"><strong>${esc(it.name)} is running low</strong><small>Only ${qtyOf(it.id)} left (limit: ${it.lowStockLimit})</small></div>
      </div>`).join("")}`;
}
function alertRow(e) {
  const status = dueStatus(e);
  const isPay = e.kind === "i_owe";
  return `
  <div class="alert">
    <div class="alert-icon ${status}">${status === "overdue" ? "⛔" : "🕒"}</div>
    <div class="alert-body">
      <strong>${isPay ? "Pay " + esc(e.name) : "Collect from " + esc(e.name)} — ${fmt(balanceOf(e))}</strong>
      <small>${status === "overdue" ? "Overdue since" : "Due"} ${e.dueDate}${e.phone ? " · " + esc(e.phone) : ""}</small>
    </div>
    <div class="alert-dir ${isPay ? "rust" : "green"}">${isPay ? "↑" : "↓"}</div>
  </div>`;
}

/* ---------- SALES ---------- */
function avgBuyPrice(itemId) {
  const c = stockCache();
  const q = c.inQty[itemId];
  return q > 0 ? c.inCost[itemId] / q : null;
}

function startNewSale() {
  UI.saleForm = { store: UI.salesStore || "dukani", customer: "", date: todayStr(), _day: todayStr(), rows: [{ id: uid(), itemName: "", price: "", qty: "" }] };
  rerender();
}
function setSaleField(field, value) {
  if (!UI.saleForm) startNewSale();
  UI.saleForm[field] = value;
  if (TYPING_FIELDS.includes(field)) return;
  rerender();
}
function normName(s) { return String(s || "").trim().replace(/\s+/g, " ").toLowerCase(); }
// jina lile lile (bila kujali herufi kubwa/nafasi za ziada); zikiwa mbili, chukua yenye stock zaidi
function saleStockItem(f, name) {
  const n = normName(name);
  const all = STATE.stockItems.filter((it) => normName(it.name) === n && (it.store || "dukani") === f.store);
  if (all.length < 2) return all[0];
  return all.slice().sort((x, y) => qtyOf(y.id) - qtyOf(x.id))[0];
}
function saleRowHint(f, r) {
  if (!r.itemName.trim()) return "";
  if (!inProducts(r.itemName)) return notInProductsMsg(r.itemName);
  const stockItem = saleStockItem(f, r.itemName);
  if (!stockItem) {
    const other = f.store === "godown" ? "dukani" : "godown";
    const o = saleStockItem({ store: other }, r.itemName);
    return `<span style="color:#dc2636">⚠️ Haipo ${f.store === "godown" ? "Godown" : "Dukani"}${o ? ` — iko ${other === "godown" ? "Godown" : "Dukani"} (${qtyOf(o.id)}). Hamisha kwanza au badilisha stoo juu.` : " — haijaingizwa kwenye stock bado."}</span>`;
  }
  const available = qtyOf(stockItem.id);
  if (available <= 0) return `<span style="color:#dc2636">⚠️ ${available} in stock</span> <button type="button" class="icon-btn" style="font-size:12px" onclick="openItemHistory('${stockItem.id}')">📜 kwa nini?</button>`;
  const buyP = buyPriceOf(stockItem);
  const txt = `${available} in stock`;
  if (buyP == null) return txt + " · no buying price on record (set it in Products or when receiving)";
  // profit/loss is no longer shown here (owner's request, 2026-10-16); buying price stays
  return txt + ` · bought at ${fmt(buyP)}`;
}
function refreshSaleTotals(rowId) {
  const f = UI.saleForm;
  const r = f.rows.find((x) => x.id === rowId);
  if (r) {
    setText("lt-" + rowId, fmt((Number(r.price) || 0) * (Number(r.qty) || 0)));
    const hint = document.getElementById("slh-" + rowId);
    if (hint) hint.innerHTML = saleRowHint(f, r);
  }
  setText("gt-sale", fmt(f.rows.reduce((s, x) => s + (Number(x.price) || 0) * (Number(x.qty) || 0), 0)));
}
function setSaleRow(rowId, field, value) {
  const f = UI.saleForm;
  const row = f.rows.find((r) => r.id === rowId);
  if (!row) return;
  row[field] = value;
  if (field === "itemName") {   // v81: angalia Products papo hapo kila herufi
    markProdField(document.getElementById("slr-name-" + rowId));
    const h = document.getElementById("slh-" + rowId);
    if (h) h.innerHTML = saleRowHint(f, row);
    return;
  }
  refreshSaleTotals(rowId);
}
// When an item name is chosen: fill in its SELLING price from Products (you can still change it).
function onSaleItemChange(rowId) {
  const f = UI.saleForm;
  const row = f.rows.find((r) => r.id === rowId);
  if (!row) return;
  const p = productByName(row.itemName);
  if (p) row.itemName = p.name;   // v84: andika kama ilivyo Products
  if (p && Number(p.price) > 0 && !row.price) row.price = String(p.price);
  rerender();
}
function addSaleRow() {
  UI.saleForm.rows.push({ id: uid(), itemName: "", price: "", qty: "" });
  rerender();
}
function removeSaleRow(rowId) {
  UI.saleForm.rows = UI.saleForm.rows.filter((r) => r.id !== rowId);
  rerender();
}
function setSalesStore(store) {
  UI.salesStore = store;
  if (UI.saleForm) UI.saleForm.store = store;
  rerender();
}

/* ---------- Chagua bidhaa kwa vibox (tiles) — Record a Sale ----------
   Bidhaa za stock ya Dukani/Godown zinaonekana kama vibox: jina, kundi, bei, idadi iliyopo.
   Ukibonyeza kibox: inaongezwa kwenye mauzo (ukibonyeza tena, idadi inaongezeka). */
function salePickItems(f) {
  const p = UI.salePick || (UI.salePick = { q: "", cat: "All" });
  const words = p.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const all = STATE.stockItems.filter((it) => (it.store || "dukani") === f.store);
  const list = all.filter((it) => (p.cat === "All" || (it.category || "Other") === p.cat) && words.every((w) => it.name.toLowerCase().includes(w)))
    .map((it) => { const pr = productByName(it.name); return { id: it.id, name: it.name, cat: it.category || "Other", qty: qtyOf(it.id), low: Number(it.lowStockLimit) || 0, price: pr && Number(pr.price) > 0 ? Number(pr.price) : 0, np: !inProducts(it.name) }; })
    .sort((a, b) => (b.qty > 0) - (a.qty > 0) || a.name.localeCompare(b.name));
  return { all, list };
}
function salePickTiles(f) {
  const { list } = salePickItems(f);
  const inSale = {};
  f.rows.forEach((r) => { const k = normName(r.itemName); if (k) inSale[k] = (inSale[k] || 0) + (Number(r.qty) || 0); });
  const shown = list.slice(0, 400);
  const note = searchProdNote((UI.salePick || {}).q);
  return note + (shown.length ? shown.map((i) => {
    const n = inSale[normName(i.name)] || 0;
    if (i.np) return `<button type="button" class="pick-tile out np-tile" onclick="pickSaleItem('${i.id}')" title="Jina hili halipo kwenye Products"><span class="pk-name">${esc(i.name)}</span><span class="pk-cat">${esc(i.cat)}</span><span class="pk-qty low">⛔ Haipo kwenye Products</span></button>`;
    return `<button type="button" class="pick-tile${i.qty <= 0 ? " out" : ""}${n ? " on" : ""}" onclick="${i.qty <= 0 ? `openItemHistory('${i.id}')` : `pickSaleItem('${i.id}')`}" title="${i.qty <= 0 ? "Bonyeza uone kwa nini ni 0" : ""}">
      ${n ? `<span class="pk-n">🛒 ${n}</span>` : ""}
      ${photoOf(i.name) ? `<span class="pk-ph"><img src="${photoSrc(i.name)}" alt="" loading="lazy"></span>` : ""}<span class="pk-name">${esc(i.name)}</span><span class="pk-cat">${esc(i.cat)}</span>
      <span class="pk-price">${i.price ? fmt(i.price) : "No price"}</span>
      <span class="pk-qty${i.qty > 0 && i.qty <= i.low ? " low" : ""}">${i.qty < 0 ? "⚠️ " + i.qty + " · 📜 kwa nini?" : i.qty === 0 ? "0 · 📜 kwa nini?" : (i.qty <= i.low ? "⚠️ " : "") + i.qty + " in stock"}</span></button>`;
  }).join("") + (list.length > shown.length ? `<div class="pick-more">Showing ${shown.length} of ${list.length} — type to search</div>` : "")
    : (note ? "" : `<div class="pick-more">No item found</div>`));
}
function refreshSalePick() { const g = document.getElementById("sp-grid"); if (g && UI.saleForm) g.innerHTML = salePickTiles(UI.saleForm); }
function setSalePickCat(c) { (UI.salePick || (UI.salePick = { q: "", cat: "All" })).cat = c; rerender(); }
function pickSaleItem(id) {
  const f = UI.saleForm; if (!f) return;
  const it = STATE.stockItems.find((x) => x.id === id); if (!it) return;
  if (!inProducts(it.name)) { alert(`⛔ "${it.name}" haipo kwenye Products.\n\nNenda Products uiongeze (jina lile lile), kisha urudi kuuza.`); return; }
  const k = it.name.toLowerCase();
  let row = f.rows.find((r) => normName(r.itemName) === normName(k));
  if (row) row.qty = String((Number(row.qty) || 0) + 1);
  else {
    row = f.rows.find((r) => !r.itemName.trim());
    if (!row) { row = { id: uid(), itemName: "", price: "", qty: "" }; f.rows.push(row); }
    row.itemName = it.name; row.qty = "1";
    const pr = productByName(it.name);
    if (pr && Number(pr.price) > 0) row.price = String(pr.price);
  }
  rerender();
}

function renderSalesPage() {
  if (!UI.salesStore) UI.salesStore = "dukani";
  if (!UI.salesView) UI.salesView = "day";
  if (!UI.saleForm) UI.saleForm = { store: UI.salesStore, customer: "", date: todayStr(), _day: todayStr(), rows: [{ id: uid(), itemName: "", price: "", qty: "" }] };
  const f = UI.saleForm;
  // Fomu iliyofunguliwa jana (tablet iliachwa wazi usiku, au rasimu iliyorudishwa) isiandike mauzo ya leo kwa tarehe ya jana —
  // hiyo ndiyo ilikuwa inafanya mauzo mapya kuingia kwenye faili la zamani la mteja.
  if (f._day !== todayStr()) { f.date = todayStr(); f._day = todayStr(); }
  const grandTotal = f.rows.reduce((s, r) => s + (Number(r.price) || 0) * (Number(r.qty) || 0), 0);
  const salesInStore = STATE.sales.filter((s) => (s.store || "dukani") === UI.salesStore && !s.archived);
  const salesByDay = {};
  salesInStore.forEach((s) => { (salesByDay[s.date] = salesByDay[s.date] || []).push(s); });
  const days = Object.keys(salesByDay).sort((a, b) => (a < b ? 1 : -1));
  const salesByCustomer = {};
  salesInStore.forEach((s) => { const c = s.customer && s.customer.trim() ? s.customer.trim() : "Walk-in Customer"; (salesByCustomer[c] = salesByCustomer[c] || []).push(s); });
  const custQ = (UI.custSearch || "").trim().toLowerCase();
  // mteja aliyeuziwa karibuni anakaa juu (orodha inaonyesha 25 kwanza — mteja mpya asifichwe chini)
  const lastAt = (c) => salesByCustomer[c].reduce((m, x) => Math.max(m, x.createdAt || Date.parse((x.date || "1970-01-01") + "T12:00:00")), 0);
  const customers = Object.keys(salesByCustomer).filter((c) => !custQ || c.toLowerCase().includes(custQ)).sort((a, b) => lastAt(b) - lastAt(a) || a.localeCompare(b));

  return `
  <div class="mode-toggle" style="max-width:320px">
    <button class="mode-btn ${UI.salesStore === "dukani" ? "active" : ""}" onclick="setSalesStore('dukani')">🏪 Dukani</button>
    <button class="mode-btn ${UI.salesStore === "godown" ? "active" : ""}" onclick="setSalesStore('godown')">🏭 Godown</button>
  </div>

  ${pendingSalesNote()}
  ${lostSalesPanel()}
  ${restoredSalesPanel()}
  <div class="panel" style="margin-top:12px">
    <h3>➕ Record a Sale — ${UI.salesStore === "godown" ? "Godown" : "Dukani"}</h3>
    <input id="sl-customer" class="field" placeholder="Customer name (optional)" value="${esc(f.customer)}" oninput="setSaleField('customer',this.value)">
    <label class="due-label">📅 Date of sale</label>
    <input id="sl-date" class="field" type="date" value="${esc(f.date)}" oninput="setSaleField('date',this.value)">
    <div class="pick-box">
      <input id="sp-q" class="field" type="search" autocomplete="off" placeholder="🔍 Search item… (tap a box to add it)" value="${esc((UI.salePick || {}).q || "")}" oninput="(UI.salePick || (UI.salePick = { q: '', cat: 'All' })).q = this.value; refreshSalePick()">
      <div class="pick-chips">${["All", ...[...new Set(salePickItems(f).all.map((it) => it.category || "Other"))].sort()].map((c) => `<button type="button" class="chip-btn ${((UI.salePick || {}).cat || "All") === c ? "active" : ""}" onclick="setSalePickCat('${esc(c)}')">${esc(c)}</button>`).join("")}</div>
      <div class="pick-grid" id="sp-grid">${salePickTiles(f)}</div>
    </div>
    <div class="items-block" style="margin-top:10px">
      <div class="item-row item-row-head" style="grid-template-columns:1.4fr .9fr .6fr .9fr auto">
        <span>Item</span><span>Price</span><span>Qty</span><span>Total</span><span></span>
      </div>
      ${f.rows.map((r) => {
        const lineTotal = (Number(r.price) || 0) * (Number(r.qty) || 0);
        return `
        <div class="item-row" style="grid-template-columns:1.4fr .9fr .6fr .9fr auto">
          <input list="product-datalist" id="slr-name-${r.id}" class="field field-sm${inProducts(r.itemName) ? "" : " np-bad"}" placeholder="Type item name" value="${esc(r.itemName)}" oninput="setSaleRow('${r.id}','itemName',this.value)" onchange="onSaleItemChange('${r.id}')">
          <input id="slr-price-${r.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Selling price" value="${esc(r.price)}" oninput="this.value=sanitizeNum(this.value);setSaleRow('${r.id}','price',this.value)">
          <input id="slr-qty-${r.id}" class="field field-sm" type="text" inputmode="numeric" placeholder="Qty" value="${esc(r.qty)}" oninput="this.value=sanitizeNum(this.value);setSaleRow('${r.id}','qty',this.value)">
          <span class="item-line-total" id="lt-${r.id}">${fmt(lineTotal)}</span>
          ${f.rows.length > 1 ? `<button class="icon-btn" onclick="removeSaleRow('${r.id}')">🗑️</button>` : `<span></span>`}
        </div>
        <div id="slh-${r.id}" style="font-size:10.5px;color:#8290a4;margin:-4px 0 6px 2px">${saleRowHint(f, r)}</div>`;
      }).join("")}
      <button class="add-row-btn" onclick="addSaleRow()">＋ Add Item</button>
      <div class="grand-total-row"><span>Grand Total</span><span id="gt-sale">${fmt(grandTotal)}</span></div>
    </div>
    ${UI.saleMsg ? `<p class="settings-msg ${UI.saleMsg.ok ? "ok" : "err"}">${esc((UI.saleMsg.ids || []).some(isSalePending) ? UI.saleMsg.wait : UI.saleMsg.text)}</p>` : ""}
    <button class="btn btn-primary" style="margin-top:10px" onclick="submitSale()">Record Sale</button>
  </div>

  <div class="panel" style="margin-top:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px">
      <h3 style="margin:0">Sales — ${UI.salesStore === "godown" ? "Godown" : "Dukani"}</h3>
      <div class="mode-toggle" style="max-width:220px;margin:0">
        <button class="mode-btn ${UI.salesView === "day" ? "active" : ""}" onclick="UI.salesView='day';rerender();">📅 By Day</button>
        <button class="mode-btn ${UI.salesView === "customer" ? "active" : ""}" onclick="UI.salesView='customer';rerender();">👤 By Customer</button>
      </div>
    </div>
    ${!UI.salesListUnlocked ? salesLockBox() : ""}
    ${!UI.salesListUnlocked ? "" : UI.salesView === "customer" ? `<input id="cust-search-input" type="search" autocomplete="off" class="field field-sm" style="max-width:280px;margin-bottom:12px" placeholder="🔍 Tafuta mteja…" value="${esc(UI.custSearch || "")}" oninput="UI.custSearch=this.value;softRerender();">` : ""}
    ${!UI.salesListUnlocked ? "" : (UI.salesView === "day" ? (
      days.length === 0 ? `<p class="empty-note">No sales recorded yet.</p>` : (window.__files = [], days.slice(0, UI.salesDaysShown || 10).map((day, dn) => {
        const list = salesByDay[day];
        // FOLDA YA SIKU: wateja wote wa tarehe hii, kila mteja faili lake
        const byC = {}; list.forEach((x) => { const c = fileCust(x) || "Walk-in Customer"; (byC[c] = byC[c] || []).push(x); });
        const cs = Object.keys(byC).sort((a, b) => Math.max(...byC[b].map((x) => x.createdAt || 0)) - Math.max(...byC[a].map((x) => x.createdAt || 0)));
        const di = window.__files.push({ date: day, store: UI.salesStore, first: dn === 0 }) - 1;
        const dkey = "D|" + day, dopen = UI.fileOpen && dkey in UI.fileOpen ? UI.fileOpen[dkey] : dn === 0;
        return `
        <div style="border:1px solid var(--line);border-radius:8px;margin-bottom:10px;overflow:hidden">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;background:var(--paper-alt);cursor:pointer" onclick="toggleSaleFile(${di},'D')">
            <strong style="font-size:13.5px">${dopen ? "▾" : "▸"} 🗂️ ${esc(rcDate(day))} <span style="font-weight:400;color:#8290a4">· wateja ${cs.length} · bidhaa ${list.length}</span></strong>
            <span style="display:flex;align-items:center;gap:6px" onclick="event.stopPropagation()">
              <button class="btn btn-sm btn-primary" onclick="pdfSaleFile(${di})">📄 PDF ya siku</button>
              <button class="btn btn-sm btn-ghost" style="color:#b91c1c" onclick="deleteSaleFile(${di})">🗑️ Futa siku nzima</button>
            </span>
          </div>
          ${dopen ? cs.map((c) => {
            const fl = byC[c], i = window.__files.push({ cust: c, date: day, store: UI.salesStore, first: false }) - 1;
            const key = c + "|" + day, open = UI.fileOpen && key in UI.fileOpen ? UI.fileOpen[key] : false;
            return `<div style="border-top:1px solid var(--line)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px 8px 24px;cursor:pointer" onclick="toggleSaleFile(${i})">
                <span style="font-size:13px">${open ? "▾" : "▸"} 📁 👤 <b>${esc(c)}</b> <span style="color:#8290a4">· bidhaa ${fl.length}</span></span>
                <span style="display:flex;align-items:center;gap:6px" onclick="event.stopPropagation()">
                  <b style="color:var(--green);margin-right:4px">${fmt(fl.reduce((a, x) => a + x.total, 0))}</b>
                  <button class="btn btn-sm btn-ghost" onclick="printSaleFile(${i})">🖨️ Print</button>
                  <button class="btn btn-sm btn-ghost" onclick="pdfSaleFile(${i})">📄 PDF</button>
                  <button class="btn btn-sm btn-ghost" style="color:#b91c1c" onclick="deleteSaleFile(${i})">🗑️</button>
                </span>
              </div>
              ${open ? `<table class="recent-table"><tbody>${fl.map((x) => renderSaleRow(x)).join("")}</tbody></table>` : ""}
            </div>`;
          }).join("") : ""}
        </div>`;
      }).join("")) + (days.length > (UI.salesDaysShown || 10) ? `<button class="btn btn-ghost" style="width:100%;margin-top:4px" onclick="UI.salesDaysShown=(UI.salesDaysShown||10)+10;rerender();">⬇️ Onyesha siku 10 zaidi (${days.length - (UI.salesDaysShown || 10)} zimebaki)</button>` : "")
    ) : (
      customers.length === 0 ? `<p class="empty-note">${custQ ? "Hakuna mteja anayelingana na \"" + esc(UI.custSearch) + "\"." : "No sales recorded yet."}</p>` : (window.__files = [], customers.slice(0, UI.custShown || 25).map((cust) => {
        const list = salesByCustomer[cust];
        // FAILI: kila siku ya mauzo ni faili lake — mauzo ya juzi hayachanganyiki na ya leo
        const byDay = {}; list.forEach((x) => (byDay[x.date || ""] = byDay[x.date || ""] || []).push(x));
        const fdays = Object.keys(byDay).sort((a, b) => (a < b ? 1 : -1));
        return `
        <div style="border:1px solid var(--line);border-radius:8px;margin-bottom:10px;overflow:hidden">
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:var(--paper-alt)">
            <strong style="font-size:13px">👤 ${esc(cust)} <span style="font-weight:400;color:#8290a4">(faili ${fdays.length})</span></strong>
          </div>
          ${fdays.map((d, n) => {
            const fl = byDay[d], i = window.__files.push({ cust, store: UI.salesStore, date: d, first: n === 0 }) - 1;
            const key = cust + "|" + d, open = UI.fileOpen && key in UI.fileOpen ? UI.fileOpen[key] : n === 0;
            return `<div style="border-top:1px solid var(--line)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;cursor:pointer" onclick="toggleSaleFile(${i})">
                <span style="font-size:13px">${open ? "▾" : "▸"} 📁 <b>${esc(rcDate(d))}</b> <span style="color:#8290a4">· bidhaa ${fl.length}</span></span>
                <span style="display:flex;align-items:center;gap:6px" onclick="event.stopPropagation()">
                  <button class="btn btn-sm btn-ghost" onclick="printSaleFile(${i})">🖨️ Print</button>
                  <button class="btn btn-sm btn-primary" onclick="pdfSaleFile(${i})">📄 PDF</button>
                  <button class="btn btn-sm btn-ghost" style="color:#b91c1c" onclick="deleteSaleFile(${i})">🗑️ Futa faili</button>
                </span>
              </div>
              ${open ? `<table class="recent-table"><tbody>${fl.map((x) => renderSaleRow(x)).join("")}</tbody></table>` : ""}
            </div>`;
          }).join("")}
        </div>`;
      }).join("") + (customers.length > (UI.custShown || 25) ? `<button class="btn btn-ghost" style="width:100%;margin-top:4px" onclick="UI.custShown=(UI.custShown||25)+25;rerender();">⬇️ Onyesha wateja 25 zaidi (${customers.length - (UI.custShown || 25)} wamebaki) — au tafuta jina juu</button>` : ""))
    )) + oldDeletedNote()}
  </div>`;
}
function renderSaleRow(s) {
  if (UI.editingSaleId === s.id) {
    const f = UI.editSaleForm;
    return `<tr><td colspan="4">
      <div class="entry-form" style="margin:6px 0">
        <input id="es-customer" class="field field-sm" placeholder="Customer name" value="${esc(f.customer)}" oninput="UI.editSaleForm.customer=this.value">
        <input id="es-item" class="field field-sm" placeholder="Item" value="${esc(f.itemName)}" oninput="UI.editSaleForm.itemName=this.value">
        <input id="es-price" class="field field-sm" type="text" inputmode="decimal" placeholder="Price" value="${esc(f.sellPrice)}" oninput="this.value=sanitizeNum(this.value);UI.editSaleForm.sellPrice=this.value">
        <input id="es-qty" class="field field-sm" type="text" inputmode="numeric" placeholder="Qty" value="${esc(f.qty)}" oninput="this.value=sanitizeNum(this.value);UI.editSaleForm.qty=this.value">
        <div class="form-actions">
          <button class="btn btn-ghost btn-sm" onclick="UI.editingSaleId=null;rerender();">Cancel</button>
          <button class="btn btn-primary btn-sm" onclick="saveEditedSale('${s.id}')">Save</button>
        </div>
      </div>
    </td></tr>`;
  }
  return `
    <tr>
      <td>${esc(s.itemName)}${s.customer ? ` <span style="color:#8290a4;font-size:11px">· ${esc(s.customer)}</span>` : ""}${isSalePending(s.id) ? ` <span title="Iko kwenye kifaa hiki tu — usifunge app" style="font-size:10px;font-weight:700;background:#fef3c7;color:#92400e;border-radius:10px;padding:1px 6px">⏳ cloud</span>` : ""}${s.restored ? ` <span title="Yalipotea mtandao ulipokatika, yamerudishwa na mfumo${s.custGuess ? " · mteja amekisiwa kutoka oda ile ile" : ""}${s.priceGuess ? " · bei kutoka Products" : ""}" style="font-size:10px;font-weight:700;background:#e0e7ff;color:#3730a3;border-radius:10px;padding:1px 6px">♻️ yamerudishwa${s.soldAt ? " · " + fmtTime(s.soldAt) : ""}</span>` : ""}</td>
      <td>${s.qty} × ${fmt(s.sellPrice)}</td>
      <td class="rt-amount">${fmt(s.total)}</td>
      <td style="white-space:nowrap">
        <button class="icon-btn" style="color:#1677ff" onclick="startEditSale('${s.id}')">✏️</button>
        <button class="icon-btn" onclick="deleteSale('${s.id}')">🗑️</button>
      </td>
    </tr>`;
}
function startEditSale(id) {
  const s = STATE.sales.find((x) => x.id === id);
  if (!s) return;
  UI.editingSaleId = id;
  UI.editSaleForm = { customer: s.customer || "", itemName: s.itemName, sellPrice: String(s.sellPrice), qty: String(s.qty) };
  rerender();
}
function saveEditedSale(id) {
  const f = UI.editSaleForm;
  const newQty = Number(f.qty);
  const newPrice = Number(f.sellPrice);
  if (!newQty || newQty <= 0 || !newPrice || newPrice <= 0) return;
  const sale = STATE.sales.find((s) => s.id === id);
  if (!sale) return;
  // v133: stock inahesabiwa na mauzo ya POS pia; ukibadili jina la bidhaa, stock inahama kwenda bidhaa sahihi
  let item = STATE.stockItems.find((it) => it.id === sale.itemId);
  const renamed = normName(f.itemName) !== normName(sale.itemName);
  if (renamed) {
    if (!f.itemName.trim() || !inProducts(f.itemName)) { UI.saleMsg = { ok: false, text: `⛔ "${f.itemName.trim()}" haipo kwenye Products.` }; return rerender(); }
    item = saleStockItem({ store: sale.store || "dukani" }, f.itemName);
    if (!item) { UI.saleMsg = { ok: false, text: `"${f.itemName.trim()}" haipo kwenye stock ya ${sale.store === "godown" ? "Godown" : "Dukani"}.` }; return rerender(); }
  }
  const mv = STATE.stockMovements.find((m) => m.id === sale.movementId);
  if (item && mv) {
    const available = qtyOf(item.id) + (mv.itemId === item.id ? Number(mv.qty) || 0 : 0);
    const more = mv.itemId !== item.id || newQty > Number(mv.qty);
    if (more && newQty > available) { UI.saleMsg = { ok: false, text: `Not enough stock — only ${available} available.` }; return rerender(); }
  }
  const customer = f.customer.trim();
  const moved = renamed ? { itemId: item.id, buyPrice: buyPriceOf(item) } : {};
  STATE.stockMovements = STATE.stockMovements.map((m) => (m.id === sale.movementId ? { ...m, ...moved, qty: newQty, price: newPrice, customer } : m));
  STATE.sales = STATE.sales.map((s) => (s.id === id ? { ...s, ...moved, customer, itemName: renamed ? canonName(item.name) : s.itemName, sellPrice: newPrice, qty: newQty, total: newPrice * newQty } : s));
  saveStockMovements();
  saveSales();
  UI.editingSaleId = null;
  rerender();
}
function submitSale() {
  const f = UI.saleForm;
  if (!f) return;
  if (f._day !== todayStr()) { f.date = todayStr(); f._day = todayStr(); }   // fomu ya jana -> mauzo ni ya leo
  UI.saleMsg = null;
  const notProd = f.rows.filter((r) => r.itemName.trim() && !inProducts(r.itemName));
  if (notProd.length) { UI.saleMsg = { ok: false, text: `⛔ Haipo kwenye Products: ${notProd.map((r) => r.itemName.trim()).join(", ")}. Ongeza kwanza kwenye Products au chagua jina sahihi.` }; return rerender(); }
  const validRows = f.rows.filter((r) => r.itemName.trim() && Number(r.price) > 0 && Number(r.qty) > 0);
  if (validRows.length === 0) { UI.saleMsg = { ok: false, text: "Add at least one item with a price and quantity." }; return rerender(); }

  const wanted = {};
  for (const r of validRows) {
    const stockItem = saleStockItem(f, r.itemName);
    if (!stockItem) { UI.saleMsg = { ok: false, text: `"${r.itemName}" was not found in ${f.store === "godown" ? "Godown" : "Dukani"} stock.` }; return rerender(); }
    wanted[stockItem.id] = (wanted[stockItem.id] || 0) + Number(r.qty);
    const available = qtyOf(stockItem.id);
    if (wanted[stockItem.id] > available) { UI.saleMsg = { ok: false, text: `Only ${available} of "${r.itemName}" in stock.` }; return rerender(); }
  }

  const newIds = [];
  validRows.forEach((r) => {
    const stockItem = saleStockItem(f, r.itemName);
    const qty = Number(r.qty);
    const price = Number(r.price);
    const buyPrice = buyPriceOf(stockItem);
    const movementId = uid(), saleId = uid(); newIds.push(saleId);
    // nakala ya mauzo ndani ya rekodi ya stock — mauzo yakipotea, yanarudishwa kamili (mteja, bei)
    STATE.stockMovements.push({ id: movementId, itemId: stockItem.id, type: "out", qty, destination: "Sale", date: f.date, saleId, customer: f.customer.trim(), price, buyPrice, createdAt: Date.now() });
    STATE.sales.push({
      id: saleId, itemId: stockItem.id, itemName: canonName(stockItem.name), sellPrice: price, qty,
      total: price * qty, buyPrice, date: f.date || todayStr(), movementId, store: f.store, customer: f.customer.trim(), createdAt: Date.now(),
    });
  });
  saveAtomic(["stockMovements", "sales"]);   // stock na mauzo pamoja — vyote vifike cloud au hakuna

  UI.saleForm = null;
  UI.saleMsg = { ok: true, text: `✅ Mauzo ${validRows.length} yamefika cloud — yamehifadhiwa.`, ids: newIds, wait: `⏳ Mauzo ${validRows.length} yanatumwa cloud… usifunge mfumo mpaka ionekane ✅.` };
  rerender();
}
/* =====================================================================
   ♻️ MAUZO YALIYOPOTEA — stock ilipungua (rekodi ya "Sale") lakini rekodi ya mauzo haipo.
   Mauzo yaliyofutwa makusudi HAYAHUSIKI (rekodi zao za stock zimefichwa). Kila moja unaweza:
   ♻️ kuyarudisha kwenye Mauzo (mteja/bei kutoka nakala ya rekodi ya stock, au bei ya Products), au
   ↩️ kurudisha stock kama mauzo hayo hayakufanyika kweli.
   ===================================================================== */
/* Muda halisi wa rekodi: uid() inaishia na Date.now() (herufi 8 za base36) → tunajua saa ya mauzo hata bila createdAt. */
function tsOfId(id) {
  const t = parseInt(String(id || "").slice(-8), 36);
  return t > 1.6e12 && t < 2.2e12 ? t : 0;
}
/* Mteja wa mauzo yaliyopotea: mauzo ya fomu moja yalihifadhiwa sekunde chache pamoja. Kama mstari mwingine
   wa oda hiyo ulifika salama, tunachukua mteja wake (mstari wa karibu zaidi kwa muda, siku na stoo ile ile). */
function guessLostCustomer(m, it) {
  if (m.customer) return { customer: m.customer, sure: true };
  const t = m.createdAt || tsOfId(m.id);
  if (!t) return null;
  const store = it && it.store === "godown" ? "godown" : "dukani";
  let best = null, gap = 8000;
  (STATE.sales || []).forEach((s) => {
    if (s.restored || s.date !== m.date || (s.store || "dukani") !== store) return;
    const st = tsOfId(s.movementId) || s.createdAt || 0;
    const g = Math.abs(st - t);
    if (st && g <= gap) { gap = g; best = s; }
  });
  return best ? { customer: best.customer || "Walk-in Customer", sure: false } : null;
}
function lostSaleRecord(x, fallbackCust) {
  const price = lostSalePrice(x), qty = Number(x.m.qty) || 0;
  const g = guessLostCustomer(x.m, x.it);
  const t = x.m.createdAt || tsOfId(x.m.id) || Date.now();
  return { id: x.m.saleId || "rs_" + x.m.id, itemId: x.m.itemId, itemName: x.it ? x.it.name : "(bidhaa imefutwa)", sellPrice: price, qty, total: price * qty,
    buyPrice: x.m.buyPrice != null ? x.m.buyPrice : (x.it ? buyPriceOf(x.it) : null), date: x.m.date || todayStr(), movementId: x.m.id,
    store: x.it && x.it.store === "godown" ? "godown" : "dukani", customer: (g && g.customer) || fallbackCust || "Mauzo yaliyorudishwa",
    custGuess: !!(g && !g.sure), soldAt: t, createdAt: t, restored: true, restoredAt: Date.now(), priceGuess: !(x.m.price != null && x.m.price !== "") };
}
function isSalePending(id) { const p = MERGE_PENDING.sales; return !!(p && p.ups && p.ups[id]); }
function pendingSalesNote() {
  const n = Object.keys((MERGE_PENDING.sales || {}).ups || {}).length;
  return n ? `<div class="no-print" style="margin-top:10px;font-size:12.5px;font-weight:700;background:#fef3c7;border:1px solid #f59e0b;color:#92400e;border-radius:8px;padding:8px 10px">⏳ Mauzo ${n} yako kwenye kifaa hiki tu, bado hayajafika cloud. Usifunge mfumo wala kuzima kifaa.</div>` : "";
}
function lostSales() {
  const have = new Set((STATE.sales || []).map((x) => x.movementId).filter(Boolean));
  const haveIds = new Set((STATE.sales || []).map((x) => x.id));
  const from = (() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10); })();   // siku 30 zilizopita tu (za zamani zilifutwa kwa njia ya zamani)
  return STATE.stockMovements.filter((m) => m.type === "out" && m.destination === "Sale" && !m.hidden && String(m.date || "") >= from && !have.has(m.id) && !(m.saleId && haveIds.has(m.saleId)))
    .map((m) => ({ m, it: itemById(m.itemId) }))
    .sort((a, b) => (a.m.date < b.m.date ? 1 : a.m.date > b.m.date ? -1 : 0));
}
function lostSalePrice(x) {
  if (x.m.price != null && x.m.price !== "") return Number(x.m.price);
  const pr = x.it ? productByName(x.it.name) : null;
  return pr && Number(pr.price) > 0 ? Number(pr.price) : 0;
}
function fmtTime(t) { const d = new Date(t); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
function restoredSalesList() { return (STATE.sales || []).filter((s) => s.restored && (s.store || "dukani") === (UI.salesStore || "dukani")).sort((a, b) => (b.soldAt || b.createdAt || 0) - (a.soldAt || a.createdAt || 0)); }
function restoredSalesPanel() {
  const R = restoredSalesList();
  if (!R.length) return `<div class="no-print" style="margin-top:10px;font-size:12px;background:#ecfdf5;border:1px solid #10b981;color:#065f46;border-radius:8px;padding:6px 10px">♻️ Ukaguzi wa mauzo (${APP_VERSION}): <b>hakuna mauzo yaliyopotea</b> ${UI.salesStore === "godown" ? "Godown" : "Dukani"} kwa siku 30 zilizopita — kila stock iliyopungua kwa mauzo ina rekodi yake. Yakipatikana, yatarudishwa yenyewe na kuonekana hapa.</div>`;
  const open = UI.restOpen, tot = R.reduce((a, s) => a + (Number(s.total) || 0), 0);
  return `<div class="panel" style="margin-top:12px;border:2px solid #6366f1">
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">
      <h3 style="margin:0">♻️ Mauzo yaliyorudishwa (${R.length}) · ${fmt(tot)}</h3>
      <div style="display:flex;gap:6px"><button class="btn btn-sm" onclick="UI.restOpen=!UI.restOpen;rerender();">${open ? "Funga" : "👀 Angalia"}</button><button class="btn btn-sm btn-primary" onclick="printRestoredSales()">🖨️ Print</button></div>
    </div>
    <p style="font-size:12px;color:#6b7280;margin:6px 0 0">Yalipotea mtandao ulipokatika; mfumo umeyarudisha kwenye Sales na Ripoti. Yenye <b>*</b> = mteja amekisiwa kutoka oda ile ile · <b>†</b> = bei kutoka Products. Rekebisha kwa ✏️ ikihitajika.</p>
    ${open ? `<table class="recent-table" style="margin-top:8px"><thead><tr><th>Tarehe</th><th>Saa</th><th>Mteja</th><th>Bidhaa</th><th style="text-align:right">Idadi</th><th style="text-align:right">Bei</th><th style="text-align:right">Jumla</th></tr></thead><tbody>
      ${R.map((s) => `<tr><td>${esc(s.date)}</td><td>${s.soldAt ? fmtTime(s.soldAt) : "—"}</td><td>${esc(s.customer || "")}${s.custGuess ? " *" : ""}</td><td>${esc(s.itemName)}</td><td style="text-align:right">${s.qty}</td><td style="text-align:right">${fmt(s.sellPrice)}${s.priceGuess ? " †" : ""}</td><td style="text-align:right">${fmt(s.total)}</td></tr>`).join("")}
    </tbody></table>` : ""}
  </div>`;
}
function printRestoredSales() {
  const R = restoredSalesList(); if (!R.length) return;
  const tot = R.reduce((a, s) => a + (Number(s.total) || 0), 0);
  const rows = R.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.date)}</td><td>${s.soldAt ? fmtTime(s.soldAt) : "—"}</td><td>${esc(s.customer || "")}${s.custGuess ? " *" : ""}</td><td>${esc(s.itemName)}</td><td class="r">${s.qty}</td><td class="r">${fmt(s.sellPrice)}${s.priceGuess ? " †" : ""}</td><td class="r">${fmt(s.total)}</td></tr>`).join("");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Mauzo yaliyorudishwa</title><style>body{font:13px system-ui,sans-serif;margin:24px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:5px 7px;text-align:left}th{background:#eee}.r{text-align:right}h2{margin:0 0 4px}p{margin:2px 0 12px;color:#444}</style></head><body>
    <h2>♻️ Mauzo yaliyorudishwa — ${UI.salesStore === "godown" ? "Godown" : "Dukani"}</h2><p>Yamechapishwa ${todayStr()} ${fmtTime(Date.now())} · * mteja amekisiwa · † bei kutoka Products</p>
    <table><thead><tr><th>#</th><th>Tarehe</th><th>Saa</th><th>Mteja</th><th>Bidhaa</th><th class="r">Idadi</th><th class="r">Bei</th><th class="r">Jumla</th></tr></thead><tbody>${rows}
    <tr><th colspan="7" class="r">JUMLA</th><th class="r">${fmt(tot)}</th></tr></tbody></table></body></html>`;
  const w = window.open("", "_blank");
  if (!w) { alert("Ruhusu popups ili kuprint."); return; }
  w.document.write(html); w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}
function lostSalesPanel() {
  const L = lostSales();
  if (!L.length) return "";
  const open = UI.lostOpen;
  const tot = L.reduce((a, x) => a + lostSalePrice(x) * (Number(x.m.qty) || 0), 0);
  return `<div class="panel" style="margin-top:12px;border:2px solid #dc2626">
    <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center">
      <h3 style="margin:0">⚠️ Mauzo ${L.length} yamepotea — stock ilipungua lakini rekodi ya mauzo haipo</h3>
      <button class="btn btn-sm" onclick="UI.lostOpen=!UI.lostOpen;rerender();">${open ? "Funga" : "👀 Yaangalie"}</button>
    </div>
    <p style="font-size:12px;color:#6b7280;margin:6px 0 0">Thamani (kwa bei ya kuuza): <b>${fmt(tot)}</b>. Hii hutokea mtandao ukikatika wakati wa kuhifadhi. ♻️ = rudisha kwenye Mauzo · ↩️ = mauzo hayakufanyika, rudisha stock.</p>
    ${open ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:10px 0">
        <input id="lost-cust" class="field field-sm" style="max-width:240px" placeholder="Jina la mteja (kama unamjua)" value="${esc(UI.lostCust || "")}" oninput="UI.lostCust=this.value">
        <button class="btn btn-sm btn-primary" onclick="restoreLostSales('all')">♻️ Rudisha YOTE kwenye Mauzo</button>
      </div>
      <table class="recent-table"><thead><tr><th>Tarehe</th><th>Bidhaa</th><th>Stoo</th><th style="text-align:right">Idadi</th><th style="text-align:right">Bei</th><th>Mteja</th><th></th></tr></thead><tbody>
      ${L.map((x) => `<tr><td>${esc(x.m.date || "")}</td><td>${esc(x.it ? x.it.name : "(bidhaa imefutwa)")}</td><td>${x.it && x.it.store === "godown" ? "Godown" : "Dukani"}</td><td style="text-align:right">${x.m.qty}</td><td style="text-align:right">${lostSalePrice(x) ? fmt(lostSalePrice(x)) : "—"}</td><td>${esc(x.m.customer || "—")}</td>
        <td style="white-space:nowrap"><button class="icon-btn" title="Rudisha kwenye Mauzo" onclick="restoreLostSales('${x.m.id}')">♻️</button><button class="icon-btn" title="Mauzo hayakufanyika — rudisha stock" onclick="returnLostStock('${x.m.id}')">↩️</button></td></tr>`).join("")}
      </tbody></table>` : ""}
  </div>`;
}
function restoreLostSales(which) {
  const L = lostSales().filter((x) => which === "all" || x.m.id === which);
  if (!L.length || !L[0]) return;
  const cust = (UI.lostCust || "").trim();
  if (!confirm(`Rudisha mauzo ${L.length} kwenye Mauzo?${cust ? "\nMteja (kwa yasiyo na jina): " + cust : ""}\n\nBei isiyojulikana inachukuliwa kutoka Products — unaweza kuirekebisha kwa ✏️ baadaye. Stock haibadiliki.`)) return;
  L.forEach((x) => STATE.sales.push(lostSaleRecord(x, cust)));
  saveSales();
  UI.saleMsg = { ok: true, text: `♻️ Mauzo ${L.length} yamerudishwa. Angalia bei na mteja, rekebisha kwa ✏️ ikihitajika.` };
  rerender();
}
/* ♻️ KUJIREKEBISHA MWENYEWE: kila data mpya zikifika kutoka cloud, mauzo yaliyopotea yanarudishwa
   yenyewe (bila kubonyeza kitu). id ni "rs_<rekodi ya stock>" → vifaa viwili vikifanya kwa pamoja, hakuna nakala mbili. */
function autoRestoreLostSales() {
  if (autoRestoreLostSales.busy || !STATE_LOADED) return;
  if (mergeHasPending("sales") || mergeHasPending("stockMovements")) return;   // kifaa hiki bado kinatuma — subiri
  const fresh = Date.now() - 3 * 60000;
  const L = lostSales().filter((x) => !(x.m.createdAt > fresh));
  // yaliyorudishwa na v78 bila mteja/saa: yaboreshe sasa
  let fixed = 0;
  STATE.sales = STATE.sales.map((s) => {
    if (!s.restored || s.soldAt || !s.movementId) return s;
    const m = STATE.stockMovements.find((y) => y.id === s.movementId); if (!m) return s;
    const g = s.customer === "Mauzo yaliyorudishwa" ? guessLostCustomer(m, itemById(m.itemId)) : null;
    fixed++;
    const t = m.createdAt || tsOfId(m.id) || s.createdAt;
    return { ...s, soldAt: t, createdAt: t, restoredAt: s.restoredAt || Date.now(), customer: g ? g.customer : s.customer, custGuess: !!g || s.custGuess, priceGuess: s.priceGuess != null ? s.priceGuess : !(m.price != null && m.price !== "") };
  });
  if (!L.length) { if (fixed) saveSales(); return; }
  autoRestoreLostSales.busy = true;
  L.forEach((x) => STATE.sales.push(lostSaleRecord(x)));
  Promise.resolve(saveSales()).finally(() => { autoRestoreLostSales.busy = false; });
  try { eeToast(`♻️ Mauzo ${L.length} yaliyopotea yamerudishwa yenyewe kwenye Sales.`); } catch (e) {}
  rerender();
}
function returnLostStock(id) {
  const x = lostSales().find((y) => y.m.id === id); if (!x) return;
  if (!confirm(`Mauzo haya HAYAKUFANYIKA?\n${x.it ? x.it.name : ""} × ${x.m.qty} (${x.m.date})\n\nStock itarudishwa (+${x.m.qty}).`)) return;
  STATE.stockMovements = STATE.stockMovements.filter((m) => m.id !== id);
  saveStockMovements(); rerender();
}
function deleteSale(id) {
  if (!confirm("Delete this sale record?\n\nStock will NOT come back — the items stay sold/out of stock.")) return;
  const sale = STATE.sales.find((s) => s.id === id);
  if (sale && sale.movementId) {
    // keep the stock movement (so stock stays reduced) but hide it from the lists
    STATE.stockMovements = STATE.stockMovements.map((m) => (m.id === sale.movementId ? { ...m, hidden: true } : m));
    saveStockMovements();
  }
  STATE.sales = STATE.sales.filter((s) => s.id !== id);
  saveSales();
  rerender();
}

/* ---------- FAILI ZA MAUZO (owner's request, 2026-11-03) ----------
   Kwenye "By Customer", mauzo ya mteja yanakaa kwenye faili moja kwa kila siku (tarehe ya mauzo).
   Kila faili lina Print, PDF na "Futa faili". Kufuta faili kunaliondoa kwenye orodha ya Sales tu:
   rekodi zinabaki (ripoti na faida haziharibiki) na stock haiguswi; linaweza kurudishwa. */
const fileCust = (s) => (s.customer && s.customer.trim() ? s.customer.trim() : "");
function saleFileList(f, deleted) {
  const target = f.cust === "Walk-in Customer" ? "" : f.cust;
  return STATE.sales.filter((s) => (s.store || "dukani") === f.store && (s.date || "") === f.date && (f.cust == null || fileCust(s) === target) && (deleted ? s.archived && s.fileDeleted : !s.archived));
}
function toggleSaleFile(i, kind) {
  const f = (window.__files || [])[i]; if (!f) return;
  const key = kind === "D" ? "D|" + f.date : f.cust + "|" + f.date; UI.fileOpen = UI.fileOpen || {};
  UI.fileOpen[key] = !(key in UI.fileOpen ? UI.fileOpen[key] : f.first); rerender();
}
function printSaleFile(i) {
  const f = (window.__files || [])[i]; if (!f) return;
  const items = saleFileList(f, f.deleted); if (!items.length) return;
  UI.customerReceipt = { customer: f.cust, store: f.store, items }; rerender();
}
async function pdfSaleFile(i) {
  const f = (window.__files || [])[i]; if (!f) return;
  const items = saleFileList(f, f.deleted); if (!items.length) return;
  try {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
  } catch (e) { alert("Imeshindikana kupakua PDF — angalia internet kisha jaribu tena."); return; }
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const sh = rcShop(), tz = (n) => Math.round(n).toLocaleString("en-US");
  const whole = f.cust == null, total = items.reduce((a, x) => a + x.total, 0);
  doc.setFontSize(16); doc.setFont(undefined, "bold"); doc.text(sh.name || "", 105, 18, { align: "center" }); doc.setFont(undefined, "normal");
  doc.setFontSize(9.5); let y = 24;
  [sh.line, sh.phone ? "Simu: " + sh.phone : "", sh.address].filter(Boolean).forEach((t) => { doc.text(t, 105, y, { align: "center" }); y += 5; });
  doc.setDrawColor(200); doc.line(14, y, 196, y); y += 8;
  doc.setFontSize(12); doc.setFont(undefined, "bold"); doc.text(whole ? "MAUZO YA SIKU" : "ANKARA YA MAUZO", 14, y); doc.setFont(undefined, "normal");
  doc.setFontSize(10);
  doc.text(whole ? "Wateja: " + new Set(items.map((x) => fileCust(x) || "Walk-in Customer")).size + "   |   Jumla: TSh " + tz(total) : "Mteja: " + f.cust, 14, y + 7);
  doc.text("Tarehe: " + rcDate(f.date), 196, y + 7, { align: "right" });
  doc.text((f.store === "godown" ? "Godown" : "Dukani"), 196, y + 13, { align: "right" });
  const head = { fillColor: [15, 31, 61], textColor: 255, fontStyle: "bold" }, foot = { fillColor: [235, 239, 245], textColor: 20, fontStyle: "bold" };
  const table = (startY, list, label) => doc.autoTable({ startY, theme: "grid", headStyles: head, footStyles: foot,
    columnStyles: { 0: { cellWidth: 10 }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" } },
    didParseCell: (d) => { if ((d.section === "head" || d.section === "foot") && d.column.index >= 2) d.cell.styles.halign = "right"; },
    head: [["#", "Bidhaa", "Idadi", "Bei (TSh)", "Jumla (TSh)"]],
    body: list.map((x, n) => [n + 1, x.itemName, x.qty, tz(x.sellPrice), tz(x.total)]),
    foot: [["", label, list.reduce((a, x) => a + x.qty, 0), "", "TSh " + tz(list.reduce((a, x) => a + x.total, 0))]] });
  const below = (g) => (doc.lastAutoTable ? doc.lastAutoTable.finalY : 60) + g;
  if (!whole) table(y + 18, items, "JUMLA");
  else {
    const byC = {}; items.forEach((x) => { const c = fileCust(x) || "Walk-in Customer"; (byC[c] = byC[c] || []).push(x); });
    let cy = y + 20;
    Object.keys(byC).sort((p, q) => p.localeCompare(q)).forEach((c) => {
      if (cy > 265) { doc.addPage(); cy = 18; }
      doc.setFontSize(11); doc.setFont(undefined, "bold"); doc.text("Mteja: " + c, 14, cy); doc.setFont(undefined, "normal");
      table(cy + 2, byC[c], "Jumla ya " + c); cy = below(10);
    });
    if (cy > 275) { doc.addPage(); cy = 18; }
    doc.setFontSize(12); doc.setFont(undefined, "bold"); doc.text("JUMLA YA SIKU: TSh " + tz(total), 196, cy, { align: "right" }); doc.setFont(undefined, "normal");
  }
  let fy = below(whole ? 18 : 10); if (fy > 285) { doc.addPage(); fy = 18; }
  doc.setFontSize(9); doc.setTextColor(110); doc.text("Imetolewa: " + new Date().toLocaleString("en-GB"), 14, fy); doc.setTextColor(0);
  const n = doc.getNumberOfPages(); for (let k = 1; k <= n; k++) { doc.setPage(k); doc.setFontSize(8); doc.setTextColor(150); doc.text("Ukurasa " + k + " / " + n, 196, 290, { align: "right" }); doc.setTextColor(0); }
  const safe = whole ? "Siku" : (f.cust.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Mteja");
  doc.save("Mauzo-" + safe + "-" + f.date + ".pdf");
}
/* ---------- KUFUTA KABISA (owner's request, 2026-11-05) ----------
   Mauzo ya wateja yakifutwa kwenye Sales au Reports yanaondoka KABISA: hakuna "Rudisha", hakuna History,
   hayaonekani kwenye ripoti, PDF wala dashboard. Stock HAIRUDI (bidhaa zilishauzwa) — kwa hiyo harakati
   ya stock inabaki ikiwa imefichwa, na kwa mauzo ya POS inabaki itemId/qty tu (bila mteja, bei wala jina). */
function confirmPermanent(what) {
  const v = prompt(`FUTA KABISA ${what}?\n\nHayatarudi tena na hayataonekana popote (Sales, Reports, History, PDF).\nStock haitarudi.\n\nAndika FUTA kuthibitisha:`);
  return v != null && v.trim().toUpperCase() === "FUTA";
}
function purgeSalesForever(lines) {
  const ids = new Set(), posIds = new Set();
  lines.forEach((x) => { if (x.pos) posIds.add(String(x.id).split("#")[0]); else ids.add(x.id); });
  if (ids.size) {
    const mv = new Set(STATE.sales.filter((x) => ids.has(x.id) && x.movementId).map((x) => x.movementId));
    if (mv.size) { STATE.stockMovements = STATE.stockMovements.map((m) => (mv.has(m.id) ? { ...m, hidden: true } : m)); saveStockMovements(); }
    STATE.sales = STATE.sales.filter((x) => !ids.has(x.id));
    saveSales();
  }
  posIds.forEach((id) => {
    const ps = (STATE.posSales || []).find((x) => x.id === id); if (!ps || !colRef) return;
    // inabaki itemId + qty tu ili stock isirudi; taarifa zote za mteja na mauzo zinaondoka
    colRef.doc("possale_" + id).set({ id, store: ps.store || "dukani", date: ps.date || "", createdAt: ps.createdAt || 0, deleted: true, purged: true,
      items: (ps.items || []).map((i) => ({ itemId: i.itemId, qty: Number(i.qty) || 0 })) }).catch(onSaveError);
  });
}
function deleteSaleFile(i) {
  const f = (window.__files || [])[i]; if (!f) return;
  const list = saleFileList(f); if (!list.length) return;
  const what = f.cust == null ? `mauzo YOTE ya siku ${rcDate(f.date)} (wateja ${new Set(list.map((x) => fileCust(x))).size}, bidhaa ${list.length})` : `faili la ${f.cust} la ${rcDate(f.date)} (bidhaa ${list.length})`;
  if (!confirmPermanent(what)) return;
  purgeSalesForever(list); rerender();
}
function restoreSaleFile(i) {
  const f = (window.__dfiles || [])[i]; if (!f) return;
  const ids = new Set(saleFileList(f, true).map((x) => x.id));
  STATE.sales = STATE.sales.map((s) => { if (!ids.has(s.id)) return s; const c = { ...s }; delete c.archived; delete c.archivedDate; delete c.fileDeleted; delete c.fileDeletedAt; return c; });
  saveSales(); rerender();
}
// faili zilizofutwa zamani (kabla ya kufuta-kabisa) — kitufe kimoja cha kuzifuta kabisa, hakuna kurudisha
function oldDeletedNote() {
  const del = STATE.sales.filter((s) => s.archived && s.fileDeleted);
  if (!del.length) return "";
  return `<div style="margin-top:12px;font-size:12.5px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span style="color:#8290a4">Kuna faili ${new Set(del.map((s) => (s.date || "") + "|" + fileCust(s))).size} zilizofutwa zamani bado zimehifadhiwa.</span>
    <button class="btn btn-sm btn-ghost" style="color:#b91c1c" onclick="purgeOldDeleted()">🗑️ Zifute kabisa</button></div>`;
}
function purgeOldDeleted() {
  const del = STATE.sales.filter((s) => s.archived && s.fileDeleted);
  if (!del.length || !confirmPermanent(`faili zote ${del.length} zilizofutwa zamani`)) return;
  purgeSalesForever(del); rerender();
}
function deletedFilesBlock() {
  const del = STATE.sales.filter((s) => (s.store || "dukani") === UI.salesStore && s.archived && s.fileDeleted);
  if (!del.length) return "";
  const g = {}; del.forEach((s) => { const d = s.date || ""; const c = fileCust(s) || "Walk-in Customer"; ((g[d] = g[d] || {})[c] = g[d][c] || []).push(s); });
  const days = Object.keys(g).sort((a, b) => (a < b ? 1 : -1));
  window.__dfiles = [];
  const nFiles = days.reduce((a, d) => a + Object.keys(g[d]).length, 0);
  return `<div style="margin-top:12px"><button class="btn btn-sm btn-ghost" onclick="UI.showDelFiles=!UI.showDelFiles;rerender();">🗑️ Faili zilizofutwa (${nFiles}) ${UI.showDelFiles ? "▾" : "▸"}</button>
    ${UI.showDelFiles ? days.slice(0, 30).map((d) => { const di = window.__dfiles.push({ date: d, store: UI.salesStore, deleted: true }) - 1;
      return `<div style="border:1px solid var(--line);border-radius:8px;margin-top:8px;overflow:hidden">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;background:var(--paper-alt);font-size:13px"><b>🗂️ ${esc(rcDate(d))}</b>
          <button class="btn btn-sm btn-primary" onclick="restoreSaleFile(${di})">↩️ Rudisha siku nzima</button></div>
        ${Object.keys(g[d]).map((c) => { const i = window.__dfiles.push({ cust: c, date: d, store: UI.salesStore, deleted: true }) - 1; const t = g[d][c].reduce((a, x) => a + x.total, 0);
          return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 10px 7px 22px;border-top:1px solid var(--line);font-size:13px">
          <span>📁 ${esc(c)} <span style="color:#8290a4">· bidhaa ${g[d][c].length} · ${fmt(t)}</span></span>
          <button class="btn btn-sm btn-ghost" onclick="restoreSaleFile(${i})">↩️ Rudisha</button></div>`; }).join("")}</div>`; }).join("") : ""}</div>`;
}
function archiveCustomerSales(customer, store) {
  if (!confirm(`Move all of ${customer}'s sales to history? This will NOT affect stock — the sale already happened.`)) return;
  const target = customer === "Walk-in Customer" ? "" : customer;
  STATE.sales = STATE.sales.map((s) => {
    const c = s.customer && s.customer.trim() ? s.customer.trim() : "";
    if ((s.store || "dukani") === store && c === target && !s.archived) {
      return { ...s, archived: true, archivedDate: todayStr() };
    }
    return s;
  });
  saveSales();
  rerender();
}

function printCustomerReceipt(customer, store) {
  const target = customer === "Walk-in Customer" ? "" : customer;
  const list = STATE.sales.filter((s) => (s.store || "dukani") === store && !s.archived && (s.customer && s.customer.trim() ? s.customer.trim() : "") === target);
  if (list.length === 0) return;
  UI.customerReceipt = { customer, store, items: list };
  rerender();
}

function renderCustomerReceiptModal() {
  const r = UI.customerReceipt;
  if (!r) return "";
  const total = r.items.reduce((s, x) => s + x.total, 0);
  return `
  <div class="modal-overlay">
    <div class="modal-stack">
      ${(() => {
        const dates = [...new Set(r.items.map((x) => x.date).filter(Boolean))].sort();
        const one = dates.length <= 1;
        return posStyleReceipt({
          dateLine: (one ? "Tarehe: " + rcDate(dates[0] || "") : "Tarehe: " + rcDate(dates[0]) + " – " + rcDate(dates[dates.length - 1])) + " · " + (r.store === "godown" ? "Godown" : "Dukani"),
          customer: r.customer,
          items: r.items.map((x) => ({ name: x.itemName, qty: x.qty, price: x.sellPrice, total: x.total, sub: one ? "" : rcDate(x.date) })),
          total,
        });
      })()}
      <div class="modal-actions no-print">
        <button class="btn btn-ghost" onclick="UI.customerReceipt=null;rerender();">Close</button>
        <button class="btn btn-primary" onclick="window.print()">🖨️ Print</button>
      </div>
    </div>
  </div>`;
}


/* ---------- REPORTS ---------- */
function renderReports() {
  const all = STATE.entries;
  const active = all.filter((e) => !e.archived);
  const owed = active.filter((e) => e.kind === "owed_to_me");
  const owe = active.filter((e) => e.kind === "i_owe");

  const topOwed = [...owed].sort((a, b) => balanceOf(b) - balanceOf(a)).filter((e) => balanceOf(e) > 0).slice(0, 5);
  const topOwe = [...owe].sort((a, b) => balanceOf(b) - balanceOf(a)).filter((e) => balanceOf(e) > 0).slice(0, 5);

  const totalIssuedOwed = owed.reduce((s, e) => s + totalAmount(e), 0);
  const totalIssuedOwe = owe.reduce((s, e) => s + totalAmount(e), 0);
  const totalCollected = owed.reduce((s, e) => s + e.payments.reduce((x, p) => x + p.amount, 0), 0);
  const totalPaidOut = owe.reduce((s, e) => s + e.payments.reduce((x, p) => x + p.amount, 0), 0);

  const from = UI.plFrom || "0000-01-01";
  const to = UI.plTo || "9999-12-31";
  const cutAt = Number(STATE.settings.reportClearedAt) || 0;      // old "Futa zote" (before 2026-10-19 14:00); kept so nothing jumps back
  const showHist = !!UI.plHistory;
  const inView = (ts) => (showHist ? ts <= cutAt : ts > cutAt);
  const salesInRange = reportLines().filter((s) => s.date >= from && s.date <= to && repArchived(s) === showHist).sort((a, b) => (a.date < b.date ? 1 : -1));
  const revenue = salesInRange.reduce((s, x) => s + x.total, 0);
  const effBuy = (x) => (x.buyPrice != null ? x.buyPrice : buyPriceOf(itemById(x.itemId)));
  const cost = salesInRange.reduce((s, x) => { const b = effBuy(x); return s + (b != null ? b * x.qty : 0); }, 0);
  const unknownCostCount = salesInRange.filter((x) => effBuy(x) == null).length;
  const profit = revenue - cost;
  const expTotal = expensesIn(from, to).filter((x) => inView(x.createdAt || Date.parse((x.date || "1970-01-01") + "T00:00:00"))).reduce((s, x) => s + x.amount, 0);
  const posRevenue = 0;   // POS sales are now included in the report itself (reportLines)
  const netProfit = profit - expTotal;

  const totalCapital = STATE.stockItems.reduce((s, it) => {
    const qty = qtyOf(it.id);
    const avg = buyPriceOf(it);
    return s + (qty > 0 && avg != null ? qty * avg : 0);
  }, 0);
  const capitalDukani = storeItems("dukani").reduce((s, it) => { const q = qtyOf(it.id); const a = buyPriceOf(it); return s + (q > 0 && a != null ? q * a : 0); }, 0);
  const capitalGodown = storeItems("godown").reduce((s, it) => { const q = qtyOf(it.id); const a = buyPriceOf(it); return s + (q > 0 && a != null ? q * a : 0); }, 0);

  function setPreset(days) {
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - (days - 1));
    UI.plFrom = from.toISOString().slice(0, 10);
    UI.plTo = to.toISOString().slice(0, 10);
    rerender();
  }
  window.setPLPreset = setPreset;

  return `
  <div class="cards" style="grid-template-columns:repeat(4,1fr)">
    ${statCard("Issued to Debtors", fmt(totalIssuedOwed), "total credit given", "blue")}
    ${statCard("Collected So Far", fmt(totalCollected), "received from debtors", "green")}
    ${statCard("Owed to Creditors", fmt(totalIssuedOwe), "total credit received", "purple")}
    ${statCard("Paid So Far", fmt(totalPaidOut), "paid to creditors", "orange")}
  </div>

  <div class="panel" style="margin-top:16px">
    <h3>💰 Total Capital (Inventory Value)</h3>
    <p style="font-size:11.5px;color:#6b7280;margin-bottom:10px">Based on buying price × quantity currently in stock.</p>
    <div class="cards" style="grid-template-columns:repeat(3,1fr)">
      ${statCard("Dukani", fmt(capitalDukani), "stock value at shop", "blue")}
      ${statCard("Godown", fmt(capitalGodown), "stock value at warehouse", "purple")}
      ${statCard("Total Capital", fmt(totalCapital), "combined inventory value", "green")}
    </div>
  </div>

  <div class="panel" style="margin-top:16px">
    <h3>Monthly Volume</h3>
    <div class="chart-container"><canvas id="chart-monthly"></canvas></div>
  </div>
  <div class="lower">
    <div class="panel">
      <h3>Top Outstanding Debtors</h3>
      ${topOwed.length === 0 ? `<p class="empty-note">Nothing outstanding.</p>` : topOwed.map((e) => `
        <div class="rank-row"><span>${esc(e.name)}</span><span class="rank-amt green">${fmt(balanceOf(e))}</span></div>`).join("")}
    </div>
    <div class="panel">
      <h3>Top Outstanding Creditors</h3>
      ${topOwe.length === 0 ? `<p class="empty-note">Nothing outstanding.</p>` : topOwe.map((e) => `
        <div class="rank-row"><span>${esc(e.name)}</span><span class="rank-amt rust">${fmt(balanceOf(e))}</span></div>`).join("")}
    </div>
  </div>

  <div class="panel" id="sales-report-print" style="margin-top:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
      <h3 style="margin:0">💰 Sales Report &amp; Profit / Loss</h3>
      <span class="no-print" style="display:flex;gap:6px"><button class="btn btn-sm btn-ghost" onclick="printReport()">🖨️ Print</button></span>
    </div>
    <div class="discount-mode-toggle no-print" style="margin:10px 0">
      <button class="chip-btn" onclick="setPLPreset(1)">Today</button>
      <button class="chip-btn" onclick="setPLPreset(3)">Last 3 days</button>
      <button class="chip-btn" onclick="setPLPreset(7)">Last 7 days</button>
      <button class="chip-btn" onclick="setPLPreset(30)">Last 30 days</button>
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px" class="no-print">
      <input class="field field-sm" style="width:auto" type="date" value="${esc(UI.plFrom)}" onchange="UI.plFrom=this.value;rerender();">
      <span style="align-self:center;color:#8290a4">to</span>
      <input class="field field-sm" style="width:auto" type="date" value="${esc(UI.plTo)}" onchange="UI.plTo=this.value;rerender();">
    </div>
    <div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-bottom:16px">
      ${statCard("Revenue", fmt(revenue), "total sales in range", "blue")}
      ${statCard("Cost of Goods", fmt(cost), "based on buying price", "orange")}
      ${statCard(profit >= 0 ? "Gross Profit" : "Gross Loss", fmt(Math.abs(profit)), "revenue minus cost", profit >= 0 ? "green" : "red")}
      ${statCard("Matumizi", fmt(expTotal), "expenses in range", "red")}
      ${statCard(netProfit >= 0 ? "Faida Halisi" : "Hasara Halisi", fmt(Math.abs(netProfit)), "profit minus expenses", netProfit >= 0 ? "green" : "red")}
    </div>
    ${posRevenue > 0 ? `<p style="font-size:11.5px;color:#6b7280;margin:-6px 0 10px">POS sales in this range: <b>${fmt(posRevenue)}</b> (shown in the POS reports).</p>` : ""}
    ${unknownCostCount > 0 ? `<p style="font-size:11.5px;color:#b8862f;margin-bottom:10px">⚠️ ${unknownCostCount} sale(s) in this range have no known buying price (item was never received with a price in Main Store), so cost/profit may be understated.</p>` : ""}
    ${plViewTabs()}${plHistoryBar(showHist)}
    ${(UI.plView || "day") === "day" ? plDayFolders(salesInRange, effBuy, showHist)
      : UI.plView === "customer" ? plCustView(salesInRange, effBuy, showHist)
      : plItemView(salesInRange, effBuy, showHist)}
  </div>`;
}

/* ---------- Reports (owner's requests, 2026-10-19) ----------
   - Sales from this system + the POS in one list (reportLines)
   - "Hamishia History" per customer or per day: settings.repArch["c:<name>"] / ["d:<date>"] = time it was done.
     Sales made after that time show again; nothing is deleted and stock is never touched.
   - PDF with dates the owner picks (and one customer if wanted), each customer with his own items. */
function repShopName() { return "E.E.MSANGO COMPANY LIMITED"; }
function repCust(x) { return (x.customer && String(x.customer).trim()) || "Mteja wa kawaida"; }
function repEffBuy(x) { return x.buyPrice != null ? x.buyPrice : buyPriceOf(itemById(x.itemId)); }
function repProfit(x) { const b = repEffBuy(x); return b != null ? (x.sellPrice - b) * x.qty : x.total; }   // same rule as the Gross Profit card
function repArchived(x) {
  const A = STATE.settings.repArch || {};
  const cut = Number(STATE.settings.reportClearedAt) || 0;
  return x.ts <= cut || x.ts <= (A["c:" + repCust(x)] || 0) || x.ts <= (A["d:" + x.date] || 0) || x.ts <= (A["cd:" + repCust(x) + "|" + x.date] || 0);
}
/* Mauzo yaliyoondolewa kwenye ripoti baada ya kuchukua PDF (settings.repPurge). Hayafutwi kwenye database
   wala stock haiguswi — yanafichwa tu kwenye ripoti, History na dashboard; yanarudishwa kutoka Settings. */
function repPurged(x) {
  const P = STATE.settings.repPurge || [];
  if (!P.length) return false;
  const c = repCust(x), ts = x.ts || 0;
  return P.some((p) => !p.restored && x.date >= p.from && x.date <= p.to && (!p.cust || c === p.cust) && ts <= p.at);
}
function reportLines(opts) {
  const all = reportLinesAll();
  return opts && opts.withPurged ? all : all.filter((x) => !repPurged(x));
}
function reportLinesAll() {
  const day = (d) => Date.parse((d || "1970-01-01") + "T00:00:00");
  const out = STATE.sales.map((x) => ({ ...x, ts: x.createdAt || day(x.date) }));
  (STATE.posSales || []).filter((x) => !x.deleted).forEach((x) => (x.items || []).forEach((i, n) => out.push({
    id: x.id + "#" + n, itemId: i.itemId, itemName: i.name, qty: Number(i.qty) || 0, sellPrice: Number(i.price) || 0,
    total: i.lineTotal != null ? Number(i.lineTotal) : (Number(i.price) || 0) * (Number(i.qty) || 0),
    buyPrice: i.buy != null ? Number(i.buy) : null, date: x.date || "", customer: x.customer || "", ts: x.createdAt || day(x.date), pos: true,
  })));
  return out;
}
function plHistoryBar(showHist) {
  if (showHist) return `<div class="no-print" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;background:#fff7e6;border:1px solid #f3d9a4;border-radius:8px;padding:8px 10px;margin-bottom:10px;font-size:12.5px;color:#7a4a00">
    <span>🗄️ <b>History</b> — wateja na siku ulizohamishia hapa. Bonyeza ↩️ kurudisha.</span>
    <span style="display:flex;gap:6px">${STATE.settings.reportPrevClearedAt != null && Number(STATE.settings.reportClearedAt) > 0 ? `<button class="btn btn-sm btn-ghost" onclick="undoReportClear()">↩️ Rudisha zote za awali</button>` : ""}<button class="btn btn-sm btn-primary" onclick="UI.plHistory=false;UI.plOpen=null;rerender();">← Ripoti ya sasa</button></span></div>`;
  return `<div class="no-print" style="display:flex;justify-content:flex-end;margin:-4px 0 10px"><button class="btn btn-sm btn-ghost" onclick="UI.plHistory=true;UI.plOpen=null;rerender();">🗄️ History</button></div>`;
}
function archiveReportRow(kind, i, ev) {
  if (ev) ev.stopPropagation();
  const key = (window.__plKeys || [])[i];
  if (key == null) return;
  const what = kind === "c" ? "ya mteja " + key : "ya tarehe " + key;
  if (!confirm("Hamishia History mauzo " + what + "?\nHayafutwi kabisa na stock haiguswi. Mauzo mapya yataonekana kama kawaida.")) return;
  STATE.settings.repArch = { ...(STATE.settings.repArch || {}), [kind + ":" + key]: Date.now() };
  saveSettings(); UI.plOpen = null; rerender();
}
function restoreReportRow(kind, i, ev) {
  if (ev) ev.stopPropagation();
  const key = (window.__plKeys || [])[i];
  if (key == null) return;
  const A = { ...(STATE.settings.repArch || {}) };
  delete A[kind + ":" + key];
  STATE.settings.repArch = A;
  saveSettings(); UI.plOpen = null; rerender();
}
function undoReportClear() {
  if (!confirm("Rudisha mauzo yote yaliyofutwa kwa pamoja awali kwenye ripoti ya sasa?")) return;
  STATE.settings.reportClearedAt = STATE.settings.reportPrevClearedAt || 0;
  STATE.settings.reportPrevClearedAt = null;
  saveSettings(); UI.plOpen = null; rerender();
}
function plViewTabs() {
  const v = UI.plView || "day";
  const b = (k, label) => `<button class="chip-btn${v === k ? " rp-on" : ""}" onclick="UI.plView='${k}';UI.plOpen=null;rerender();">${label}</button>`;
  return `<div class="discount-mode-toggle no-print" style="margin:6px 0 12px">${b("day", "📅 Kwa Siku")}${b("customer", "👤 Kwa Mteja")}${b("item", "📦 Kila Bidhaa")}</div>`;
}
/* ---------- RIPOTI KWA SIKU: folda ya kila tarehe -> faili la kila mteja, na FAIDA/HASARA (owner's request, 2026-11-03)
   Kila siku: mauzo, gharama ya bidhaa, faida ghafi, matumizi ya siku na faida halisi. Kila mteja: mauzo na faida yake.
   PDF ya siku nzima au ya mteja mmoja (na faida). "Hamishia History" kwa siku nzima au mteja mmoja wa siku hiyo. */
function plDayFolders(sales, effBuy, showHist) {
  window.__rpf = [];
  if (!sales.length) return `<p class="empty-note">${showHist ? "Hakuna kitu kwenye History kwa kipindi hiki." : "Hakuna mauzo kwenye kipindi hiki."}</p>`;
  const byD = {}; sales.forEach((x) => (byD[x.date] = byD[x.date] || []).push(x));
  const days = Object.keys(byD).sort((a, b) => (a < b ? 1 : -1));
  const money = (n) => `<span style="font-weight:700;color:${n >= 0 ? "var(--green)" : "#dc2636"}">${n < 0 ? "−" : ""}${fmt(Math.abs(n))}</span>`;
  const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
  window.__rpf = [];
  let tT = 0, tP = 0, tE = 0;
  const html = days.map((d, dn) => {
    const list = byD[d], rev = sum(list, (x) => x.total), pr = sum(list, repProfit), exp = showHist ? 0 : expensesIn(d, d).reduce((a, x) => a + x.amount, 0);
    tT += rev; tP += pr; tE += exp;
    const byC = {}; list.forEach((x) => (byC[repCust(x)] = byC[repCust(x)] || []).push(x));
    const cs = Object.keys(byC).sort((a, b) => sum(byC[b], (x) => x.total) - sum(byC[a], (x) => x.total));
    const di = window.__rpf.push({ date: d }) - 1, dkey = "RD|" + d;
    const dopen = UI.rpOpen && dkey in UI.rpOpen ? UI.rpOpen[dkey] : dn === 0;
    const unknown = list.some((x) => effBuy(x) == null);
    return `<div style="border:1px solid var(--line);border-radius:8px;margin-bottom:10px;overflow:hidden">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;background:var(--paper-alt);cursor:pointer" onclick="toggleRepFolder(${di},'D',${dn === 0})">
        <strong style="font-size:13.5px">${dopen ? "▾" : "▸"} 🗂️ ${esc(rcDate(d))} <span style="font-weight:400;color:#8290a4">· wateja ${cs.length} · bidhaa ${list.length}</span></strong>
        <span class="no-print" style="display:flex;gap:6px" onclick="event.stopPropagation()">
          <button class="btn btn-sm btn-primary" onclick="pdfRepFolder(${di})">📄 PDF ya siku</button>
          <button class="btn btn-sm btn-ghost" style="color:#b91c1c" onclick="purgeRepFolder(${di})">🗑️ Futa kabisa</button>
        </span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px;padding:8px 12px;font-size:12px;border-top:1px solid var(--line)">
        <div>Mauzo<br><b>${fmt(rev)}</b></div><div>Gharama ya bidhaa<br><b>${fmt(rev - pr)}</b></div><div>Faida ghafi<br>${money(pr)}${unknown ? `<span title="Baadhi ya bidhaa hazina bei ya kununulia" style="color:#b8862f"> *</span>` : ""}</div>
        ${showHist ? "" : `<div>Matumizi<br><b>${fmt(exp)}</b></div><div>${pr - exp >= 0 ? "Faida halisi" : "Hasara halisi"}<br>${money(pr - exp)}</div>`}
      </div>
      ${dopen ? cs.map((c) => {
        const fl = byC[c], i = window.__rpf.push({ date: d, cust: c }) - 1, key = c + "|" + d;
        const open = UI.rpOpen && key in UI.rpOpen ? UI.rpOpen[key] : false;
        return `<div style="border-top:1px solid var(--line)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px 8px 24px;cursor:pointer" onclick="toggleRepFolder(${i},'C',false)">
            <span style="font-size:13px">${open ? "▾" : "▸"} 📁 👤 <b>${esc(c)}</b> <span style="color:#8290a4">· bidhaa ${fl.length}</span></span>
            <span style="display:flex;align-items:center;gap:8px;font-size:12.5px" onclick="event.stopPropagation()">
              <span>Mauzo <b>${fmt(sum(fl, (x) => x.total))}</b></span><span>Faida ${money(sum(fl, repProfit))}</span>
              <button class="btn btn-sm btn-ghost no-print" onclick="pdfRepFolder(${i})">📄 PDF</button>
              <button class="btn btn-sm btn-ghost no-print" style="color:#b91c1c" title="Futa kabisa" onclick="purgeRepFolder(${i})">🗑️</button>
            </span>
          </div>
          ${open ? `<table class="recent-table" style="width:100%;font-size:12px"><thead><tr><th style="text-align:left;padding:5px 6px 5px 24px;color:#8290a4">Bidhaa</th><th style="text-align:right;padding:5px 6px;color:#8290a4">Idadi × Bei</th><th style="text-align:right;padding:5px 6px;color:#8290a4">Bei ya kununua</th><th style="text-align:right;padding:5px 6px;color:#8290a4">Jumla</th><th style="text-align:right;padding:5px 6px;color:#8290a4">Faida</th></tr></thead><tbody>
            ${fl.map((x) => { const b = effBuy(x); return `<tr style="background:var(--paper-alt,#f6f8fb)"><td style="padding:5px 6px 5px 24px">${esc(x.itemName)}${x.pos ? ` <span style="color:#8290a4">· POS</span>` : ""}</td><td style="padding:5px 6px;text-align:right">${x.qty} × ${fmt(x.sellPrice)}</td><td style="padding:5px 6px;text-align:right">${b != null ? fmt(b) : "—"}</td><td style="padding:5px 6px;text-align:right">${fmt(x.total)}</td><td style="padding:5px 6px;text-align:right">${b != null ? money((x.sellPrice - b) * x.qty) : `${money(x.total)}<span style="color:#b8862f"> *</span>`}</td></tr>`; }).join("")}
          </tbody></table>` : ""}
        </div>`;
      }).join("") : ""}
    </div>`;
  }).join("");
  return html + `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;padding:10px 12px;border:2px solid var(--line);border-radius:8px;font-size:12.5px">
    <div>JUMLA ya mauzo<br><b>${fmt(tT)}</b></div><div>Gharama ya bidhaa<br><b>${fmt(tT - tP)}</b></div><div>Faida ghafi<br>${money(tP)}</div>${showHist ? "" : `<div>Matumizi (siku zenye mauzo)<br><b>${fmt(tE)}</b></div><div>${tP - tE >= 0 ? "Faida halisi" : "Hasara halisi"}<br>${money(tP - tE)}</div>`}</div>`;
}
function toggleRepFolder(i, kind, first) {
  const f = (window.__rpf || [])[i]; if (!f) return;
  const key = kind === "D" ? "RD|" + f.date : f.cust + "|" + f.date; UI.rpOpen = UI.rpOpen || {};
  UI.rpOpen[key] = !(key in UI.rpOpen ? UI.rpOpen[key] : first); rerender();
}
function repFolderLines(f, hist) {
  return reportLines().filter((x) => x.date === f.date && (f.cust == null || repCust(x) === f.cust) && repArchived(x) === !!hist);
}
function purgeRepFolder(i) {
  const f = (window.__rpf || [])[i]; if (!f) return;
  const lines = reportLinesAll().filter((x) => x.date === f.date && (f.cust == null || repCust(x) === f.cust));
  if (!lines.length) return;
  const what = f.cust == null ? `mauzo YOTE ya ${rcDate(f.date)} (bidhaa ${lines.length})` : `mauzo ya ${f.cust} ya ${rcDate(f.date)} (bidhaa ${lines.length})`;
  if (!confirmPermanent(what)) return;
  purgeSalesForever(lines); rerender();
}
function archiveRepFolder(i) {
  const f = (window.__rpf || [])[i]; if (!f) return;
  const what = f.cust == null ? "mauzo yote ya " + rcDate(f.date) : "mauzo ya " + f.cust + " ya " + rcDate(f.date);
  if (!confirm("Hamishia History " + what + "?\nHayafutwi kabisa na stock haiguswi. Unaweza kuyarudisha kutoka 🗄️ History.")) return;
  STATE.settings.repArch = { ...(STATE.settings.repArch || {}), [f.cust == null ? "d:" + f.date : "cd:" + f.cust + "|" + f.date]: Date.now() };
  saveSettings(); rerender();
}
function restoreRepFolder(i) {
  const f = (window.__rpf || [])[i]; if (!f) return;
  const A = { ...(STATE.settings.repArch || {}) };
  if (f.cust == null) { delete A["d:" + f.date]; Object.keys(A).forEach((k) => { if (k.startsWith("cd:") && k.endsWith("|" + f.date)) delete A[k]; }); }
  else {
    delete A["cd:" + f.cust + "|" + f.date];
    if (A["d:" + f.date]) {        // siku nzima ilihamishwa: rudisha mteja huyu tu, wengine wabaki History
      const t = A["d:" + f.date]; delete A["d:" + f.date];
      [...new Set(reportLines().filter((x) => x.date === f.date).map(repCust))].filter((c) => c !== f.cust).forEach((c) => (A["cd:" + c + "|" + f.date] = t));
    }
    if (A["c:" + f.cust]) alert("Mteja " + f.cust + " amehamishiwa History kwa ujumla - rudisha kutoka mwonekano wa 👤 Kwa Mteja.");
  }
  STATE.settings.repArch = A; saveSettings(); rerender();
}
async function pdfRepFolder(i) {
  const f = (window.__rpf || [])[i]; if (!f) return;
  const lines = repFolderLines(f, !!UI.plHistory).sort((a, b) => (a.ts || 0) - (b.ts || 0)); if (!lines.length) return;
  try {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
  } catch (e) { alert("Imeshindikana kupakua PDF — angalia internet kisha jaribu tena."); return; }
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const tz = (n) => "TSh " + Math.round(n).toLocaleString("en-US"), sg = (n) => (n < 0 ? "-" : "") + tz(Math.abs(n));
  const whole = f.cust == null, rev = lines.reduce((a, x) => a + x.total, 0), pr = lines.reduce((a, x) => a + repProfit(x), 0);
  const exp = whole && !UI.plHistory ? expensesIn(f.date, f.date).reduce((a, x) => a + x.amount, 0) : 0;
  const head = { fillColor: [15, 31, 61], textColor: 255, fontStyle: "bold" }, foot = { fillColor: [235, 239, 245], textColor: 20, fontStyle: "bold" };
  const right = (d, cols) => { if ((d.section === "head" || d.section === "foot") && cols.includes(d.column.index)) d.cell.styles.halign = "right"; };
  doc.setFontSize(15); doc.text(repShopName(), 14, 16);
  doc.setFontSize(11); doc.text("Ripoti ya Mauzo na Faida - " + rcDate(f.date) + (whole ? "" : " - " + f.cust), 14, 23);
  doc.setFontSize(9); doc.setTextColor(110); doc.text("Imetolewa: " + new Date().toLocaleString("en-GB"), 14, 29); doc.setTextColor(0);
  const sumRows = [["Mauzo", tz(rev)], ["Gharama ya bidhaa", tz(rev - pr)], ["Faida ghafi", sg(pr)]];
  if (whole) sumRows.push(["Matumizi ya siku", tz(exp)], [pr - exp >= 0 ? "FAIDA HALISI" : "HASARA HALISI", sg(pr - exp)]);
  doc.autoTable({ startY: 33, theme: "grid", headStyles: head, columnStyles: { 1: { halign: "right" } }, head: [["Muhtasari", "Kiasi"]], body: sumRows,
    didParseCell: (d) => { right(d, [1]); if (d.section === "body" && d.row.index === sumRows.length - 1) d.cell.styles.fontStyle = "bold"; } });
  const byC = {}; lines.forEach((x) => (byC[repCust(x)] = byC[repCust(x)] || []).push(x));
  Object.keys(byC).sort((a, b) => a.localeCompare(b)).forEach((c) => {
    const l = byC[c]; let y = (doc.lastAutoTable ? doc.lastAutoTable.finalY : 40) + 10; if (y > 265) { doc.addPage(); y = 18; }
    doc.setFontSize(10.5); doc.setFont(undefined, "bold"); doc.text("Mteja: " + c, 14, y); doc.setFont(undefined, "normal");
    doc.autoTable({ startY: y + 2, theme: "striped", headStyles: { ...head, fillColor: [60, 80, 110] }, footStyles: foot, styles: { fontSize: 8.5 },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } }, didParseCell: (d) => right(d, [1, 2, 3, 4, 5]),
      head: [["Bidhaa", "Idadi", "Bei", "Bei ya kununua", "Jumla", "Faida"]],
      body: l.map((x) => { const b = repEffBuy(x); return [x.itemName, x.qty, tz(x.sellPrice), b != null ? tz(b) : "-", tz(x.total), sg(repProfit(x)) + (b == null ? " *" : "")]; }),
      foot: [["Jumla ya " + c, l.reduce((a, x) => a + x.qty, 0), "", "", tz(l.reduce((a, x) => a + x.total, 0)), sg(l.reduce((a, x) => a + repProfit(x), 0))]] });
  });
  if (lines.some((x) => repEffBuy(x) == null)) { doc.setFontSize(8); doc.setTextColor(150, 100, 0); doc.text("* Bidhaa haina bei ya kununulia, kwa hiyo faida yake si sahihi.", 14, (doc.lastAutoTable ? doc.lastAutoTable.finalY : 40) + 6); doc.setTextColor(0); }
  const n = doc.getNumberOfPages(); for (let k = 1; k <= n; k++) { doc.setPage(k); doc.setFontSize(8); doc.setTextColor(150); doc.text("Ukurasa " + k + " / " + n, 196, 290, { align: "right" }); doc.setTextColor(0); }
  const safe = whole ? "Siku" : (f.cust.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || "Mteja");
  doc.save("Ripoti-" + safe + "-" + f.date + ".pdf");
}
/* ---------- KILA BIDHAA: tafuta bidhaa -> uone iliuziwa nani na nani (owner's request, 2026-11-06) ----------
   Kila bidhaa: idadi iliyouzwa, wateja wangapi, mauzo na faida. Ukifungua: kila mteja, mara ngapi, idadi, jumla na tarehe.
   "Tarehe zote" inatafuta mauzo yote (pamoja na yaliyo History), si tarehe ulizochagua juu tu. */
function rpWords(q) { return String(q || "").toLowerCase().split(/\s+/).filter(Boolean); }
function rpMatch(text, words) { const t = String(text || "").toLowerCase(); return words.every((w) => t.includes(w)); }
function rpMoney(n) { return `<span style="font-weight:700;color:${n >= 0 ? "var(--green)" : "#dc2636"}">${n < 0 ? "−" : ""}${fmt(Math.abs(n))}</span>`; }
function rpPill(t) { return `<span class="rp-pill">${t}</span>`; }
function plItemView(salesInRange, effBuy, showHist) {
  const words = rpWords(UI.rpItemQ);
  const src = UI.rpItemAll ? reportLines() : salesInRange;
  const groups = {};
  src.forEach((x) => {
    const k = x.itemId || "n:" + String(x.itemName || "").trim().toLowerCase();
    const g = (groups[k] = groups[k] || { k, name: x.itemName || "—", list: [], lastTs: 0 });
    g.list.push(x);
    if ((x.ts || 0) >= g.lastTs) { g.lastTs = x.ts || 0; g.name = x.itemName || g.name; }
  });
  let rows = Object.values(groups).map((g) => ({
    ...g, qty: g.list.reduce((a, x) => a + x.qty, 0), total: g.list.reduce((a, x) => a + x.total, 0),
    profit: g.list.reduce((a, x) => a + repProfit(x), 0), custs: new Set(g.list.map(repCust)).size,
  }));
  if (words.length) rows = rows.filter((r) => rpMatch(r.name, words));
  rows.sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
  window.__rpItems = rows.map((r) => r.k);
  const openK = rows.length === 1 ? rows[0].k : UI.rpItemOpen;
  const bar = `<div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
    <input id="rp-item-q" type="search" autocomplete="off" class="field field-sm" style="flex:1;min-width:200px;max-width:360px" placeholder="🔍 Tafuta bidhaa (mf. tairi, cheni, bulb)..." value="${esc(UI.rpItemQ || "")}" oninput="UI.rpItemQ=this.value;UI.rpItemOpen=null;softRerender();">
    <div style="flex-basis:100%">${searchProdNote(UI.rpItemQ)}</div>
    <label style="font-size:12.5px;display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" ${UI.rpItemAll ? "checked" : ""} onchange="UI.rpItemAll=this.checked;rerender();"> Tarehe zote</label>
    <span style="font-size:11.5px;color:#8290a4">${UI.rpItemAll ? "Mauzo yote tangu mwanzo" : "Kwenye tarehe ulizochagua juu"}</span>
  </div>`;
  if (!rows.length) return bar + `<p class="empty-note">${words.length ? "Hakuna bidhaa inayoitwa \"" + esc(UI.rpItemQ) + "\" iliyouzwa " + (UI.rpItemAll ? "." : "kwenye tarehe hizi. Jaribu kuweka ✔ Tarehe zote.") : "Hakuna mauzo kwenye kipindi hiki."}</p>`;
  const th = (t, r) => `<th style="text-align:${r ? "right" : "left"};font-size:10.5px;color:#8290a4;padding:6px">${t}</th>`;
  const body = rows.map((r, i) => {
    const open = openK === r.k;
    let inner = "";
    if (open) {
      const byC = {};
      r.list.forEach((x) => { const c = repCust(x); const o = (byC[c] = byC[c] || { c, qty: 0, total: 0, days: new Set(), last: "" }); o.qty += x.qty; o.total += x.total; o.days.add(x.date); if (x.date > o.last) o.last = x.date; });
      const cs = Object.values(byC).sort((a, b) => b.qty - a.qty || (a.last < b.last ? 1 : -1));
      inner = `<tr><td colspan="5" style="padding:0 0 8px 0;background:var(--paper-alt,#f6f8fb)">
        <div class="rp-sub" style="padding:8px 10px 4px 22px;font-size:12px">👥 <b>${esc(r.name)}</b> imeuziwa wateja <b>${cs.length}</b>:</div>
        <table style="width:100%;font-size:12px;border-collapse:collapse"><thead><tr>
          <th style="text-align:left;padding:4px 6px 4px 22px;color:#8290a4">Mteja</th><th style="text-align:right;padding:4px 6px;color:#8290a4">Idadi</th><th style="text-align:right;padding:4px 6px;color:#8290a4">Jumla</th><th style="text-align:left;padding:4px 6px;color:#8290a4">Tarehe</th></tr></thead><tbody>
        ${cs.map((o) => { const ds = [...o.days].sort().reverse(); return `<tr style="border-top:1px solid var(--line)">
          <td style="padding:6px 6px 6px 22px">👤 <b>${esc(o.c)}</b>${ds.length > 1 ? ` <span style="color:#8290a4">· mara ${ds.length}</span>` : ""}</td>
          <td style="padding:6px;text-align:right;font-weight:700">${o.qty}</td>
          <td style="padding:6px;text-align:right">${fmt(o.total)}</td>
          <td style="padding:6px">${ds.slice(0, 5).map((d) => rpPill(esc(rcDate(d)))).join("")}${ds.length > 5 ? rpPill("+" + (ds.length - 5)) : ""}</td></tr>`; }).join("")}
        </tbody></table></td></tr>`;
    }
    const cq = {}; r.list.forEach((x) => { const c = repCust(x); cq[c] = (cq[c] || 0) + x.qty; });
    const cl = Object.keys(cq).sort((a, b) => cq[b] - cq[a]);
    const chips = cl.slice(0, 12).map((c) => `<span class="rp-cchip">👤 ${esc(c)} <b>×${cq[c]}</b></span>`).join("") + (cl.length > 12 ? `<span class="rp-cchip">+${cl.length - 12} wengine</span>` : "");
    return `<tr class="${open ? "rp-open" : ""}" style="cursor:pointer" onclick="rpItemToggle(${i})">
      <td style="padding:8px 6px">${open ? "▾" : "▸"} 📦 <b style="font-size:13.5px">${esc(r.name)}</b>${open ? "" : `<div style="margin-top:4px">${chips}</div>`}</td>
      <td style="padding:8px 6px;text-align:right;font-weight:700">${r.qty}</td>
      <td style="padding:8px 6px;text-align:right">${r.custs}</td>
      <td style="padding:8px 6px;text-align:right">${fmt(r.total)}</td>
      <td style="padding:8px 6px;text-align:right">${rpMoney(r.profit)}</td></tr>${inner}`;
  }).join("");
  const sQ = rows.reduce((a, r) => a + r.qty, 0), sT = rows.reduce((a, r) => a + r.total, 0), sP = rows.reduce((a, r) => a + r.profit, 0);
  return bar + `<div style="overflow-x:auto"><table class="recent-table" style="width:100%;min-width:460px">
    <thead><tr>${th("Bidhaa")}${th("Idadi", 1)}${th("Wateja", 1)}${th("Mauzo", 1)}${th("Faida", 1)}</tr></thead>
    <tbody>${body}</tbody>
    <tfoot><tr style="border-top:2px solid var(--line)"><td style="padding:8px 6px;font-weight:800">JUMLA · bidhaa ${rows.length}</td><td style="padding:8px 6px;text-align:right;font-weight:800">${sQ}</td><td></td><td style="padding:8px 6px;text-align:right;font-weight:800">${fmt(sT)}</td><td style="padding:8px 6px;text-align:right">${rpMoney(sP)}</td></tr></tfoot>
  </table></div>`;
}
function rpItemToggle(i) { const k = (window.__rpItems || [])[i]; if (k == null) return; UI.rpItemOpen = UI.rpItemOpen === k ? null : k; rerender(); }

/* ---------- KWA MTEJA: mpangilio mpya (owner's request, 2026-11-06) ----------
   Tafuta mteja; panga kwa mauzo makubwa / A–Z / wa karibuni. Kila mteja: mara alizonunua, bidhaa, mauzo, faida, mara ya mwisho.
   Ukifungua: manunuzi yake kwa tarehe (mpya juu), kila tarehe na bidhaa zake. 🗄️ Hamishia History inabaki. */
function plCustView(sales, effBuy, showHist) {
  const words = rpWords(UI.rpCustQ);
  const sort = UI.rpCustSort || "mauzo";
  const groups = {};
  sales.forEach((x) => (groups[repCust(x)] = groups[repCust(x)] || []).push(x));
  let rows = Object.keys(groups).map((c) => {
    const list = groups[c], days = [...new Set(list.map((x) => x.date))].sort().reverse();
    return { c, list, days, total: list.reduce((a, x) => a + x.total, 0), profit: list.reduce((a, x) => a + repProfit(x), 0), qty: list.reduce((a, x) => a + x.qty, 0), last: days[0] || "", unknown: list.some((x) => effBuy(x) == null) };
  });
  if (words.length) rows = rows.filter((r) => rpMatch(r.c, words));
  const walk = (r) => (r.c === "Mteja wa kawaida" ? 1 : 0);
  rows.sort((a, b) => sort === "az" ? walk(a) - walk(b) || a.c.localeCompare(b.c)
    : sort === "karibuni" ? (a.last < b.last ? 1 : a.last > b.last ? -1 : b.total - a.total)
    : b.total - a.total);
  window.__plKeys = rows.map((r) => r.c);
  const chip = (k, t) => `<button class="chip-btn${sort === k ? " rp-on" : ""}" onclick="UI.rpCustSort='${k}';rerender();">${t}</button>`;
  const bar = `<div class="no-print" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
    <input id="rp-cust-q" type="search" autocomplete="off" class="field field-sm" style="flex:1;min-width:180px;max-width:320px" placeholder="🔍 Tafuta mteja..." value="${esc(UI.rpCustQ || "")}" oninput="UI.rpCustQ=this.value;softRerender();">
    <span style="display:flex;gap:4px;flex-wrap:wrap">${chip("mauzo", "💰 Mauzo makubwa")}${chip("az", "🔤 A–Z")}${chip("karibuni", "🕒 Wa karibuni")}</span>
  </div>`;
  if (!rows.length) return bar + `<p class="empty-note">${words.length ? "Hakuna mteja anayeitwa \"" + esc(UI.rpCustQ) + "\" kwenye tarehe hizi." : showHist ? "Hakuna kitu kwenye History kwa kipindi hiki." : "Hakuna mauzo kwenye kipindi hiki."}</p>`;
  const act = (i) => showHist
    ? `<button class="btn btn-sm btn-ghost no-print" title="Rudisha kwenye ripoti" onclick="restoreReportRow('c',${i},event)">↩️</button>`
    : `<button class="btn btn-sm btn-ghost no-print" title="Hamishia History" onclick="archiveReportRow('c',${i},event)">🗄️</button>`;
  const cards = rows.map((r, i) => {
    const open = UI.rpCustOpen === r.c;
    const ini = (r.c.trim()[0] || "?").toUpperCase();
    let inner = "";
    if (open) {
      inner = r.days.map((d) => {
        const dl = r.list.filter((x) => x.date === d);
        return `<div style="border-top:1px solid var(--line);padding:8px 12px 8px 52px">
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px"><b>📅 ${esc(rcDate(d))}</b><span>Jumla <b>${fmt(dl.reduce((a, x) => a + x.total, 0))}</b> · Faida ${rpMoney(dl.reduce((a, x) => a + repProfit(x), 0))}</span></div>
          ${dl.map((x) => `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px;padding:3px 0;color:var(--ink)"><span>• ${esc(x.itemName)}${x.pos ? ` <span style="color:#8290a4">· POS</span>` : ""}</span><span style="white-space:nowrap">${x.qty} × ${fmt(x.sellPrice)} = <b>${fmt(x.total)}</b></span></div>`).join("")}
        </div>`;
      }).join("");
    }
    return `<div class="rp-card">
      <div class="${open ? "rp-open" : ""}" style="display:flex;align-items:center;gap:10px;padding:10px 12px;cursor:pointer" onclick="rpCustToggle(${i})">
        <div class="rp-av">${esc(ini)}</div>
        <div style="flex:1;min-width:0">
          <div class="rp-name">${open ? "▾" : "▸"} ${esc(r.c)}</div>
          <div>${rpPill("mara " + r.days.length)}${rpPill("bidhaa " + r.qty)}${rpPill("mwisho " + esc(rcDate(r.last)))}</div>
        </div>
        <div style="text-align:right;font-size:12.5px;flex:none">
          <div><b>${fmt(r.total)}</b></div>
          <div>${rpMoney(r.profit)}${r.unknown ? `<span title="Baadhi ya bidhaa hazina bei ya kununulia" style="color:#b8862f"> *</span>` : ""}</div>
        </div>
        <div style="flex:none" onclick="event.stopPropagation()">${act(i)}</div>
      </div>${inner}
    </div>`;
  }).join("");
  const sT = rows.reduce((a, r) => a + r.total, 0), sP = rows.reduce((a, r) => a + r.profit, 0);
  return bar + cards + `<div style="display:flex;justify-content:space-between;padding:10px 12px;border:2px solid var(--line);border-radius:8px;font-size:12.5px"><b>JUMLA · wateja ${rows.length}</b><span>Mauzo <b>${fmt(sT)}</b> · Faida ${rpMoney(sP)}</span></div>`;
}
function rpCustToggle(i) { const c = (window.__plKeys || [])[i]; if (c == null) return; UI.rpCustOpen = UI.rpCustOpen === c ? null : c; rerender(); }

function plGroupTable(sales, keyFn, label, effBuy, newestFirst, kind, showHist) {
  const groups = {};
  sales.forEach((x) => { const k = keyFn(x); (groups[k] = groups[k] || []).push(x); });
  const rows = Object.keys(groups).map((k) => {
    const list = groups[k];
    const total = list.reduce((a, x) => a + x.total, 0);
    const profit = list.reduce((a, x) => a + repProfit(x), 0);
    const unknown = list.some((x) => effBuy(x) == null);
    return { k, list, total, profit, unknown };
  });
  rows.sort((a, b) => newestFirst ? (a.k < b.k ? 1 : -1) : b.total - a.total);
  window.__plKeys = rows.map((r) => r.k);
  if (!rows.length) return `<p class="empty-note">${showHist ? "Hakuna kitu kwenye History kwa kipindi hiki." : "Hakuna mauzo kwenye kipindi hiki."}</p>`;
  const th = (t, r) => `<th style="text-align:${r ? "right" : "left"};font-size:10.5px;color:#8290a4;padding:6px">${t}</th>`;
  const money = (n) => `<span style="font-weight:700;color:${n >= 0 ? "var(--green)" : "#dc2636"}">${n < 0 ? "−" : ""}${fmt(Math.abs(n))}</span>`;
  const sumT = rows.reduce((a, r) => a + r.total, 0), sumP = rows.reduce((a, r) => a + r.profit, 0);
  const act = (i) => showHist
    ? `<button class="btn btn-sm btn-ghost no-print" title="Rudisha kwenye ripoti" onclick="restoreReportRow('${kind}',${i},event)">↩️</button>`
    : `<button class="btn btn-sm btn-ghost no-print" title="Hamishia History" onclick="archiveReportRow('${kind}',${i},event)">🗄️</button>`;
  return `<table class="recent-table" style="width:100%">
    <thead><tr>${th(label)}${th("Mauzo", 1)}${th("Faida", 1)}<th class="no-print" style="width:44px"></th></tr></thead>
    <tbody>${rows.map((r, i) => {
      const id = label + "-" + i + "-" + r.list.length, open = UI.plOpen === id;
      return `<tr style="cursor:pointer" onclick="UI.plOpen=${open ? "null" : `'${id}'`};rerender();">
        <td style="padding:8px 6px">${open ? "▾" : "▸"} ${esc(r.k)} <span style="color:#8290a4;font-size:11px">(${r.list.length})</span></td>
        <td style="padding:8px 6px;text-align:right">${fmt(r.total)}</td>
        <td style="padding:8px 6px;text-align:right">${money(r.profit)}${r.unknown ? `<span title="Baadhi ya bidhaa hazina bei ya kununulia" style="color:#b8862f"> *</span>` : ""}</td>
        <td style="padding:2px 0;text-align:right">${act(i)}</td></tr>
      ${open ? r.list.map((x) => { const b = effBuy(x); return `<tr style="background:var(--paper-alt,#f6f8fb);font-size:12px">
        <td style="padding:5px 6px 5px 22px">${esc(x.itemName)} × ${x.qty} <span style="color:#8290a4">· ${kind === "d" ? esc(repCust(x)) : x.date}</span></td>
        <td style="padding:5px 6px;text-align:right">${fmt(x.total)}</td>
        <td style="padding:5px 6px;text-align:right">${b != null ? money((x.sellPrice - b) * x.qty) : `${money(x.total)}<span style="color:#b8862f"> *</span>`}</td><td></td></tr>`; }).join("") : ""}`;
    }).join("")}</tbody>
    <tfoot><tr style="border-top:2px solid var(--line)"><td style="padding:8px 6px;font-weight:800">JUMLA</td><td style="padding:8px 6px;text-align:right;font-weight:800">${fmt(sumT)}</td><td style="padding:8px 6px;text-align:right">${money(sumP)}</td><td></td></tr></tfoot>
  </table>`;
}
/* PDF: the owner picks the dates (and one customer, or all). All sales in those dates are included,
   also those moved to History, so the PDF is a full record of the period. */
function pdfPanel() {
  if (UI.pdfFrom == null) UI.pdfFrom = UI.plFrom || todayStr().slice(0, 8) + "01";
  if (UI.pdfTo == null) UI.pdfTo = UI.plTo || todayStr();
  const names = [...new Set(reportLines().map(repCust))].sort((a, b) => a.localeCompare(b));
  if (UI.pdfCust && !names.includes(UI.pdfCust)) UI.pdfCust = "";
  return `<div class="no-print" style="border:1px solid var(--line);border-radius:10px;padding:12px;margin:10px 0 14px;background:var(--paper-alt,#f6f8fb)">
    <div style="font-weight:700;margin-bottom:8px">📄 Pakua PDF — chagua tarehe</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">
      <span style="font-size:12.5px">Kuanzia</span><input class="field field-sm" style="width:auto" type="date" value="${esc(UI.pdfFrom)}" onchange="UI.pdfFrom=this.value">
      <span style="font-size:12.5px">hadi</span><input class="field field-sm" style="width:auto" type="date" value="${esc(UI.pdfTo)}" onchange="UI.pdfTo=this.value">
    </div>
    <select class="field field-sm" style="max-width:320px;margin-bottom:10px" onchange="UI.pdfCust=this.value">
      <option value="">👥 Wateja wote</option>
      ${names.map((n) => `<option value="${esc(n)}" ${UI.pdfCust === n ? "selected" : ""}>👤 ${esc(n)}</option>`).join("")}
    </select>
    <div style="display:flex;gap:8px"><button class="btn btn-sm btn-primary" onclick="downloadReportPdf()">⬇️ Pakua PDF</button><button class="btn btn-sm btn-ghost" onclick="UI.pdfOpen=false;UI.pdfDone=null;rerender();">Funga</button></div>
    ${UI.pdfDone ? `<div style="margin-top:12px;border:1px solid #f3d9a4;background:#fff7e6;color:#7a4a00;border-radius:8px;padding:10px 12px;font-size:13px;display:grid;gap:8px">
      <div>✅ PDF imehifadhiwa — mauzo <b>${UI.pdfDone.count}</b> ${UI.pdfDone.cust ? "ya <b>" + esc(UI.pdfDone.cust) + "</b> " : ""}(${esc(UI.pdfDone.from)} → ${esc(UI.pdfDone.to)}).</div>
      <div>Unataka kuyaondoa kabisa kwenye ripoti sasa? Hayataonekana tena kwenye Reports, History wala Dashboard. Yanabaki salama — ukiyahitaji, yapo Settings → 🗃️ Mauzo yaliyoondolewa.</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-sm" style="background:#b91c1c;color:#fff" onclick="purgeAfterPdf()">🗑️ Ondoa kwenye ripoti</button><button class="btn btn-sm btn-ghost" onclick="UI.pdfDone=null;rerender();">Hapana, yaache</button></div>
    </div>` : ""}
  </div>`;
}
function loadScriptOnce(src) {
  return new Promise((ok, bad) => {
    if (document.querySelector('script[src="' + src + '"]')) return ok();
    const el = document.createElement("script"); el.src = src; el.onload = ok; el.onerror = () => bad(new Error("load " + src));
    document.head.appendChild(el);
  });
}
async function downloadReportPdf(purgeId) {
  const pg = purgeId ? (STATE.settings.repPurge || []).find((p) => p.id === purgeId) : null;
  const from = pg ? pg.from : UI.pdfFrom || "0000-01-01", to = pg ? pg.to : UI.pdfTo || "9999-12-31", only = pg ? pg.cust || "" : UI.pdfCust || "";
  if (from > to) { alert("Tarehe ya kuanzia iko baada ya tarehe ya mwisho."); return; }
  const lines = (pg ? reportLines({ withPurged: true }).filter((x) => (x.ts || 0) <= pg.at) : reportLines()).filter((x) => x.date >= from && x.date <= to && (!only || repCust(x) === only))
    .sort((a, b) => (a.date === b.date ? (a.ts || 0) - (b.ts || 0) : a.date < b.date ? -1 : 1));
  try {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
  } catch (e) { alert("Imeshindikana kupakua PDF — angalia internet kisha jaribu tena."); return; }
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  const tz = (n) => "TSh " + Math.round(n).toLocaleString("en-US");
  const sg = (n) => (n < 0 ? "-" : "") + tz(Math.abs(n));
  const head = { fillColor: [15, 31, 61], textColor: 255, fontStyle: "bold" };
  const foot = { fillColor: [235, 239, 245], textColor: 20, fontStyle: "bold" };
  const right = (cols) => Object.fromEntries(cols.map((c) => [c, { halign: "right" }]));
  const headRight = (cols) => (d) => { if ((d.section === "head" || d.section === "foot") && cols.includes(d.column.index)) d.cell.styles.halign = "right"; };
  const below = (gap) => (doc.lastAutoTable ? doc.lastAutoTable.finalY : 30) + gap;
  const revenue = lines.reduce((a, x) => a + x.total, 0);
  const profit = lines.reduce((a, x) => a + repProfit(x), 0);
  const exp = only ? 0 : expensesIn(from, to).reduce((a, x) => a + x.amount, 0);

  doc.setFontSize(15); doc.text(repShopName(), 14, 16);
  doc.setFontSize(11); doc.text("Ripoti ya Mauzo na Faida" + (only ? " - " + only : ""), 14, 23);
  doc.setFontSize(9); doc.setTextColor(110);
  doc.text("Tarehe: " + (UI.pdfFrom || "mwanzo") + " hadi " + (UI.pdfTo || "leo") + "   |   Imetolewa: " + new Date().toLocaleString("en-GB"), 14, 29);
  doc.setTextColor(0);
  const sum = [["Mauzo", tz(revenue)], ["Gharama ya bidhaa", tz(revenue - profit)], ["Faida ghafi", sg(profit)]];
  if (!only) sum.push(["Matumizi", tz(exp)], ["FAIDA HALISI", sg(profit - exp)]);
  doc.autoTable({ startY: 33, theme: "grid", headStyles: head, columnStyles: right([1]), head: [["Muhtasari", "Kiasi"]], body: sum,
    didParseCell: (d) => { headRight([1])(d); if (d.section === "body" && d.row.index === sum.length - 1) d.cell.styles.fontStyle = "bold"; } });
  if (!lines.length) {
    doc.setFontSize(11); doc.text("Hakuna mauzo kwenye tarehe hizi.", 14, below(10));
  } else {
    // per day
    const days = {};
    lines.forEach((x) => { const d = (days[x.date] = days[x.date] || { n: 0, t: 0, p: 0 }); d.n++; d.t += x.total; d.p += repProfit(x); });
    const dk = Object.keys(days).sort();
    let dy = below(10);
    if (dy > 262) { doc.addPage(); dy = 18; }
    doc.setFontSize(12); doc.text("Mauzo kwa Siku", 14, dy);
    doc.autoTable({ startY: dy + 3, theme: "striped", headStyles: head, footStyles: foot, columnStyles: right([1, 2, 3]), didParseCell: headRight([1, 2, 3]),
      head: [["Tarehe", "Bidhaa", "Mauzo", "Faida"]], body: dk.map((k) => [k, days[k].n, tz(days[k].t), sg(days[k].p)]),
      foot: [["JUMLA", lines.length, tz(revenue), sg(profit)]] });
    // per customer: name, then his items
    const byC = {};
    lines.forEach((x) => (byC[repCust(x)] = byC[repCust(x)] || []).push(x));
    const ck = Object.keys(byC).sort((a, b) => byC[b].reduce((s, x) => s + x.total, 0) - byC[a].reduce((s, x) => s + x.total, 0));
    let hy = below(12);
    if (hy > 262) { doc.addPage(); hy = 18; }
    doc.setFontSize(12); doc.text("Mauzo kwa Mteja", 14, hy);
    let first = true;
    ck.forEach((c) => {
      const list = byC[c], t = list.reduce((s, x) => s + x.total, 0), pr = list.reduce((s, x) => s + repProfit(x), 0);
      let y = first ? hy + 9 : below(10); first = false;
      if (y > 270) { doc.addPage(); y = 18; }
      doc.setFontSize(10.5); doc.setFont(undefined, "bold"); doc.text(c, 14, y); doc.setFont(undefined, "normal");
      doc.setFontSize(9); doc.setTextColor(90); doc.text("Mauzo " + tz(t) + "   |   Faida " + sg(pr), 196, y, { align: "right" }); doc.setTextColor(0);
      doc.autoTable({ startY: y + 2, theme: "striped", headStyles: { ...head, fillColor: [60, 80, 110] }, footStyles: foot, styles: { fontSize: 8.5 },
        columnStyles: right([2, 3, 4, 5]), didParseCell: headRight([2, 3, 4, 5]),
        head: [["Tarehe", "Bidhaa", "Idadi", "Bei", "Jumla", "Faida"]],
        body: list.map((x) => [x.date, x.itemName, x.qty, tz(x.sellPrice), tz(x.total), sg(repProfit(x)) + (repEffBuy(x) == null ? " *" : "")]),
        foot: [["", "Jumla ya " + c, list.reduce((s, x) => s + x.qty, 0), "", tz(t), sg(pr)]] });
    });
    if (lines.some((x) => repEffBuy(x) == null)) { doc.setFontSize(8); doc.setTextColor(150, 100, 0); doc.text("* Bidhaa haina bei ya kununulia, kwa hiyo faida yake si sahihi.", 14, below(6)); doc.setTextColor(0); }
  }
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(8); doc.setTextColor(150); doc.text("Ukurasa " + i + " / " + n, 196, 290, { align: "right" }); }
  const safe = (only || "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
  doc.save("Ripoti-" + (safe ? safe + "-" : "") + from + "_" + to + ".pdf");
  if (!pg && lines.length) { UI.pdfDone = { from, to, cust: only, count: lines.length }; UI.pdfOpen = true; rerender(); }
}
/* baada ya PDF: ondoa mauzo hayo kwenye ripoti (yanabaki salama, yanarudishwa kutoka Settings) */
function repToast(m) { UI.toastMsg = m; rerender(); setTimeout(() => { if (UI.toastMsg === m) { UI.toastMsg = ""; rerender(); } }, 2800); }
function purgeAfterPdf() {
  const d = UI.pdfDone; if (!d) return;
  const what = (d.cust ? "ya " + d.cust + " " : "") + "kuanzia " + d.from + " hadi " + d.to;
  if (!confirmPermanent("mauzo " + d.count + " " + what)) return;
  const lines = reportLines().filter((x) => x.date >= d.from && x.date <= d.to && (!d.cust || repCust(x) === d.cust));
  purgeSalesForever(lines); UI.pdfDone = null; UI.pdfOpen = false;
  repToast("🗑️ Mauzo " + lines.length + " yamefutwa kabisa"); rerender();
}
function restorePurge(id) {
  const p = (STATE.settings.repPurge || []).find((x) => x.id === id); if (!p) return;
  if (!confirm("Rudisha mauzo ya " + p.from + " hadi " + p.to + (p.cust ? " (" + p.cust + ")" : "") + " kwenye ripoti?")) return;
  STATE.settings.repPurge = (STATE.settings.repPurge || []).filter((x) => x.id !== id);
  saveSettings(); repToast("↩️ Yamerudishwa kwenye ripoti");
}
/* (owner's request, 2026-11-05) Settings → "Mauzo yaliyoondolewa kwenye ripoti" imeondolewa. Mara moja tu:
   mauzo yote yaliyokuwa yamefichwa hapo yanafutwa KABISA (stock haiguswi), kisha orodha inaondolewa. */
function oneTimePurgeOldRemoved() {
  const P = (STATE.settings && STATE.settings.repPurge) || [];
  if (!P.length || oneTimePurgeOldRemoved.busy) return;
  oneTimePurgeOldRemoved.busy = true;
  const lines = reportLinesAll().filter((x) => repPurged(x));
  purgeSalesForever(lines);
  STATE.settings.repPurge = []; saveSettings();
  oneTimePurgeOldRemoved.busy = false;
}
function purgedSection() {
  const P = (STATE.settings.repPurge || []).slice().reverse();
  return `<div class="panel" style="margin-top:16px">
    <h3>🗃️ Mauzo yaliyoondolewa kwenye ripoti</h3>
    <p style="font-size:12px;color:#6b7280;margin:4px 0 10px">Haya ni mauzo uliyoyaondoa baada ya kuchukua PDF. Bado yako salama — unaweza kupakua PDF yake tena au kuyarudisha kwenye ripoti.</p>
    ${!P.length ? `<p class="empty-note">Hakuna mauzo yaliyoondolewa.</p>` : P.map((p) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 0;border-top:1px solid var(--line)">
      <div><b>${esc(p.from)} → ${esc(p.to)}</b> ${p.cust ? "· 👤 " + esc(p.cust) : "· 👥 Wateja wote"}<div style="font-size:11.5px;color:#8290a4">Mistari ${p.count || "?"} · yaliondolewa ${new Date(p.at).toLocaleString("en-GB")}</div></div>
      <div style="display:flex;gap:6px"><button class="btn btn-sm btn-ghost" onclick="downloadReportPdf('${p.id}')">⬇️ PDF</button><button class="btn btn-sm btn-primary" onclick="restorePurge('${p.id}')">↩️ Rudisha</button></div></div>`).join("")}
  </div>`;
}
function printReport() {
  const el = document.getElementById("sales-report-print");
  if (!el) return;
  el.classList.add("receipt-print");          // the print helper prints only .receipt-print
  const done = () => { el.classList.remove("receipt-print"); window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 60000);
}

/* ---------- SETTINGS ---------- */
function renderSettings() {
  const notifStatus = ("Notification" in window) ? Notification.permission : "unsupported";
  const s = UI.sync;
  const active = STATE.entries.filter((e) => !e.archived);
  return `
  <div class="panel settings-panel">
    <h3>☁️ Sync Check (compare phone & computer)</h3>
    <p style="font-size:12px;color:#6b7280">Open this page on BOTH devices. Every line below must be the same. If not, read the tip at the bottom.</p>
    <table class="recent-table" style="width:100%;font-size:12.5px"><tbody>
      <tr><td>App version</td><td style="text-align:right"><strong>${APP_VERSION}</strong></td></tr>
      <tr><td>⚡ Hali nyepesi (kifaa dhaifu)</td><td style="text-align:right"><strong>${EE_LITE ? "IMEWASHWA" : "Imezimwa"}</strong> <button class="btn" style="padding:3px 10px;font-size:12px" onclick="setLiteMode(${EE_LITE ? "false" : "true"})">${EE_LITE ? "Zima" : "Washa"}</button></td></tr>
      <tr><td>Website address</td><td style="text-align:right;word-break:break-all"><strong>${esc(location.host + location.pathname)}</strong></td></tr>
      <tr><td>Database</td><td style="text-align:right"><strong>${esc(firebaseConfig.projectId)}</strong></td></tr>
      <tr><td>Connection</td><td style="text-align:right"><strong>${!s ? "Connecting…" : s.fromCache ? "🔴 Offline — showing copy saved on this device" : s.pending ? "🟡 Saving…" : "🟢 Live with cloud"}</strong></td></tr>
      <tr><td>Last update received</td><td style="text-align:right">${s ? s.at.toLocaleTimeString() : "—"}</td></tr>
      <tr><td>Debtors / Creditors</td><td style="text-align:right"><strong>${active.filter((e) => e.kind === "owed_to_me").length} / ${active.filter((e) => e.kind === "i_owe").length}</strong></td></tr>
      <tr><td>Products / Stock records</td><td style="text-align:right"><strong>${STATE.products.length} / ${STATE.stockMovements.length}</strong></td></tr>
      <tr><td>Storage</td><td style="text-align:right"><strong>${STORAGE_MODE === "split"
        ? `✅ Split into ${STORAGE_INFO.parts} parts · biggest ${STORAGE_INFO.biggestKB} KB of 1024 KB`
        : `⚠️ Single document · ${STORAGE_INFO.biggestKB} KB of 1024 KB used`}</strong></td></tr>
    </tbody></table>
    ${STORAGE_MODE === "legacy" ? `<div class="reminder-bar" style="margin:10px 0 0">
      <div style="font-size:12px">⚠️ ${esc(UI.storageNote || "")} Data is still safe, but this document will be FULL at 1024 KB. To remove the limit, open Firebase Console → Firestore Database → <strong>Rules</strong>, replace everything with the rules below, and press <strong>Publish</strong>. Then refresh this page.</div>
      <pre style="font-size:11px;background:#fff;padding:8px;border-radius:6px;overflow-x:auto;margin:8px 0 0">rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /wadai_na_wadaiwa/{docId} {
      allow read, write: if request.auth != null;
    }
  }
}</pre></div>` : ""}
    ${UI.syncCheckMsg ? `<p class="settings-msg ${UI.syncCheckMsg.ok ? "ok" : "err"}">${esc(UI.syncCheckMsg.text)}</p>` : ""}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
      <button class="btn btn-primary" onclick="reloadFromCloud()">🔄 Reload from cloud</button>
      <button class="btn btn-ghost" onclick="downloadBackup()">⬇️ Download backup</button>
    </div>
    <p style="font-size:11.5px;color:#6b7280;margin-top:10px">💡 If this whole box is missing on one device, that device is opening an OLD copy of the system (old link, old Claude artifact, or browser cache). Use the same website address on both.</p>
  </div>

  ${DEV.panel()}

  ${renderSecurityPanel()}

  <div class="panel settings-panel" style="margin-top:16px">
    <h3>🖼️ Company Logo</h3>
    <p style="font-size:12px;color:#6b7280">Upload your own logo to replace the default one on screens and receipts.</p>
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:6px">
      ${STATE.settings.logoBase64 ? `<img src="${STATE.settings.logoBase64}" style="width:52px;height:52px;object-fit:contain;border-radius:8px;border:1px solid var(--line)">` : logoSvg(52)}
      <input id="logo-upload" type="file" accept="image/*" class="field field-sm" onchange="handleLogoUpload(this)">
    </div>
    ${STATE.settings.logoBase64 ? `<button class="btn btn-ghost btn-sm" onclick="removeLogo()">Remove uploaded logo</button>` : ""}
    ${UI.logoMsg ? `<p class="settings-msg ${UI.logoMsg.ok ? "ok" : "err"}">${esc(UI.logoMsg.text)}</p>` : ""}
  </div>

  <div class="panel settings-panel" style="margin-top:16px">
    <h3>🔒 App Password</h3>
    <p style="font-size:12px;color:#6b7280">This is the password anyone needs to open this system.</p>
    <input id="ap-current" class="field" type="password" placeholder="Current app password">
    <input id="ap-new" class="field" type="password" placeholder="New app password">
    ${UI.changeMsg ? `<p class="settings-msg ${UI.changeMsg.ok ? "ok" : "err"}">${esc(UI.changeMsg.text)}</p>` : ""}
    <button class="btn btn-primary" onclick="changeAppPassword()">Save New App Password</button>
  </div>

  <div class="panel settings-panel" style="margin-top:16px">
    <h3>🔔 Phone / Browser Alerts</h3>
    <p style="font-size:12px;color:#6b7280">Get an on-screen alert for overdue debts and low stock while this site is open on your phone or computer.</p>
    <p style="font-size:12px;color:#8290a4">Status: ${notifStatus === "granted" ? "Enabled ✅" : notifStatus === "denied" ? "Blocked — enable it in your browser settings" : "Not enabled yet"}</p>
    <button class="btn btn-primary" onclick="enableNotifications()">Enable Alerts</button>
  </div>

  <div class="panel settings-panel" style="margin-top:16px">
    <h3>🔒 Reports Password</h3>
    <p style="font-size:12px;color:#6b7280">This separate password protects Debtors, Creditors and Reports specifically.</p>
    <input id="fp-current" class="field" type="password" placeholder="Current reports password">
    <input id="fp-new" class="field" type="password" placeholder="New reports password">
    ${UI.finSettingsMsg ? `<p class="settings-msg ${UI.finSettingsMsg.ok ? "ok" : "err"}">${esc(UI.finSettingsMsg.text)}</p>` : ""}
    <button class="btn btn-primary" onclick="changeReportsPassword()">Save Reports Password</button>
  </div>

  ${renderCodePanel()}`;
}
function enableNotifications() {
  if (!("Notification" in window)) { UI.err = "Your browser does not support notifications."; return rerender(); }
  Notification.requestPermission().then(() => rerender());
}
function changeReportsPassword() {
  const current = document.getElementById("fp-current").value;
  const next = document.getElementById("fp-new").value;
  if (current !== (STATE.settings.reportsPassword || "eric1234")) { UI.finSettingsMsg = { ok: false, text: "Current reports password is incorrect." }; return rerender(); }
  if (!next || next.length < 4) { UI.finSettingsMsg = { ok: false, text: "New password must be at least 4 characters." }; return rerender(); }
  STATE.settings.reportsPassword = next;
  saveSettings();
  UI.finSettingsMsg = { ok: true, text: "Reports password updated." };
  rerender();
}
function changeAppPassword() {
  const current = document.getElementById("ap-current").value;
  const next = document.getElementById("ap-new").value;
  UI.changeMsg = null;
  if (current !== STATE.settings.appPassword) { UI.changeMsg = { ok: false, text: "Current app password is incorrect." }; return rerender(); }
  if (!next || next.length < 4) { UI.changeMsg = { ok: false, text: "New password must be at least 4 characters." }; return rerender(); }
  STATE.settings.appPassword = next;
  saveSettings();
  UI.changeMsg = { ok: true, text: "App password updated." };
  rerender();
}

/* ---------- COLUMN PAGE (Debtors / Creditors) ---------- */
function renderColumnPage(kind) {
  const isOwed = kind === "owed_to_me";
  const active = STATE.entries.filter((e) => e.kind === kind && !e.archived);
  const search = (UI.search || "").trim().toLowerCase();
  const filtered = search ? active.filter((e) => e.name.toLowerCase().includes(search)) : active;
  const searchBar = search ? `<div class="reminder-bar" style="margin:0 0 10px;padding:8px 12px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <span style="font-size:12.5px">🔍 Search "<strong>${esc(UI.search)}</strong>" is on — showing ${filtered.length} of ${active.length}</span>
      <button class="btn btn-sm btn-primary" onclick="clearSearch()">✖ Show all</button>
    </div>` : "";
  const history = STATE.entries.filter((e) => e.kind === kind && e.archived);
  const total = filtered.reduce((s, e) => s + Math.max(balanceOf(e), 0), 0);
  const accent = isOwed ? "green" : "rust";
  const formKey = isOwed ? "formOwed" : "formOwe";
  const expandedKey = isOwed ? "expandedOwed" : "expandedOwe";
  const showHistKey = isOwed ? "showHistoryOwed" : "showHistoryOwe";

  return `
  <div class="columns single">
    <div class="column ${accent}">
      <div class="column-header">
        <div><h2>${isOwed ? "Debtors" : "Creditors"}</h2><p class="column-sub">${isOwed ? "People who owe you money" : "People you owe money"}</p></div>
        <div class="column-total"><span class="column-total-label">Total</span><span class="column-total-val">${fmt(total)}</span></div>
      </div>
      <div class="column-list">
        ${searchBar}
        ${renderDuplicateBanner(kind)}
        ${filtered.length === 0 && !UI[formKey] ? `<p class="empty-note">${search ? "Nobody matches this search." : "No records yet."}</p>` : ""}
        <div class="card-grid">${filtered.map((e) => safeCard(e, expandedKey)).join("")}</div>
        ${UI[formKey] ? renderEntryForm(kind) : ""}
      </div>
      ${!UI[formKey] ? `<button class="add-btn" onclick="startAdd('${kind}')">＋ Add ${isOwed ? "Debtor" : "Creditor"}</button>` : ""}
      <button class="history-toggle" onclick="UI.${showHistKey}=!UI.${showHistKey};rerender();">
        🕘 History (${history.length}) ${UI[showHistKey] ? "▲" : "▼"}
      </button>
      ${UI[showHistKey] ? `
        <div class="history-list">
          ${history.length === 0 ? `<p class="empty-note">No history yet.</p>` : history.map((e) => `
            <div class="history-row">
              <div class="history-row-main"><span class="history-name">${esc(e.name)}</span><span class="history-detail">${fmt(e.payments.reduce((s, p) => s + p.amount, 0))} · closed ${e.archivedDate}</span></div>
              <button class="icon-btn restore" onclick="restoreEntry('${e.id}')">↩️</button>
            </div>`).join("")}
        </div>` : ""}
    </div>
  </div>`;
}

function renderDuplicateBanner(kind) {
  const groups = duplicateGroups(kind);
  if (!groups.length) return "";
  return `
  <div class="reminder-bar" style="margin:0 0 10px">
    <div class="reminder-title">👥 Majina yanayojirudia (${groups.length}) — hesabu zao ziko kwenye accounts tofauti</div>
    ${groups.map(([key, list]) => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0;border-top:1px dashed var(--line)">
        <span style="font-size:12.5px"><strong>${esc(list[0].name)}</strong> — accounts ${list.length} · balance ${fmt(list.reduce((s, e) => s + balanceOf(e), 0))}</span>
        <button class="btn btn-sm btn-primary" onclick="mergeAccounts('${kind}','${jsArg(key)}')">🔗 Unganisha</button>
      </div>`).join("")}
    ${groups.length > 1 ? `<button class="btn btn-sm btn-ghost" style="margin-top:6px" onclick="mergeAllDuplicates('${kind}')">🔗 Unganisha zote</button>` : ""}
  </div>`;
}
// One damaged record must never hide the whole list.
function safeCard(e, expandedKey) {
  try { return renderCard(e, expandedKey); }
  catch (err) { return `<div class="reminder-bar" style="margin:0">⚠️ Could not display "${esc(e && e.name)}" (${esc(err.message)})</div>`; }
}
function startAdd(kind) {
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  UI[key] = {
    mode: "simple", discountMode: "price", name: "", phone: "", note: "", dueDate: "", amount: "", forceNew: false,
    rows: [{ id: uid(), name: "", price: "", discountPrice: "", discountPercent: "", qty: "1" }],
  };
  rerender();
}
function cancelAdd(kind) {
  UI[kind === "owed_to_me" ? "formOwed" : "formOwe"] = null;
  rerender();
}

function renderEntryForm(kind) {
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  const f = UI[key];
  const grandTotal = f.rows.reduce((s, r) => s + lineTotalOf(r, f.discountMode), 0);
  const match = f.name.trim() && !f.forceNew ? findExistingAccount(kind, f.name) : null;

  return `
  <div class="entry-form">
    <input id="ef-name" class="field" placeholder="Name" value="${esc(f.name)}" oninput="setFormField('${kind}','name',this.value)" onchange="rerender()">
    ${match ? `
      <div class="reminder-bar" style="margin:0;padding:10px 12px">
        <div style="font-size:12.5px">${match.archived
          ? `🗄️ <strong>${esc(match.name)}</strong> yuko kwenye History (account imefungwa). Account yake itarudishwa na hesabu hii <strong>itaongezwa pale pale</strong>, pamoja na taarifa zake za zamani.`
          : `⚠️ <strong>${esc(match.name)}</strong> already has an account here — balance: <strong>${fmt(balanceOf(match))}</strong>. This will be <strong>added to that account</strong>, so all their records stay together.`}</div>
        <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;color:#6b7280;margin-top:6px">
          <input type="checkbox" ${f.forceNew ? "checked" : ""} onchange="setFormField('${kind}','forceNew',this.checked)">
          This is a different person with the same name — create a separate account
        </label>
      </div>` : ""}
    <input id="ef-phone" class="field" placeholder="Phone (optional)" value="${esc(f.phone)}" oninput="setFormField('${kind}','phone',this.value)">
    <div class="mode-toggle">
      <button class="mode-btn ${f.mode === "simple" ? "active" : ""}" onclick="setFormField('${kind}','mode','simple')">✎ Simple Amount</button>
      <button class="mode-btn ${f.mode === "items" ? "active" : ""}" onclick="setFormField('${kind}','mode','items')">☰ Itemized Order</button>
    </div>
    ${f.mode === "simple" ? `
      <input id="ef-amount" class="field" type="text" inputmode="decimal" placeholder="Amount (TSh)" value="${esc(f.amount)}" oninput="this.value=sanitizeNum(this.value);setFormField('${kind}','amount',this.value)">
    ` : `
      <div class="items-block">
        <div class="discount-mode-toggle">
          <span>Discount type:</span>
          <button class="chip-btn ${f.discountMode === "price" ? "active" : ""}" onclick="setFormField('${kind}','discountMode','price')">Discounted Price</button>
          <button class="chip-btn ${f.discountMode === "percent" ? "active" : ""}" onclick="setFormField('${kind}','discountMode','percent')">% Discount</button>
        </div>
        <div class="item-row item-row-head">
          <span>Item</span><span>Price</span><span>${f.discountMode === "percent" ? "% Discount" : "Discounted Price"}</span><span>Qty</span><span>Total</span><span></span>
        </div>
        ${f.rows.map((r) => `
          <div class="item-row">
            <input list="product-datalist" id="row-name-${r.id}" class="field field-sm" placeholder="Item" value="${esc(r.name)}" oninput="setRowField('${kind}','${r.id}','name',this.value)" onchange="onRowNameChange('${kind}','${r.id}',this.value)">
            <input id="row-price-${r.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Price" value="${esc(r.price)}" oninput="this.value=sanitizeNum(this.value);setRowField('${kind}','${r.id}','price',this.value)">
            ${f.discountMode === "percent" ? `
              <input id="row-dp-${r.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="% Discount" value="${esc(r.discountPercent)}" oninput="this.value=sanitizeNum(this.value);setRowField('${kind}','${r.id}','discountPercent',this.value)">
            ` : `
              <input id="row-dp-${r.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Discounted Price" value="${esc(r.discountPrice)}" oninput="this.value=sanitizeNum(this.value);setRowField('${kind}','${r.id}','discountPrice',this.value)">
            `}
            <input id="row-qty-${r.id}" class="field field-sm" type="text" inputmode="numeric" placeholder="Qty" value="${esc(r.qty)}" oninput="this.value=sanitizeNum(this.value);setRowField('${kind}','${r.id}','qty',this.value)">
            <span class="item-line-total" id="lt-${r.id}">${fmt(lineTotalOf(r, f.discountMode))}</span>
            ${f.rows.length > 1 ? `<button class="icon-btn" onclick="removeRow('${kind}','${r.id}')">🗑️</button>` : `<span></span>`}
          </div>`).join("")}
        <button class="add-row-btn" onclick="addRow('${kind}')">＋ Add Item</button>
        <div class="grand-total-row"><span>Grand Total</span><span id="gt-entry-${kind}">${fmt(grandTotal)}</span></div>
      </div>
    `}
    <input id="ef-note" class="field" placeholder="Note (optional)" value="${esc(f.note)}" oninput="setFormField('${kind}','note',this.value)">
    <label class="due-label">📅 Due Date (optional — used for reminders)</label>
    <input id="ef-due" class="field" type="date" value="${esc(f.dueDate)}" oninput="setFormField('${kind}','dueDate',this.value)">
    <div class="form-actions">
      <button class="btn btn-ghost" onclick="cancelAdd('${kind}')">Cancel</button>
      <button class="btn btn-primary" onclick="submitEntry('${kind}')">Save</button>
    </div>
  </div>`;
}

const TYPING_FIELDS = ["name", "phone", "note", "amount", "dueDate", "customer", "date", "supplier", "ref", "destination", "price", "qty", "itemName"];
function setFormField(kind, field, value) {
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  UI[key][field] = value;
  if (TYPING_FIELDS.includes(field)) return; // just remember it — no full redraw while typing
  rerender();
}
function setRowField(kind, rowId, field, value) {
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  const f = UI[key];
  const row = f.rows.find((r) => r.id === rowId);
  if (row) row[field] = value;
  if (field === "name") return;
  if (row) setText("lt-" + rowId, fmt(lineTotalOf(row, f.discountMode)));
  setText("gt-entry-" + kind, fmt(f.rows.reduce((s, r) => s + lineTotalOf(r, f.discountMode), 0)));
}
function onRowNameChange(kind, rowId, name) {
  const p = productByName(name);
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  const row = UI[key] && UI[key].rows.find((r) => r.id === rowId);
  if (p && row) { row.name = p.name; row.price = String(p.price); rerender(); }
}
function addRow(kind) {
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  UI[key].rows.push({ id: uid(), name: "", price: "", discountPrice: "", discountPercent: "", qty: "1" });
  rerender();
}
function removeRow(kind, rowId) {
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  UI[key].rows = UI[key].rows.filter((r) => r.id !== rowId);
  rerender();
}

function buildChargeFromForm(f) {
  const grandTotal = f.rows.reduce((s, r) => s + lineTotalOf(r, f.discountMode), 0);
  const finalAmount = f.mode === "simple" ? Number(f.amount) : grandTotal;
  if (!finalAmount || finalAmount <= 0) return null;
  let items;
  if (f.mode === "items") {
    items = f.rows.filter((r) => r.name.trim()).map((r) => {
      const price = Number(r.price || 0);
      const qty = Number(r.qty || 0);
      let discountPrice, discountPercent = null;
      if (f.discountMode === "percent") {
        discountPercent = Number(r.discountPercent || 0);
        discountPrice = price * (1 - discountPercent / 100);
      } else {
        discountPrice = Number(r.discountPrice || r.price || 0);
      }
      return { name: r.name.trim(), price, discountPrice, discountPercent, qty, lineTotal: discountPrice * qty };
    });
  }
  return {
    id: uid(), date: todayStr(), description: f.note.trim(), amount: finalAmount,
    ...(items && items.length ? { items } : {}),
  };
}

function submitEntry(kind) {
  const key = kind === "owed_to_me" ? "formOwed" : "formOwe";
  const f = UI[key];
  if (!f.name.trim()) return;
  const charge = buildChargeFromForm(f);
  if (!charge) return;

  const match = !f.forceNew ? findExistingAccount(kind, f.name) : null;

  if (match) {
    STATE.entries = STATE.entries.map((e) => {
      if (e.id !== match.id) return e;
      const migrated = migrateToCharges(e);
      return {
        ...migrated,
        charges: [...migrated.charges, charge],
        phone: e.phone || f.phone.trim(),
        dueDate: f.dueDate || e.dueDate,
        archived: false,
        archivedDate: null,
      };
    });
    saveEntries();
    UI[key] = null;
    UI.search = "";
    if (charge.items && charge.items.length) UI.receiptEntryId = match.id;
    rerender();
    return;
  }

  const entry = {
    id: uid(), kind, name: f.name.trim(), phone: f.phone.trim(),
    dueDate: f.dueDate || null, dateCreated: todayStr(), payments: [], charges: [charge],
  };
  STATE.entries.push(entry);
  saveEntries();
  UI[key] = null;
  UI.search = "";
  if (charge.items && charge.items.length) UI.receiptEntryId = entry.id;
  rerender();
}

/* ---------- CARD ---------- */
function renderCard(entry, expandedKey) {
  const charges = getCharges(entry);
  const total = totalAmount(entry);
  const paid = entry.payments.reduce((s, p) => s + p.amount, 0);
  const balance = balanceOf(entry);
  const isCleared = balance <= 0;
  const accent = entry.kind === "owed_to_me" ? "green" : "rust";
  const status = dueStatus(entry);
  const expanded = UI[expandedKey] === entry.id;

  return `
  <div class="card ${accent} ${isCleared ? "cleared" : ""} ${expanded ? "expanded" : ""}">
    <button class="card-head" onclick="toggleCard('${expandedKey}','${entry.id}')">
      <div class="card-head-main">
        <span class="card-name">${esc(entry.name)}</span>
        <div class="card-meta-row">
          ${entry.phone ? `<span class="card-phone">📞 ${esc(entry.phone)}</span>` : ""}
          ${status ? `<span class="due-badge ${status}">${status === "overdue" ? "Overdue" : "Due Today"} · ${entry.dueDate}</span>` : ""}
        </div>
      </div>
      <div class="card-head-right">
        <span class="card-balance">${isCleared ? "Paid" : fmt(balance)}</span>
        <span>${expanded ? "▲" : "▼"}</span>
      </div>
    </button>
    ${expanded ? `
      <div class="card-body">
        <div class="items-summary" style="margin-top:10px">
          ${charges.map((c) => renderChargeRow(entry, c)).join("")}
        </div>
        <div class="card-stats">
          <div><span class="stat-label">Total</span><span class="stat-val">${fmt(total)}</span></div>
          <div><span class="stat-label">Paid</span><span class="stat-val">${fmt(paid)}</span></div>
          <div><span class="stat-label">Remaining Balance</span><span class="stat-val strong">${fmt(Math.max(balance, 0))}</span></div>
        </div>
        ${entry.payments.length ? `
          <div class="payment-history">
            ${entry.payments.map((p, i) => `<div class="payment-row">📅 <span>${p.date}</span><span class="payment-amt">+${fmt(p.amount)}</span><button class="icon-btn"  onclick="deletePayment('${entry.id}',${i})">🗑️</button></div>`).join("")}
          </div>` : ""}
        ${!isCleared ? `
          <div class="pay-row">
            <input id="pay-${entry.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Amount paid" oninput="this.value=sanitizeNum(this.value)" onkeydown="if(event.key==='Enter')recordPayment('${entry.id}')">
            <input id="pay-date-${entry.id}" class="field field-sm" type="date" value="${todayStr()}" title="Payment date">
            <button class="btn btn-sm btn-primary" onclick="recordPayment('${entry.id}')">✓ Record Payment</button>
          </div>` : `
          <button class="archive-btn" onclick="archiveEntry('${entry.id}')">🗄️ Move to History</button>`}
        ${renderAddChargeSection(entry)}
      </div>` : ""}
  </div>`;
}

function renderChargeRow(entry, c) {
  const isEditing = UI.editingChargeId === c.id;
  if (isEditing) {
    return `<div style="padding:8px 0">${renderAddChargeForm(entry.id, true)}</div>`;
  }
  if (c.items && c.items.length) {
    return `
      <div style="border-bottom:1px solid var(--line);padding:6px 0">
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;color:#8290a4;margin-bottom:2px">
          <span>${c.date}${c.description ? " · " + esc(c.description) : ""}</span>
          <span style="display:flex;gap:4px">
            <button class="icon-btn" style="color:#1677ff" onclick="startEditCharge('${entry.id}','${c.id}')">✏️</button>
            <button class="icon-btn"  onclick="deleteCharge('${entry.id}','${c.id}')">🗑️</button>
          </span>
        </div>
        <div class="chg-items">
          <div class="chg-row chg-h"><span>Bidhaa</span><span>Idadi × Bei</span><span>Jumla</span></div>
          ${c.items.map((it) => `
          <div class="chg-row">
            <span class="chg-n">${esc(it.name)}</span>
            <span class="chg-q">${Number(it.qty).toLocaleString("en-US")} × ${fmt(it.discountPrice)}${it.discountPercent ? ` <em>(-${it.discountPercent}%)</em>` : ""}</span>
            <span class="chg-t">${fmt(it.lineTotal)}</span>
          </div>`).join("")}
          ${c.items.length > 1 ? `<div class="chg-row chg-sum"><span>Jumla · bidhaa ${c.items.length}</span><span></span><span class="chg-t">${fmt(c.items.reduce((a, it) => a + (+it.lineTotal || 0), 0))}</span></div>` : ""}
        </div>
      </div>`;
  }
  return `
    <div class="items-summary-row">
      <span>${esc(c.description || "Charge")} <span style="color:#a3aebe;font-size:10.5px">${c.date}</span></span>
      <span class="isr-total">${fmt(c.amount)}</span>
      <span style="display:flex;gap:4px;margin-left:8px">
        <button class="icon-btn" style="color:#1677ff" onclick="startEditCharge('${entry.id}','${c.id}')">✏️</button>
        <button class="icon-btn"  onclick="deleteCharge('${entry.id}','${c.id}')">🗑️</button>
      </span>
    </div>`;
}

function toggleCard(expandedKey, id) {
  UI[expandedKey] = UI[expandedKey] === id ? null : id;
  rerender();
}
function recordPayment(id) {
  const input = document.getElementById("pay-" + id);
  const dateInput = document.getElementById("pay-date-" + id);
  const val = Number(input.value);
  const date = (dateInput && dateInput.value) || todayStr();
  if (!val || val <= 0) return;
  STATE.entries = STATE.entries.map((e) => (e.id === id ? { ...e, payments: [...e.payments, { amount: val, date }].sort((a, b) => (a.date < b.date ? -1 : 1)) } : e));
  saveEntries();
  rerender();
}
function deletePayment(entryId, index) {
  if (!confirm("Delete this payment record?")) return;
  STATE.entries = STATE.entries.map((e) => {
    if (e.id !== entryId) return e;
    const payments = e.payments.slice();
    payments.splice(index, 1);
    return { ...e, payments };
  });
  saveEntries();
  rerender();
}
function archiveEntry(id) {
  STATE.entries = STATE.entries.map((e) => (e.id === id ? { ...e, archived: true, archivedDate: todayStr() } : e));
  saveEntries();
  rerender();
}
function restoreEntry(id) {
  STATE.entries = STATE.entries.map((e) => (e.id === id ? { ...e, archived: false, archivedDate: null } : e));
  saveEntries();
  rerender();
}

/* ---------- ADD / EDIT A CHARGE ON AN EXISTING ACCOUNT ---------- */
function startAddCharge(entryId) {
  UI.addChargeTo = { entryId, mode: "simple", discountMode: "price", note: "", amount: "",
    rows: [{ id: uid(), name: "", price: "", discountPrice: "", discountPercent: "", qty: "1" }] };
  rerender();
}
function startEditCharge(entryId, chargeId) {
  const entry = STATE.entries.find((e) => e.id === entryId);
  const charge = getCharges(entry).find((c) => c.id === chargeId);
  if (!charge) return;
  UI.editingChargeId = chargeId;
  if (charge.items && charge.items.length) {
    UI.addChargeTo = {
      entryId, mode: "items", discountMode: "price", note: charge.description || "",
      rows: charge.items.map((it) => ({ id: uid(), name: it.name, price: String(it.price), discountPrice: String(it.discountPrice), discountPercent: it.discountPercent != null ? String(it.discountPercent) : "", qty: String(it.qty) })),
    };
  } else {
    UI.addChargeTo = { entryId, mode: "simple", discountMode: "price", note: charge.description || "", amount: String(charge.amount),
      rows: [{ id: uid(), name: "", price: "", discountPrice: "", discountPercent: "", qty: "1" }] };
  }
  rerender();
}
function cancelAddCharge() { UI.addChargeTo = null; UI.editingChargeId = null; rerender(); }
function setChargeField(field, value) {
  UI.addChargeTo[field] = value;
  if (TYPING_FIELDS.includes(field)) return;
  rerender();
}
function setChargeRow(rowId, field, value) {
  const f = UI.addChargeTo;
  const row = f.rows.find((r) => r.id === rowId);
  if (row) row[field] = value;
  if (field === "name") return;
  if (row) setText("lt-" + rowId, fmt(lineTotalOf(row, f.discountMode)));
  setText("gt-charge", fmt(f.rows.reduce((s, r) => s + lineTotalOf(r, f.discountMode), 0)));
}
function onChargeRowNameChange(rowId) {
  const f = UI.addChargeTo;
  const row = f && f.rows.find((r) => r.id === rowId);
  if (!row) return;
  const p = productByName(row.name);
  if (p) { row.name = p.name; if (!row.price) row.price = String(p.price); rerender(); }
}
function addChargeRow() { UI.addChargeTo.rows.push({ id: uid(), name: "", price: "", discountPrice: "", discountPercent: "", qty: "1" }); rerender(); }
function removeChargeRow(rowId) { UI.addChargeTo.rows = UI.addChargeTo.rows.filter((r) => r.id !== rowId); rerender(); }

function renderAddChargeSection(entry) {
  if (!UI.addChargeTo || UI.addChargeTo.entryId !== entry.id || UI.editingChargeId) {
    return `<button class="add-btn" style="margin-top:10px" onclick="startAddCharge('${entry.id}')">＋ Add Charge to This Account</button>`;
  }
  return `<div style="margin-top:10px">${renderAddChargeForm(entry.id, false)}</div>`;
}

function renderAddChargeForm(entryId, isEdit) {
  const f = UI.addChargeTo;
  const grandTotal = f.rows.reduce((s, r) => s + lineTotalOf(r, f.discountMode), 0);
  return `
  <div class="entry-form">
    <div class="mode-toggle">
      <button class="mode-btn ${f.mode === "simple" ? "active" : ""}" onclick="setChargeField('mode','simple')">✎ Simple Amount</button>
      <button class="mode-btn ${f.mode === "items" ? "active" : ""}" onclick="setChargeField('mode','items')">☰ Itemized</button>
    </div>
    ${f.mode === "simple" ? `
      <input id="cf-amount" class="field" type="text" inputmode="decimal" placeholder="Amount (TSh)" value="${esc(f.amount)}" oninput="this.value=sanitizeNum(this.value);setChargeField('amount',this.value)">
    ` : `
      <div class="items-block">
        <div class="item-row item-row-head">
          <span>Item</span><span>Price</span><span>Discounted Price</span><span>Qty</span><span>Total</span><span></span>
        </div>
        ${f.rows.map((r) => `
          <div class="item-row">
            <input list="product-datalist" id="cr-name-${r.id}" class="field field-sm" placeholder="Item" value="${esc(r.name)}" oninput="setChargeRow('${r.id}','name',this.value)" onchange="onChargeRowNameChange('${r.id}')">
            <input id="cr-price-${r.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Price" value="${esc(r.price)}" oninput="this.value=sanitizeNum(this.value);setChargeRow('${r.id}','price',this.value)">
            <input id="cr-dp-${r.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Discounted Price" value="${esc(r.discountPrice)}" oninput="this.value=sanitizeNum(this.value);setChargeRow('${r.id}','discountPrice',this.value)">
            <input id="cr-qty-${r.id}" class="field field-sm" type="text" inputmode="numeric" placeholder="Qty" value="${esc(r.qty)}" oninput="this.value=sanitizeNum(this.value);setChargeRow('${r.id}','qty',this.value)">
            <span class="item-line-total" id="lt-${r.id}">${fmt(lineTotalOf(r, f.discountMode))}</span>
            ${f.rows.length > 1 ? `<button class="icon-btn" onclick="removeChargeRow('${r.id}')">🗑️</button>` : `<span></span>`}
          </div>`).join("")}
        <button class="add-row-btn" onclick="addChargeRow()">＋ Add Item</button>
        <div class="grand-total-row"><span>Total</span><span id="gt-charge">${fmt(grandTotal)}</span></div>
      </div>
    `}
    <input id="cf-note" class="field" placeholder="Note (optional)" value="${esc(f.note)}" oninput="setChargeField('note',this.value)">
    <div class="form-actions">
      <button class="btn btn-ghost" onclick="cancelAddCharge()">Cancel</button>
      <button class="btn btn-primary" onclick="${isEdit ? `saveEditedCharge('${entryId}')` : `submitAddCharge('${entryId}')`}">Save</button>
    </div>
  </div>`;
}
function submitAddCharge(entryId) {
  const charge = buildChargeFromForm(UI.addChargeTo);
  if (!charge) return;
  STATE.entries = STATE.entries.map((e) => {
    if (e.id !== entryId) return e;
    const migrated = migrateToCharges(e);
    return { ...migrated, charges: [...migrated.charges, charge] };
  });
  saveEntries();
  UI.addChargeTo = null;
  rerender();
}
function saveEditedCharge(entryId) {
  const newCharge = buildChargeFromForm(UI.addChargeTo);
  if (!newCharge) return;
  const chargeId = UI.editingChargeId;
  STATE.entries = STATE.entries.map((e) => {
    if (e.id !== entryId) return e;
    const migrated = migrateToCharges(e);
    return { ...migrated, charges: migrated.charges.map((c) => (c.id === chargeId ? { ...newCharge, id: chargeId, date: c.date } : c)) };
  });
  saveEntries();
  UI.addChargeTo = null;
  UI.editingChargeId = null;
  rerender();
}
function deleteCharge(entryId, chargeId) {
  if (!confirm("Delete this charge? This will reduce the account total.")) return;
  STATE.entries = STATE.entries.map((e) => {
    if (e.id !== entryId) return e;
    const migrated = migrateToCharges(e);
    return { ...migrated, charges: migrated.charges.filter((c) => c.id !== chargeId) };
  });
  saveEntries();
  rerender();
}

/* ---------- MAIN STORE ---------- */
const STOCK_CATEGORIES = ["Sinoray", "Kinglion", "Sino", "Bicycle", "Normal", "Sali Limited", "Other"];
function guessCategory(name) {
  const n = name.toLowerCase();
  if (n.includes("sinoray")) return "Sinoray";
  if (n.includes("kinglion") || n.includes("king")) return "Kinglion";
  if (n.includes("sino")) return "Sino";
  return "Normal";
}

/* ---------- fast stock math ----------
   Stock is the sum of ALL movements, including ones you deleted from the lists
   (deleted records are only hidden — the stock they moved stays moved).
   Results are cached and only recalculated when movements change. */
let _qtyCache = null, _qtyRef = null, _qtyLen = -1;
function invalidateStock() { _qtyCache = null; }
function stockCache() {
  const ref = STATE.stockMovements;
  if (_qtyCache && _qtyRef === ref && _qtyLen === ref.length) return _qtyCache;
  const qty = {}, inQty = {}, inCost = {};
  for (const s of STATE.posSales || []) for (const i of s.items || []) qty[i.itemId] = (qty[i.itemId] || 0) - i.qty;
  for (const m of ref) {
    qty[m.itemId] = (qty[m.itemId] || 0) + (m.type === "in" ? m.qty : -m.qty);
    if (m.type === "in" && m.price != null) {
      inQty[m.itemId] = (inQty[m.itemId] || 0) + m.qty;
      inCost[m.itemId] = (inCost[m.itemId] || 0) + m.qty * m.price;
    }
  }
  _qtyCache = { qty, inQty, inCost };
  _qtyRef = ref; _qtyLen = ref.length;
  return _qtyCache;
}
function qtyOf(itemId) { return stockCache().qty[itemId] || 0; }
function visibleMovements(list) { return list.filter((m) => !m.hidden); }

/* haraka: ramani ya majina badala ya kutafuta orodha nzima kila mara (ripoti zilikuwa nzito kwenye tablet) */
let _pmap = null, _pmapRef = null, _pmapLen = -1, _imap = null, _imapRef = null, _imapLen = -1;
function invalidateLookups() { _pmap = null; _imap = null; }
function productByName(name) {
  // v84: ufunguo mmoja kila mahali — herufi kubwa/ndogo na nafasi za ziada hazijalishi
  const n = normName(name);
  if (!_pmap || _pmapRef !== STATE.products || _pmapLen !== STATE.products.length) {
    _pmap = new Map(); _pmapRef = STATE.products; _pmapLen = STATE.products.length;
    for (const p of STATE.products) if (!p.deleted && p.name) { const k = normName(p.name); if (!_pmap.has(k)) _pmap.set(k, p); }
  }
  return _pmap.get(n) || null;
}
/* ⛔ v81 — KILA jina la bidhaa (Sales, Dukani, Godown, Reports) lirejelee PRODUCTS. Lisipokuwepo: tahadhari papo hapo. */
function inProducts(name) {
  const t = String(name || "").trim();
  if (!t) return true;
  return !!productByName(t);
}
/* jina sahihi kama lilivyoandikwa kwenye Products ("chain  bm150" -> "CHAIN BM150"); lisipokuwepo, kama lilivyo */
function canonName(name) {
  const p = productByName(name);
  return p ? p.name : String(name || "").trim().replace(/\s+/g, " ");
}
/* 🆕 v130 — UNAPOPOKEA MZIGO (Dukani/Godown): bidhaa isiyo kwenye Products inaulizwa NDIYO au HAPANA.
   NDIYO -> inaongezwa Products papo hapo: jina, bei ya kununua (kama umeiandika); bei ya kuuza ibaki 0 hadi uiweke Products.
   items = [{ name, buyPrice }]. Inarudisha true kama zote zimeongezwa (au tayari zipo). */
function askAddToProducts(items) {
  const seen = new Set();
  const list = items.map((x) => ({ name: String(x.name || "").trim().replace(/\s+/g, " "), buy: String(x.buyPrice ?? "").trim() }))
    .filter((x) => { const k = normName(x.name); if (!x.name || inProducts(x.name) || seen.has(k)) return false; seen.add(k); return true; });
  if (!list.length) return true;
  const lines = list.map((x) => `• ${x.name}${x.buy !== "" && Number(x.buy) > 0 ? "  (bei ya kununua " + fmt(Number(x.buy)) + ")" : ""}`).join("\n");
  const yes = confirm(`🆕 ${list.length === 1 ? "Bidhaa hii HAIPO" : "Bidhaa hizi HAZIPO"} kwenye Products:\n\n${lines}\n\n${list.length === 1 ? "Iingie" : "Ziingie"} Products moja kwa moja pamoja na details ${list.length === 1 ? "zake" : "zao"}?\n\nOK = NDIYO, ongeza\nCancel = HAPANA`);
  if (!yes) return false;
  list.forEach((x) => {
    const buy = x.buy !== "" && Number(x.buy) >= 0 ? Number(x.buy) : null;
    STATE.products.push({ id: uid(), name: x.name, price: 0, ...(buy != null ? { buyPrice: buy } : {}), addedFrom: "receive", createdAt: Date.now() });
  });
  // haihifadhi hapa: submitDelivery inahifadhi products pamoja na mzigo kwa mkupuo mmoja (vyote au hakuna)
  return true;
}
/* ujumbe mdogo chini ya safu ya kupokea mzigo — haizuii; ukihifadhi utaulizwa */
function newProductRowMsg(name) {
  return `<span class="np-msg" style="color:#b45309">🆕 "${esc(String(name).trim())}" haipo Products — ukihifadhi utaulizwa NDIYO/HAPANA iongezwe yenyewe.</span>`;
}
function notInProductsMsg(name) {
  return `<span class="np-msg">⛔ "${esc(String(name).trim())}" haipo kwenye Products — ongeza kwanza kwenye ukurasa wa Products, au chagua jina sahihi kwenye orodha.</span>`;
}
/* Utafutaji: kama hakuna bidhaa yoyote kwenye Products yenye maneno haya -> taarifa papo hapo.
   extra = majina mengine yanayokubalika kwenye utafutaji huo (mf. suppliers, wateja). */
function searchProdNote(q, extra) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return "";
  const hit = (t) => { const x = String(t || "").toLowerCase(); return words.every((w) => x.includes(w)); };
  if (STATE.products.some((p) => !p.deleted && hit(p.name))) return "";
  if ((extra || []).some(hit)) return "";
  return `<div class="np-note">⛔ Hakuna bidhaa inayoitwa "<b>${esc(String(q).trim())}</b>" kwenye Products. Angalia tahajia, au ongeza bidhaa hiyo kwanza kwenye Products.</div>`;
}
/* inaitwa kila herufi inapoandikwa kwenye kisanduku cha jina la bidhaa */
function markProdField(el) {
  if (!el) return true;
  const ok = inProducts(el.value);
  el.classList.toggle("np-bad", !ok);
  return ok;
}
/* Buying price used for profit/loss: the latest price you entered (when receiving
   from a supplier, or edited on the Products page). Falls back to the average of
   past deliveries if no direct price was ever set. */
function buyPriceOf(item) {
  if (!item) return null;
  if (item.buyPrice != null && item.buyPrice !== "") return Number(item.buyPrice);
  const p = productByName(item.name);
  if (p && p.buyPrice != null && p.buyPrice !== "") return Number(p.buyPrice);
  return avgBuyPrice(item.id);
}
// Copies a buying price everywhere the same item name appears (Products + both stores).
function setBuyPriceEverywhere(name, price) {
  const n = normName(name);
  STATE.stockItems = STATE.stockItems.map((it) => (normName(it.name) === n ? { ...it, buyPrice: price } : it));
  let p = productByName(name);
  if (p) {
    STATE.products = STATE.products.map((x) => (x.id === p.id ? { ...x, buyPrice: price } : x));
  } else {
    STATE.products.push({ id: uid(), name: name.trim(), price: 0, buyPrice: price });
  }
}
function isLowStock(item) {
  return item.lowStockLimit != null && item.lowStockLimit !== "" && qtyOf(item.id) <= Number(item.lowStockLimit);
}
function isZeroStock(item) { return qtyOf(item.id) <= 0; }
function storeItems(store) { return STATE.stockItems.filter((it) => (it.store || "dukani") === store); }
// Movements shown in the lists (deleted ones are hidden, but still count in stock).
function storeMovements(store) {
  const ids = new Set(storeItems(store).map((it) => it.id));
  return STATE.stockMovements.filter((m) => ids.has(m.itemId) && !m.hidden);
}
function itemById(id) {
  if (!_imap || _imapRef !== STATE.stockItems || _imapLen !== STATE.stockItems.length) {
    _imap = new Map(); _imapRef = STATE.stockItems; _imapLen = STATE.stockItems.length;
    for (const it of STATE.stockItems) if (!_imap.has(it.id)) _imap.set(it.id, it);
  }
  return _imap.get(id);
}
function lowStockCount(store) {
  return storeItems(store).filter((it) => isLowStock(it) && !isZeroStock(it)).length;
}
function zeroStockCount(store) {
  return storeItems(store).filter((it) => isZeroStock(it)).length;
}

/* =====================================================================
   🩺 UKAGUZI WA STOCK — inahakikisha kila kilichopokelewa kipo kwenye stock na kinaonekana Sales.
   Inatafuta: mzigo uliopokelewa ambao bidhaa/idadi yake ilifutika (kifaa cha zamani kiliandika juu),
   bidhaa zilizojirudia kwa jina moja (zinagawanya stock — Sales inaona "0"), majina yenye nafasi za ziada,
   na bidhaa za stock zisizo kwenye orodha ya Products (bei). Haigusi mzigo uliofutwa makusudi
   (ukifuta mzigo pamoja na stock, rekodi ya mzigo nayo inaondoka).
   ===================================================================== */
const STOCK_HEALTH_FROM = Date.parse("2026-10-16");   // baada ya stock kufutwa yote tarehe 15 Okt 2026
function stockHealth() {
  const items = new Map(STATE.stockItems.map((it) => [it.id, it]));
  const moves = new Set(STATE.stockMovements.map((m) => m.id));
  const missingItems = [], missingMoves = [];
  (STATE.deliveries || []).forEach((d) => {
    if (!(d.createdAt >= STOCK_HEALTH_FROM)) return;
    (d.rows || []).forEach((r) => {
      if (!r.itemId || !r.name) return;
      if (!items.has(r.itemId) && !missingItems.some((x) => x.id === r.itemId)) missingItems.push({ id: r.itemId, name: String(r.name).trim(), store: d.store || "dukani" });
      if (r.movementId && !moves.has(r.movementId) && Number(r.qty) > 0) missingMoves.push({ d, r });
    });
  });
  const groups = {};
  STATE.stockItems.forEach((it) => { const k = (it.store || "dukani") + "|" + normName(it.name); (groups[k] = groups[k] || []).push(it); });
  const dups = Object.values(groups).filter((g) => g.length > 1);
  const spaced = STATE.stockItems.filter((it) => it.name !== String(it.name || "").trim().replace(/\s+/g, " "));
  const noProduct = STATE.stockItems.filter((it) => !productByName(it.name));
  const total = missingItems.length + missingMoves.length + dups.length + spaced.length + noProduct.length;
  return { missingItems, missingMoves, dups, spaced, noProduct, total };
}
function repairStock() {
  const h = stockHealth();
  if (!h.total) { UI.healthMsg = { ok: true, text: "✅ Stock iko sawa — hakuna cha kurekebisha." }; return rerender(); }
  // a) rudisha bidhaa na idadi za mzigo uliopokelewa zilizofutika
  h.missingItems.forEach((x) => STATE.stockItems.push({ id: x.id, name: x.name, category: guessCategory(x.name), lowStockLimit: null, store: x.store }));
  h.missingMoves.forEach(({ d, r }) => STATE.stockMovements.push({ id: r.movementId, itemId: r.itemId, type: "in", qty: Number(r.qty), supplier: d.supplier, date: d.date, price: r.price != null ? r.price : null, deliveryId: d.id, restored: true }));
  // b) safisha majina (nafasi za ziada)
  STATE.stockItems = STATE.stockItems.map((it) => { const n = String(it.name || "").trim().replace(/\s+/g, " "); return n !== it.name ? { ...it, name: n } : it; });
  // c) unganisha bidhaa zilizojirudia: zote zinaelekezwa kwenye moja (stock inajumlishwa)
  let merged = 0;
  const groups = {};
  STATE.stockItems.forEach((it) => { const k = (it.store || "dukani") + "|" + normName(it.name); (groups[k] = groups[k] || []).push(it); });
  Object.values(groups).filter((g) => g.length > 1).forEach((g) => {
    const cnt = (id) => STATE.stockMovements.filter((m) => m.itemId === id).length;
    const keep = g.slice().sort((a, b) => cnt(b.id) - cnt(a.id))[0];
    const drop = new Set(g.filter((x) => x.id !== keep.id).map((x) => x.id));
    const lim = g.map((x) => x.lowStockLimit).filter((v) => v != null && v !== "");
    STATE.stockMovements = STATE.stockMovements.map((m) => (drop.has(m.itemId) ? { ...m, itemId: keep.id } : m));
    STATE.sales = STATE.sales.map((x) => (drop.has(x.itemId) ? { ...x, itemId: keep.id } : x));
    STATE.deliveries = STATE.deliveries.map((d) => (d.rows || []).some((r) => drop.has(r.itemId)) ? { ...d, rows: d.rows.map((r) => (drop.has(r.itemId) ? { ...r, itemId: keep.id } : r)) } : d);
    STATE.stockItems = STATE.stockItems.filter((x) => !drop.has(x.id)).map((x) => (x.id === keep.id && (keep.lowStockLimit == null || keep.lowStockLimit === "") && lim.length ? { ...x, lowStockLimit: lim[0] } : x));
    merged += drop.size;
  });
  // d) kila bidhaa ya stock iwe kwenye Products (bei inapatikana Sales/POS)
  let added = 0;
  STATE.stockItems.forEach((it) => { if (!productByName(it.name)) { STATE.products.push({ id: uid(), name: it.name, price: 0, buyPrice: it.buyPrice != null ? it.buyPrice : undefined }); added++; } });
  invalidateStock();
  saveStockItems(); saveStockMovements(); saveProducts(); saveSales(); saveDeliveries();
  UI.healthMsg = { ok: true, text: `✅ Imerekebishwa: bidhaa ${h.missingItems.length} na idadi ${h.missingMoves.length} za mzigo zimerudishwa · ${merged} zilizojirudia zimeunganishwa · majina ${h.spaced.length} yamesafishwa · ${added} zimeongezwa Products.` };
  rerender();
}
function stockHealthPanel() {
  const h = stockHealth();
  const msg = UI.healthMsg ? `<p class="settings-msg ${UI.healthMsg.ok ? "ok" : "err"}">${esc(UI.healthMsg.text)}</p>` : "";
  if (!h.total) return msg;
  const li = [];
  if (h.missingItems.length) li.push(`📦 Bidhaa ${h.missingItems.length} zilipokelewa lakini zimepotea kwenye stock: ${h.missingItems.slice(0, 6).map((x) => esc(x.name)).join(", ")}${h.missingItems.length > 6 ? "…" : ""}`);
  if (h.missingMoves.length) li.push(`🔢 Idadi ${h.missingMoves.length} za mzigo uliopokelewa hazipo kwenye stock: ${h.missingMoves.slice(0, 6).map((x) => esc(x.r.name) + " " + x.r.qty).join(", ")}${h.missingMoves.length > 6 ? "…" : ""}`);
  if (h.dups.length) li.push(`👯 Bidhaa ${h.dups.length} zimejirudia kwa jina moja (stock imegawanyika): ${h.dups.slice(0, 6).map((g) => esc(g[0].name)).join(", ")}`);
  if (h.spaced.length) li.push(`✏️ Majina ${h.spaced.length} yana nafasi za ziada`);
  if (h.noProduct.length) {
    const trashed = new Set(STATE.products.filter((p) => p.deleted).map((p) => normName(p.name)));
    const rows = h.noProduct.slice().sort((a, b) => a.name.localeCompare(b.name)).map((it) => `<li style="margin:2px 0"><b>${esc(it.name)}</b> <span style="color:#8290a4">· ${(it.store || "dukani") === "godown" ? "🏭 Godown" : "🏪 Dukani"} · stock ${qtyOf(it.id)}${trashed.has(normName(it.name)) ? " · 🗑️ iko kwenye Trash ya Products" : ""}</span></li>`).join("");
    li.push(`🏷️ Bidhaa ${h.noProduct.length} za stock hazipo kwenye Products (hazina bei ya kuuza) <details open style="margin-top:4px"><summary style="cursor:pointer;font-weight:700">👀 Ziangalie hapa</summary><ol style="margin:4px 0 0;padding-left:18px">${rows}</ol><div style="font-size:11.5px;color:#6b7280;margin-top:4px">Ukibonyeza "Rekebisha sasa" zitaongezwa kwenye Products (bei ya kununua inabaki). Kisha nenda Products uweke <b>bei ya kuuza</b> ya kila moja.</div></details>`);
  }
  return `<div class="panel" style="margin-top:12px;border:2px solid #f59e0b">
    <h3 style="margin:0 0 6px">🩺 Ukaguzi wa stock — matatizo ${h.total}</h3>
    <ul style="font-size:12.5px;margin:0 0 10px;padding-left:18px">${li.map((x) => `<li>${x}</li>`).join("")}</ul>
    <button class="btn btn-primary" onclick="if(confirm('Rekebisha stock sasa? Mzigo uliopotea utarudishwa na bidhaa zilizojirudia zitaunganishwa.'))repairStock()">🛠️ Rekebisha sasa</button>
    ${msg}</div>`;
}
/* 📁 v85 — Low Stock na Zero Stock kama FAILI: imefungwa mwanzoni; ukifungua, bidhaa zimepangwa
   kwenye folda za makundi (Sinoray, Kinglion…), pamoja na kutafuta. */
function stockAlertFolder(kind, store, items, label) {
  if (!items.length) return "";
  const zero = kind === "zero";
  const k = kind + store;
  UI.saf = UI.saf || {}; const st = UI.saf[k] || (UI.saf[k] = { open: false, q: "", cats: {} });
  const color = zero ? "var(--rust)" : "#b8862f", bg = zero ? "#ffe0e3" : "#fff7e6";
  const words = st.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = items.filter((it) => words.every((w) => it.name.toLowerCase().includes(w)));
  const groups = {};
  shown.forEach((it) => { (groups[it.category || "Other"] = groups[it.category || "Other"] || []).push(it); });
  const cats = Object.keys(groups).sort();
  return `<div class="reminder-bar" style="background:${bg};border-color:${color};padding:0;overflow:hidden">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;cursor:pointer" onclick="UI.saf['${k}'].open=!UI.saf['${k}'].open;rerender();">
      <div class="reminder-title" style="color:${color};margin:0">📁 ${zero ? "⛔ Zero Stock" : "⚠️ Low Stock"} — ${label} (${items.length})</div>
      <span style="color:${color};font-weight:700">${st.open ? "▲ Funga" : "▼ Fungua"}</span>
    </div>
    ${st.open ? `<div style="padding:0 10px 10px">
      <input id="saf-q-${k}" type="search" autocomplete="off" class="field field-sm" style="max-width:280px;margin-bottom:8px" placeholder="🔍 Tafuta ndani ya faili hili…" value="${esc(st.q)}" oninput="UI.saf['${k}'].q=this.value;softRerender();">
      ${cats.length ? cats.map((c) => {
        const list = groups[c].sort((a, b) => a.name.localeCompare(b.name));
        const open = words.length > 0 || !!st.cats[c];
        return `<div style="border:1px solid rgba(0,0,0,.08);background:#fff;border-radius:8px;margin-bottom:6px;overflow:hidden">
          <button class="history-toggle" style="width:100%;justify-content:space-between;padding:8px 10px;margin:0" onclick="UI.saf['${k}'].cats['${esc(c)}']=${open ? "false" : "true"};rerender();">
            <span>📂 ${esc(c)} (${list.length})</span><span>${open ? "▲" : "▼"}</span></button>
          ${open ? `<div class="reminder-group" style="padding:8px">${list.map((it) => `<span class="reminder-chip overdue" style="cursor:pointer" title="Historia ya bidhaa" onclick="openItemHistory('${it.id}')">${esc(it.name)}${zero ? "" : ` — ${qtyOf(it.id)} left`}</span>`).join("")}</div>` : ""}
        </div>`;
      }).join("") : `<p class="empty-note">Hakuna bidhaa inayolingana na "${esc(st.q)}".</p>`}
    </div>` : ""}
  </div>`;
}
function renderMainStorePage(store) {
  const label = store === "godown" ? "Godown" : "Dukani";
  const receiveOpen = UI.stockForm !== null && UI.stockForm.store === store;
  const dispatchOpen = UI.dispatchForm !== null && UI.dispatchForm.store === store;
  const items = storeItems(store);
  const lowItems = items.filter((it) => isLowStock(it) && !isZeroStock(it));
  const zeroItems = items.filter((it) => isZeroStock(it));
  return `
  ${store === "godown" ? "" : renderAuditButton()}
  ${store === "godown" ? "" : stockHealthPanel()}
  ${stockAlertFolder("low", store, lowItems, label)}
  ${stockAlertFolder("zero", store, zeroItems, label)}

  <div class="panel">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:${receiveOpen ? "0" : "10px"};flex-wrap:wrap;gap:8px">
      <h3 style="margin:0">📥 Pokea Mzigo — ${label}</h3>
      ${!receiveOpen ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-sm btn-primary" onclick="startReceiveStock('${store}')">📥 Pokea Mzigo (from Supplier)</button>
        <button class="btn btn-sm btn-ghost" onclick="seedAllProducts('${store}')">🌱 Stock All Products (100 each)</button>
      </div>` : ""}
    </div>
    ${receiveOpen ? renderReceiveForm() : ""}
  </div>

  ${renderDeliveriesPanel(store)}
  ${renderPosSalesPanel(store)}

  ${store === "godown" ? `
  <div class="panel" style="margin-top:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:${dispatchOpen ? "0" : "10px"}">
      <h3 style="margin:0">📤 Dispatch Stock — Godown</h3>
      ${!dispatchOpen ? `<button class="btn btn-sm btn-primary" onclick="startDispatchStock('godown')">📤 Dispatch Stock</button>` : ""}
    </div>
    ${dispatchOpen ? renderDispatchForm() : ""}
  </div>` : ""}

  <div class="panel" style="margin-top:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px"><h3 style="margin:0">Current Stock — ${label}</h3>
      <button class="btn btn-sm btn-primary photo-fab" style="background:#14a37f" onclick="openPhotoTaker('')">📷 Piga picha ya bidhaa</button></div>
    <input id="stock-search-input-${store}" class="field field-sm" style="max-width:280px;margin-bottom:12px" placeholder="🔍 Search item..." value="${esc(UI.stockSearch || "")}" oninput="UI.stockSearch=this.value;softRerender();">
    <div id="stock-np-${store}">${searchProdNote(UI.stockSearch)}</div>
    ${renderRecentReceived(store)}
    ${items.length === 0 ? `<p class="empty-note">No stock items yet. Receive your first delivery to get started.</p>` : renderStockByCategory(store)}
  </div>

  ${renderReceivedPage(store)}

  ${store === "godown" ? `
  <div class="panel" style="margin-top:16px">
    <h3>📤 All Dispatched — Godown (${storeMovements(store).filter((m) => m.type === "out").length})</h3>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap">
      <input id="dispatch-search-input-${store}" class="field field-sm" style="max-width:220px" placeholder="🔍 Search item..." value="${esc(UI.dispatchSearch || "")}" oninput="UI.dispatchSearch=this.value;softRerender();">
      <label style="font-size:12px;color:#6b7280">📅 Date:</label>
      <input class="field field-sm" style="width:auto" type="date" value="${esc(UI.dispatchDateFilter || "")}" onchange="UI.dispatchDateFilter=this.value;rerender();">
      ${UI.dispatchDateFilter ? `<button class="btn btn-ghost btn-sm" onclick="UI.dispatchDateFilter='';rerender();">Clear</button>` : ""}
    </div>
    ${searchProdNote(UI.dispatchSearch, storeMovements(store).filter((m) => m.type === "out").map((m) => m.destination))}
    ${renderMovementsByMonth(storeMovements(store).filter((m) => m.type === "out" && (!UI.dispatchDateFilter || m.date === UI.dispatchDateFilter)), UI.dispatchSearch, "openDispatchMonths" + store)}
  </div>` : ""}`;
}


/* ---------- 📥 MZIGO ULIOPOKELEWA — Dukani, Godown au zote kwa pamoja ----------
   Inaonyesha kila stock iliyoingia (type "in") — kwa siku au kwa bidhaa, na Print / PDF.
   Uhamisho wa Godown → Dukani si mzigo mpya: unafichwa ukiangalia "Zote" ili usihesabiwe mara mbili. */
const rcvNum = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const rcvDay = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
function rcvState() {
  return UI.rcv || (UI.rcv = { store: "all", from: "", to: "", q: "", transfers: false, view: "day", open: {}, sel: {} });
}
function rcvRange(kind) {
  const f = rcvState(), t = todayStr();
  if (kind === "today") { f.from = t; f.to = t; }
  else if (kind === "week") { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); f.from = rcvDay(d); f.to = t; }
  else if (kind === "month") { f.from = t.slice(0, 8) + "01"; f.to = t; }
  else { f.from = ""; f.to = ""; }
  rerender();
}
function rcvRows() {
  const f = rcvState(), q = (f.q || "").trim().toLowerCase();
  const rows = [];
  for (const m of STATE.stockMovements) {
    if (m.type !== "in" || m.hidden) continue;
    const it = itemById(m.itemId); if (!it) continue;
    const store = it.store || "dukani";
    if (f.store !== "all" && store !== f.store) continue;
    const isTransfer = /^(godown|dukani) transfer$/i.test(m.supplier || "");
    if (isTransfer && !f.transfers) continue;
    if (f.from && m.date < f.from) continue;
    if (f.to && m.date > f.to) continue;
    if (q && !it.name.toLowerCase().includes(q) && !String(m.supplier || "").toLowerCase().includes(q)) continue;
    const price = m.price != null && m.price !== "" ? Number(m.price) : null;
    rows.push({ id: m.id, itemId: it.id, date: m.date, name: it.name, store, supplier: isTransfer ? (/^dukani/i.test(m.supplier) ? "Kutoka Dukani" : "Kutoka Godown") : (m.supplier || "—"), qty: Number(m.qty) || 0, price, total: price != null ? price * (Number(m.qty) || 0) : null });
  }
  return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name)));
}
function rcvByItem(rows) {
  const map = {};
  rows.forEach((r) => {
    const k = r.name.toLowerCase();
    const x = map[k] || (map[k] = { name: r.name, dukani: 0, godown: 0, qty: 0, value: 0, times: 0, last: "" });
    x[r.store] = (x[r.store] || 0) + r.qty; x.qty += r.qty; x.value += r.total || 0; x.times++; if (r.date > x.last) x.last = r.date;
  });
  return Object.values(map).sort((a, b) => a.name.localeCompare(b.name));
}
const RCV_STORE = { dukani: "Dukani", godown: "Godown" };
function rcvTitle() {
  const f = rcvState();
  const where = f.store === "all" ? "Dukani + Godown" : RCV_STORE[f.store];
  const when = f.from || f.to ? (f.from || "mwanzo") + " hadi " + (f.to || todayStr()) : "Tarehe zote";
  return { where, when };
}
function renderReceivedPage(embedStore) {
  if (!UI.mizigoUnlocked) return embedStore ? "" : guardMizigo("Mzigo Uliopokelewa", () => "");
  const f = rcvState();
  // ndani ya Dukani / Godown: kila ukiingia ukurasa, inaanza na stoo ya ukurasa huo
  if (embedStore && f.page !== embedStore) { f.page = embedStore; f.store = embedStore; f.sel = {}; }
  const rows = rcvRows();
  const qty = rows.reduce((a, r) => a + r.qty, 0);
  const value = rows.reduce((a, r) => a + (r.total || 0), 0);
  const items = new Set(rows.map((r) => r.name.toLowerCase())).size;
  const dQty = rows.filter((r) => r.store === "dukani").reduce((a, r) => a + r.qty, 0);
  const gQty = rows.filter((r) => r.store === "godown").reduce((a, r) => a + r.qty, 0);
  const tab = (id, label) => `<button class="btn btn-sm ${f.store === id ? "btn-primary" : "btn-ghost"}" onclick="rcvState().store='${id}';rerender();">${label}</button>`;
  const vtab = (id, label) => `<button class="btn btn-sm ${f.view === id ? "btn-primary" : "btn-ghost"}" onclick="rcvState().view='${id}';rerender();">${label}</button>`;
  const { where, when } = rcvTitle();
  const shown = new Set(rows.map((r) => String(r.id)));
  Object.keys(f.sel).forEach((k) => { if (!shown.has(k)) delete f.sel[k]; });
  const selN = Object.keys(f.sel).length;
  return `
  ${embedStore ? `<div class="panel no-print" style="margin-top:16px;border-top:3px solid #c9a24a"><h3 style="margin:0 0 10px">📥 Mzigo Uliopokelewa — ${esc(where)} (${rows.length})</h3>` : `<div class="panel no-print">`}
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
      <b style="font-size:13px">Stoo:</b> ${tab("all", "🏪🏭 Zote kwa pamoja")} ${tab("dukani", "🏪 Dukani")} ${tab("godown", "🏭 Godown")}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
      <b style="font-size:13px">Tarehe:</b>
      <button class="btn btn-sm btn-ghost" onclick="rcvRange('today')">Leo</button>
      <button class="btn btn-sm btn-ghost" onclick="rcvRange('week')">Wiki hii</button>
      <button class="btn btn-sm btn-ghost" onclick="rcvRange('month')">Mwezi huu</button>
      <button class="btn btn-sm btn-ghost" onclick="rcvRange('all')">Zote</button>
      <label style="font-size:12px;color:#6b7280">Kuanzia</label>
      <input class="field field-sm" style="width:auto" type="date" value="${esc(f.from)}" onchange="rcvState().from=this.value;rerender();">
      <label style="font-size:12px;color:#6b7280">Mpaka</label>
      <input class="field field-sm" style="width:auto" type="date" value="${esc(f.to)}" onchange="rcvState().to=this.value;rerender();">
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <input id="rcv-search" class="field field-sm" style="max-width:240px" placeholder="🔍 Tafuta bidhaa au supplier..." value="${esc(f.q)}" oninput="rcvState().q=this.value;softRerender();">
      <label style="font-size:12px;display:flex;gap:4px;align-items:center"><input type="checkbox" ${f.transfers ? "checked" : ""} onchange="rcvState().transfers=this.checked;rerender();"> Onyesha uhamisho kati ya Dukani na Godown</label>
      <span style="flex:1"></span>
      ${vtab("day", "📅 Kwa siku")} ${vtab("item", "📦 Kwa bidhaa")}
      <div style="flex-basis:100%">${searchProdNote(f.q, (STATE.deliveries || []).map((d) => d.supplier).concat(STATE.stockMovements.filter((m) => m.type === "in").map((m) => m.supplier)))}</div>
      <button class="btn btn-sm btn-primary" ${rows.length ? "" : "disabled"} onclick="printReceived()">🖨️ Print</button>
      <button class="btn btn-sm btn-primary" ${rows.length ? "" : "disabled"} onclick="pdfReceived()">📄 PDF</button>
    </div>
    ${rows.length ? `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px;padding-top:10px;border-top:1px dashed var(--line)">
      <b style="font-size:13px">🗑️ Futa:</b>
      <button class="btn btn-sm btn-ghost" onclick="rcvSelectAll(true)">☑️ Chagua zote (${rows.length})</button>
      ${selN ? `<button class="btn btn-sm btn-ghost" onclick="rcvSelectAll(false)">Ondoa chaguo</button>` : ""}
      <button class="btn btn-sm" style="background:var(--rust);color:#fff" ${selN ? "" : "disabled"} onclick="rcvDeleteSelected()">🗑️ Futa zilizochaguliwa (${selN})</button>
      <span style="font-size:11.5px;color:#6b7280">Inafuta kumbukumbu tu — idadi ya stock Dukani na Godown haibadiliki.</span>
    </div>` : ""}
  </div>

  <div class="cards no-print" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));margin-top:14px">
    ${statCard("Idadi iliyopokelewa", rcvNum(qty), where, "blue")}
    ${f.store === "all" ? statCard("Dukani / Godown", rcvNum(dQty) + " / " + rcvNum(gQty), "idadi kwa kila stoo", "purple") : ""}
    ${statCard("Bidhaa tofauti", rcvNum(items), rows.length + " mara za kupokea", "green")}
    ${statCard("Thamani (bei ya kununua)", fmt(value), "pale bei iliwekwa", "orange")}
  </div>

  <div class="panel" style="margin-top:14px" id="received-print">
    <div class="print-only-head" style="text-align:center;margin-bottom:8px">
      <h3 style="margin:0">MZIGO ULIOPOKELEWA — ${esc(where)}</h3>
      <div style="font-size:12px;color:#6b7280">${esc(when)}${f.q ? " · Utafutaji: " + esc(f.q) : ""}</div>
    </div>
    ${!rows.length ? `<p class="empty-note">Hakuna mzigo uliopokelewa kwa machaguo haya.</p>` : f.view === "item" ? rcvItemTable(rows, f) : rcvDayTables(rows, f)}
    ${rows.length ? `<div style="display:flex;justify-content:flex-end;gap:18px;font-weight:700;margin-top:10px;font-size:13px"><span>Jumla idadi: ${rcvNum(qty)}</span><span>Jumla thamani: ${fmt(value)}</span></div>` : ""}
  </div>`;
}
function rcvEditRow(r, cols) {
  const m = STATE.stockMovements.find((x) => x.id === r.id) || {};
  return `<tr class="no-print"><td colspan="${cols}">
    <div class="entry-form" style="margin:6px 0">
      <b style="font-size:12.5px">✏️ ${esc(r.name)}</b>
      <input id="em-qty-${m.id}" class="field field-sm" type="text" inputmode="numeric" placeholder="Idadi" value="${m.qty}" oninput="this.value=sanitizeNum(this.value)">
      <input id="em-supplier-${m.id}" class="field field-sm" placeholder="Supplier" value="${esc(m.supplier || "")}">
      <input id="em-price-${m.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Bei ya kununua" value="${m.price != null ? m.price : ""}" oninput="this.value=sanitizeNum(this.value)">
      <input id="em-date-${m.id}" class="field field-sm" type="date" value="${m.date}">
      <div class="form-actions">
        <button class="btn btn-ghost btn-sm" onclick="UI.editingMovementId=null;rerender();">Ghairi</button>
        <button class="btn btn-primary btn-sm" onclick="saveMovementEdit('${m.id}')">Hifadhi</button>
      </div>
    </div>
  </td></tr>`;
}
function rcvItemTable(rows, f) {
  const list = rcvByItem(rows), both = f.store === "all";
  return `<table class="recent-table"><thead><tr><th class="no-print" style="width:28px"></th><th>Bidhaa</th>${both ? "<th style='text-align:right'>Dukani</th><th style='text-align:right'>Godown</th>" : ""}<th style="text-align:right">Jumla idadi</th><th style="text-align:right">Mara</th><th>Mara ya mwisho</th><th style="text-align:right">Thamani</th></tr></thead><tbody>
    ${list.map((x) => { const ids = rows.filter((r) => r.name.toLowerCase() === x.name.toLowerCase()).map((r) => r.id); return `<tr><td class="no-print"><input type="checkbox" ${ids.every((id) => f.sel[id]) ? "checked" : ""} onchange="rcvToggleMany('${ids.join(",")}',this.checked)"></td><td>${esc(x.name)}</td>${both ? `<td style="text-align:right">${rcvNum(x.dukani)}</td><td style="text-align:right">${rcvNum(x.godown)}</td>` : ""}<td style="text-align:right"><b>${rcvNum(x.qty)}</b></td><td style="text-align:right">${x.times}</td><td>${x.last}</td><td style="text-align:right">${x.value ? fmt(x.value) : "—"}</td></tr>`; }).join("")}
  </tbody></table>`;
}
function rcvDayBody(d, list, open, both, f) {
  return `      <div class="rcv-day ${open ? "" : "rcv-closed"}" style="${open ? "" : "display:none"}">
        <div class="print-day-label" style="font-weight:700;font-size:12.5px;padding:6px 10px">${d}</div>
        <table class="recent-table"><thead><tr><th class="no-print" style="width:28px"><input type="checkbox" title="Chagua siku nzima" ${list.every((r) => f.sel[r.id]) ? "checked" : ""} onchange="rcvSelectDay('${d}',this.checked)"></th><th>Bidhaa</th>${both ? "<th>Stoo</th>" : ""}<th>Supplier</th><th style="text-align:right">Idadi</th><th style="text-align:right">Bei</th><th style="text-align:right">Jumla</th><th class="no-print"></th></tr></thead><tbody>
        ${list.map((r) => UI.editingMovementId === r.id ? rcvEditRow(r, both ? 8 : 7) : `<tr><td class="no-print"><input type="checkbox" ${f.sel[r.id] ? "checked" : ""} onchange="rcvToggle('${r.id}',this.checked)"></td><td>${esc(r.name)} <button class="icon-btn no-print" title="Historia ya bidhaa" style="font-size:12px" onclick="openItemHistory('${r.itemId}')">📜</button></td>${both ? `<td>${RCV_STORE[r.store]}</td>` : ""}<td>${esc(r.supplier)}</td><td style="text-align:right">${rcvNum(r.qty)}</td><td style="text-align:right">${r.price != null ? fmt(r.price) : "—"}</td><td style="text-align:right">${r.total != null ? fmt(r.total) : "—"}</td><td class="no-print" style="white-space:nowrap"><button class="icon-btn" style="color:#1677ff" title="Rekebisha" onclick="fungua('editingMovementId','${r.id}')">✏️</button><button class="icon-btn" title="Futa kumbukumbu" onclick="deleteMovement('${r.id}')">🗑️</button></td></tr>`).join("")}
        </tbody></table>
      </div>`;
}
function rcvDayTables(rows, f) {
  const days = {};
  rows.forEach((r) => (days[r.date] = days[r.date] || []).push(r));
  const both = f.store === "all";
  return Object.keys(days).sort((a, b) => (a < b ? 1 : -1)).map((d, i) => {
    const list = days[d];
    const open = f.open[d] != null ? f.open[d] : i < 3;
    const dq = list.reduce((a, r) => a + r.qty, 0), dv = list.reduce((a, r) => a + (r.total || 0), 0);
    return `<div style="border:1px solid var(--line);border-radius:8px;margin-bottom:8px;overflow:hidden">
      <button class="history-toggle no-print" style="width:100%;justify-content:space-between;padding:10px 12px;margin:0" onclick="rcvState().open['${d}']=!${open};rerender();">
        <span>📅 ${d} — ${list.length} bidhaa · ${rcvNum(dq)} pcs${dv ? " · " + fmt(dv) : ""}</span><span>${open ? "▲" : "▼"}</span></button>
      ${!open && !UI.rcvPrintAll ? "" : rcvDayBody(d, list, open, both, f)}
    </div>`;
  }).join("");
}

function rcvToggle(id, on) { const f = rcvState(); if (on) f.sel[id] = id; else delete f.sel[id]; rerender(); }
function rcvToggleMany(ids, on) { const f = rcvState(); String(ids).split(",").filter(Boolean).forEach((id) => { if (on) f.sel[id] = id; else delete f.sel[id]; }); rerender(); }
function rcvSelectDay(d, on) { rcvToggleMany(rcvRows().filter((r) => r.date === d).map((r) => r.id).join(","), on); }
function rcvSelectAll(on) { const f = rcvState(); f.sel = {}; if (on) rcvRows().forEach((r) => (f.sel[r.id] = r.id)); rerender(); }
function rcvDeleteSelected() {
  const f = rcvState();
  const rows = rcvRows().filter((r) => f.sel[r.id]);
  if (!rows.length) return;
  const d = rows.filter((r) => r.store === "dukani").length, g = rows.length - d;
  const v = prompt(`FUTA kumbukumbu ${rows.length} za mzigo uliopokelewa?\n(Dukani: ${d} · Godown: ${g})\n\nStock HAIBADILIKI — idadi inabaki kama ilivyo sasa.\nKumbukumbu hizi hazitaonekana tena kwenye orodha.\n\nAndika FUTA kuthibitisha:`);
  if (v == null || v.trim().toUpperCase() !== "FUTA") return;
  const ids = new Set(rows.map((r) => String(r.id)));
  STATE.stockMovements = STATE.stockMovements.map((m) => (ids.has(String(m.id)) ? { ...m, hidden: true } : m));
  saveStockMovements();
  f.sel = {};
  UI.toastMsg = "✅ Zimefutwa " + rows.length + " — stock haijabadilika.";
  rerender();
}
function printReceived() {
  if (!UI.rcvPrintAll) { UI.rcvPrintAll = true; render(); setTimeout(printReceived, 50); return; }   // siku zilizofungwa zinachorwa kwa ajili ya print tu
  const el = document.getElementById("received-print");
  if (!el) return;
  // siku zilizofungwa nazo zichapishwe
  const closed = [...el.querySelectorAll(".rcv-closed")]; closed.forEach((x) => (x.style.display = ""));
  el.classList.add("receipt-print");
  const done = () => { if (!UI.rcvPrintAll) return; el.classList.remove("receipt-print"); window.removeEventListener("afterprint", done); UI.rcvPrintAll = false; rerender(); };
  window.addEventListener("afterprint", done);
  window.print();
  setTimeout(done, 60000);
}
async function pdfReceived() {
  const rows = rcvRows(); if (!rows.length) return;
  try {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
  } catch (e) { alert("Imeshindikana kupakua PDF — angalia internet kisha jaribu tena."); return; }
  const f = rcvState(), both = f.store === "all";
  const { where, when } = rcvTitle();
  const tz = (n) => Math.round(n).toLocaleString("en-US");
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  doc.setFontSize(15); doc.setFont(undefined, "bold"); doc.text("E.E.MSANGO COMPANY LIMITED", 105, 16, { align: "center" });
  doc.setFontSize(12); doc.text("MZIGO ULIOPOKELEWA — " + where, 105, 24, { align: "center" }); doc.setFont(undefined, "normal");
  doc.setFontSize(9.5); doc.text(when + (f.q ? "  ·  Utafutaji: " + f.q : ""), 105, 30, { align: "center" });
  let head, body;
  if (f.view === "item") {
    head = [["Bidhaa"].concat(both ? ["Dukani", "Godown"] : [], ["Jumla", "Mara", "Mwisho", "Thamani"])];
    body = rcvByItem(rows).map((x) => [x.name].concat(both ? [tz(x.dukani), tz(x.godown)] : [], [tz(x.qty), x.times, x.last, x.value ? tz(x.value) : "-"]));
  } else {
    head = [["Tarehe", "Bidhaa"].concat(both ? ["Stoo"] : [], ["Supplier", "Idadi", "Bei", "Jumla"])];
    body = rows.map((r) => [r.date, r.name].concat(both ? [RCV_STORE[r.store]] : [], [r.supplier, tz(r.qty), r.price != null ? tz(r.price) : "-", r.total != null ? tz(r.total) : "-"]));
  }
  const qty = rows.reduce((a, r) => a + r.qty, 0), value = rows.reduce((a, r) => a + (r.total || 0), 0);
  doc.autoTable({ head, body, startY: 35, styles: { fontSize: 8.5 }, headStyles: { fillColor: [11, 27, 48] } });
  const y = doc.lastAutoTable.finalY + 8;
  doc.setFont(undefined, "bold"); doc.setFontSize(10.5);
  doc.text("Jumla idadi: " + tz(qty) + "     Jumla thamani: TSh " + tz(value), 196, y, { align: "right" });
  doc.save("mzigo-" + (f.store === "all" ? "zote" : f.store) + "-" + (f.from || "mwanzo") + "_" + (f.to || todayStr()) + ".pdf");
}


function seedAllProducts(store) {
  const existingNames = new Set(storeItems(store).map((it) => normName(it.name)));
  let added = 0;
  STATE.products.filter((p) => !p.deleted).forEach((p) => {
    if (existingNames.has(normName(p.name))) return;
    const item = { id: uid(), name: p.name, category: guessCategory(p.name), lowStockLimit: "50", store };
    STATE.stockItems.push(item);
    STATE.stockMovements.push({ id: uid(), itemId: item.id, type: "in", qty: 100, supplier: "", date: todayStr(), price: p.price || null });
    existingNames.add(normName(p.name));
    added++;
  });
  saveStockItems();
  saveStockMovements();
  UI.err = null;
  alert(`Stocked ${added} new product(s) into ${store === "godown" ? "Godown" : "Dukani"} (100 each).`);
  rerender();
}

/* 🆕 Mzigo wa karibuni: bidhaa zilizoingia stoo hii ndani ya siku 3 zilizopita (leo, jana, juzi). */
function recentReceived(store) {
  const d = new Date(); d.setDate(d.getDate() - 2);
  const from = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const byId = new Map(storeItems(store).map((it) => [it.id, it]));
  const out = new Map();
  STATE.stockMovements.forEach((m) => {
    if (m.type !== "in" || m.hidden || !m.date || m.date < from) return;
    const it = byId.get(m.itemId); if (!it) return;
    const r = out.get(it.id) || { item: it, qty: 0, date: "", supplier: "" };
    r.qty += Number(m.qty) || 0;
    if (m.date >= r.date) { r.date = m.date; r.supplier = m.supplier || r.supplier; }
    out.set(it.id, r);
  });
  return [...out.values()].sort((a, b) => (a.date === b.date ? ((UI.justReceived || {})[b.item.id] || 0) - ((UI.justReceived || {})[a.item.id] || 0) : a.date < b.date ? 1 : -1));
}
function renderRecentReceived(store) {
  const list = recentReceived(store);
  if (!list.length) return "";
  const show = UI["recentAll" + store] ? list : list.slice(0, 12);
  const day = (s) => s === todayStr() ? "Leo" : s;
  return `<div style="border:2px solid #10b981;border-radius:10px;padding:10px 12px;margin-bottom:12px;background:rgba(16,185,129,.06)">
    <div style="font-weight:800;font-size:13.5px;margin-bottom:6px">🆕 Mzigo wa karibuni (siku 3 zilizopita) — bidhaa ${list.length}</div>
    <div style="display:flex;flex-direction:column;gap:4px">
      ${show.map((r) => `<button class="btn btn-sm btn-ghost" style="display:flex;justify-content:space-between;gap:8px;text-align:left;width:100%" onclick="UI.stockSearch=${esc(JSON.stringify(r.item.name))};rerender();">
        <span><b>${esc(r.item.name)}</b> <span style="color:#10b981;font-weight:800">+${r.qty}</span></span>
        <span style="font-size:11px;color:#8290a4">📁 ${esc(r.item.category || "")} · ${esc(day(r.date))} · sasa ${qtyOf(r.item.id)}</span>
      </button>`).join("")}
    </div>
    ${list.length > 12 ? `<button class="history-toggle" onclick="UI.recentAll${store}=!UI.recentAll${store};rerender();">${UI["recentAll" + store] ? "Onyesha chache ▲" : `Onyesha zote ${list.length} ▼`}</button>` : ""}
  </div>`;
}
function renderStockByCategory(store) {
  const search = (UI.stockSearch || "").trim().toLowerCase();
  const items = storeItems(store).filter((it) => !search || it.name.toLowerCase().includes(search));
  const groups = {};
  items.forEach((it) => { (groups[it.category] = groups[it.category] || []).push(it); });
  const cats = Object.keys(groups).sort();
  if (cats.length === 0) return `<p class="empty-note">No items match "${esc(UI.stockSearch)}".</p>`;
  const forceOpen = !!search;
  const recentIds = new Set(recentReceived(store).map((r) => r.item.id));
  const openKey = "openStockCategories" + store;
  if (!UI[openKey]) UI[openKey] = {};
  return cats.map((cat) => {
    const list = groups[cat].sort((a, b) => a.name.localeCompare(b.name));
    const isOpen = forceOpen || UI[openKey][cat] || (UI[openKey][cat] === undefined && list.some((it) => recentIds.has(it.id)));
    return `
    <div style="border:1px solid var(--line);border-radius:8px;margin-bottom:8px;overflow:hidden">
      <button class="history-toggle" style="width:100%;justify-content:space-between;padding:10px 12px;margin:0" onclick="UI.${openKey}['${cat}']=${isOpen ? "false" : "true"};rerender();">
        <span>📁 ${esc(cat)} (${list.length})</span>
        <span>${isOpen ? "▲" : "▼"}</span>
      </button>
      ${isOpen ? `
      <div class="tile-grid" style="padding:8px">
          ${list.map((it) => `
            <div class="tile-card" ${recentIds.has(it.id) ? `style="outline:3px solid #10b981;outline-offset:-1px;box-shadow:0 0 0 4px rgba(16,185,129,.18)"` : ""}>
              ${photoBox(it.name)}
              <div class="tc-body">
              <div class="tc-name">${recentIds.has(it.id) ? `<span style="font-size:10px;font-weight:800;background:#10b981;color:#fff;border-radius:6px;padding:1px 6px;margin-right:4px">🆕 MPYA</span>` : ""}${esc(it.name)}</div>
              <div class="tc-row">
                ${UI.editingCategoryId === it.id ? `
                  <select id="cat-${it.id}" class="field field-sm" style="width:auto;display:inline-block">
                    ${STOCK_CATEGORIES.map((c) => `<option value="${c}" ${it.category === c ? "selected" : ""}>${c}</option>`).join("")}
                  </select>
                  <button class="btn btn-sm btn-primary" onclick="saveCategory('${it.id}')">Save</button>
                ` : `
                  <span class="badge pending">${esc(it.category)}</span> <button class="icon-btn" style="color:#1677ff" onclick="fungua('editingCategoryId','${it.id}')">✏️</button>
                `}
              </div>
              ${UI.editQtyId === it.id ? editQtyBox(it) : ""}<div class="tc-qty" style="${isZeroStock(it) ? "color:#dc2636" : isLowStock(it) ? "color:#b8862f" : ""}">${qtyOf(it.id)} <small>in stock</small> <button class="icon-btn" title="Rekebisha idadi kama umekosea" style="font-size:13px;color:#1677ff" onclick="openEditQty('${it.id}')">✏️</button> <button class="icon-btn" title="Historia — stock imetoka wapi" style="font-size:13px" onclick="openItemHistory('${it.id}')">📜</button>
                ${isZeroStock(it) ? `<span class="badge" style="background:#ffe0e3;color:#dc2636">Zero</span>` : isLowStock(it) ? `<span class="badge pending">Low</span>` : `<span class="badge paid">OK</span>`}</div>
              <div class="tc-sub">Buying: ${buyPriceOf(it) != null ? fmt(buyPriceOf(it)) : "—"}</div>
              <div class="tc-sub">Low limit:
                ${UI.editingLimitId === it.id ? `
                  <input id="limit-${it.id}" class="field field-sm" style="width:64px;display:inline-block" type="text" inputmode="numeric" value="${esc(it.lowStockLimit ?? "")}" oninput="this.value=sanitizeNum(this.value)">
                  <button class="btn btn-sm btn-primary" onclick="saveLimit('${it.id}')">Save</button>
                ` : `
                  ${it.lowStockLimit ?? "—"} <button class="icon-btn" onclick="fungua('editingLimitId','${it.id}')">✏️</button>
                `}
              </div>
              ${quickReceiveBox(it)}
              <button class="btn btn-sm btn-ghost" style="margin-top:6px;width:100%;color:#dc2636;border-color:#fca5a5" title="Futa bidhaa hii mazima" onclick="deleteStockItemFull('${it.id}')">🗑️ Futa</button>
              </div>
            </div>`).join("")}
      </div>` : ""}
    </div>`;
  }).join("");
}

/* 📥 v83 — POKEA PALEPALE: kwenye Current Stock, bidhaa uliyoiona unaipokea hapo hapo.
   Inahifadhiwa kama mzigo wa supplier wa kawaida (submitDelivery) — kwa hiyo inaonekana kila mahali:
   Mizigo ya Suppliers (folda ya tarehe), ripoti ya Mizigo Iliyopokelewa kwa tarehe/bidhaa, stock, bei ya kununua (Products). */
function quickReceiveBox(it) {
  const q = UI.quickRcv;
  if (!q || q.itemId !== it.id) return `<button class="btn btn-sm btn-primary" style="margin-top:6px;width:100%;background:#14a37f" onclick="openQuickReceive('${it.id}')">📥 Pokea hapa</button>`;
  return `<div style="margin-top:6px;border:1px solid #10b981;border-radius:8px;padding:8px;background:#ecfdf5">
    <div style="font-size:11.5px;font-weight:700;color:#065f46;margin-bottom:4px">📥 Pokea: ${esc(it.name)}</div>
    <input id="qr-sup" list="supplier-datalist" class="field field-sm" placeholder="Supplier" value="${esc(q.supplier)}" oninput="UI.quickRcv.supplier=this.value">
    <div style="display:flex;gap:6px">
      <input id="qr-qty" class="field field-sm" type="text" inputmode="numeric" placeholder="Idadi" value="${esc(q.qty)}" oninput="this.value=sanitizeNum(this.value);UI.quickRcv.qty=this.value">
      <input id="qr-price" class="field field-sm" type="text" inputmode="decimal" placeholder="Bei ya kununua" value="${esc(q.price)}" oninput="this.value=sanitizeNum(this.value);UI.quickRcv.price=this.value">
    </div>
    <input id="qr-date" class="field field-sm" type="date" value="${esc(q.date)}" oninput="UI.quickRcv.date=this.value">
    ${q.msg ? `<p class="np-msg" style="font-size:11.5px;margin:2px 0 4px">${esc(q.msg)}</p>` : ""}
    <div style="display:flex;gap:6px">
      <button class="btn btn-sm btn-ghost" style="flex:1" onclick="UI.quickRcv=null;rerender();">Cancel</button>
      <button class="btn btn-sm btn-primary" style="flex:1" onclick="saveQuickReceive()">💾 Hifadhi</button>
    </div>
  </div>`;
}
function openQuickReceive(itemId) {
  const it = STATE.stockItems.find((x) => x.id === itemId); if (!it) return;
  const bp = buyPriceOf(it);
  UI.quickRcv = { itemId, supplier: UI.lastQuickSupplier || "", qty: "", price: bp != null ? String(Math.round(Number(bp))) : "", date: todayStr(), msg: "" };
  rerender();
  setTimeout(() => { const el = document.getElementById(UI.quickRcv.supplier ? "qr-qty" : "qr-sup"); if (el) el.focus(); }, 30);
}
function saveQuickReceive() {
  const q = UI.quickRcv; if (!q) return;
  const it = STATE.stockItems.find((x) => x.id === q.itemId);
  if (!it) { UI.quickRcv = null; return rerender(); }
  q.msg = "";
  if (!q.supplier.trim()) { q.msg = "Andika jina la supplier."; return rerender(); }
  if (!(Number(q.qty) > 0)) { q.msg = "Andika idadi iliyopokelewa."; return rerender(); }
  if (!inProducts(it.name) && !askAddToProducts([{ name: it.name, buyPrice: q.price }])) { q.msg = `⛔ "${it.name}" haipo kwenye Products — umechagua HAPANA.`; return rerender(); }
  const keepForm = UI.stockForm, keepMsg = UI.deliveryMsg, keepSearch = UI.stockSearch;
  UI.stockForm = { store: it.store || "dukani", supplier: q.supplier.trim(), date: q.date || todayStr(), ref: "", note: "Imepokelewa kutoka Current Stock",
    rows: [{ id: uid(), name: it.name, price: q.price, qty: q.qty, category: it.category, limit: "", simOk: true }] };
  const before = (STATE.deliveries || []).length;
  const _rr = window.rerender; window.rerender = () => {};
  try { submitDelivery(false); } finally { window.rerender = _rr; }
  const ok = (STATE.deliveries || []).length > before;
  if (!ok) { q.msg = (UI.deliveryMsg && UI.deliveryMsg.text) || "Haikuhifadhiwa."; }
  UI.stockForm = keepForm; UI.deliveryMsg = keepMsg; UI.stockSearch = keepSearch;
  if (ok) { UI.lastQuickSupplier = q.supplier.trim(); UI.quickRcv = null; }
  rerender();
}

/* 🗑️ v89 — FUTA PALEPALE kwenye Current Stock: inauliza kwanza (Futa au la), kisha inafuta bidhaa MAZIMA —
   Products, Dukani, Godown, stock yake na picha. Mauzo ya zamani yanabaki kama yalivyo. Haiwezi kurudishwa. */
function deleteStockItemFull(itemId) {
  const it = STATE.stockItems.find((x) => x.id === itemId); if (!it) return;
  const key = simKey(it.name);
  const ids = STATE.stockItems.filter((x) => x.id === itemId || (key && simKey(x.name) === key)).map((x) => x.id);
  const idSet = new Set(ids);
  const dQ = STATE.stockItems.filter((x) => idSet.has(x.id) && (x.store || "dukani") !== "godown").reduce((a, x) => a + qtyOf(x.id), 0);
  const gQ = STATE.stockItems.filter((x) => idSet.has(x.id) && x.store === "godown").reduce((a, x) => a + qtyOf(x.id), 0);
  const inProd = STATE.products.some((p) => key && simKey(p.name) === key);
  if (!confirm(`Futa "${it.name}" MAZIMA?\n\nStock iliyopo sasa: Dukani ${dQ} · Godown ${gQ}\n\n✔ Inaondoka: ${inProd ? "Products, " : ""}Dukani, Godown na picha yake\n✔ Mauzo ya zamani yanabaki kama yalivyo\n\nHaiwezi kurudishwa. Bonyeza OK kufuta, au Cancel kuacha.`)) return;
  if (inProd) STATE.products = STATE.products.filter((p) => simKey(p.name) !== key);
  STATE.stockItems = STATE.stockItems.filter((x) => !idSet.has(x.id));
  STATE.stockMovements = STATE.stockMovements.filter((m) => !idSet.has(m.itemId));
  // kumbukumbu za mizigo zinabaki (historia), ila hazielekezi tena kwenye bidhaa iliyofutwa — ukaguzi hautairudisha
  STATE.deliveries = (STATE.deliveries || []).map((d) => (d.rows || []).some((r) => idSet.has(r.itemId)) ? { ...d, rows: d.rows.map((r) => (idSet.has(r.itemId) ? { ...r, itemId: null, movementId: null } : r)) } : d);
  if (UI.quickRcv && idSet.has(UI.quickRcv.itemId)) UI.quickRcv = null;
  if (idSet.has(UI.editQtyId)) UI.editQtyId = null;
  invalidateStock(); invalidateLookups();
  saveAtomic((inProd ? ["products"] : []).concat(["stockItems", "stockMovements", "deliveries"]));
  try { if (photoOf(it.name) && colRef) colRef.doc(imgDocId(it.name)).delete().catch(onSaveError); } catch (e) {}
  eeToast(`✅ "${it.name}" imefutwa mazima.`);
  rerender();
}

/* ✏️ v86 — Rekebisha idadi ya stock (ukikosea). Haibadilishi mizigo wala mauzo: inaandika rekodi ya
   "Marekebisho" (iliyofichwa kwenye ripoti za kupokea/kutoa) yenye tofauti tu, na inaonekana kwenye 📜 Historia. */
function openEditQty(itemId) {
  UI.editQtyId = itemId; UI.editQtyVal = String(qtyOf(itemId)); UI.editQtyNote = ""; UI.editQtyMsg = "";
  rerender();
  setTimeout(() => { const el = document.getElementById("eq-val"); if (el) { el.focus(); el.select(); } }, 30);
}
function editQtyBox(it) {
  const now = qtyOf(it.id), nv = Number(UI.editQtyVal);
  const diff = UI.editQtyVal !== "" && !isNaN(nv) ? nv - now : 0;
  return `<div style="border:1px solid #1677ff;border-radius:8px;padding:8px;background:#eff6ff;margin:4px 0">
    <div style="font-size:11.5px;font-weight:700;color:#1e40af;margin-bottom:4px">✏️ Idadi sahihi ya "${esc(it.name)}" (sasa: ${now})</div>
    <input id="eq-val" class="field field-sm" type="text" inputmode="numeric" placeholder="Idadi sahihi" value="${esc(UI.editQtyVal)}" oninput="this.value=sanitizeNum(this.value);UI.editQtyVal=this.value;const d=document.getElementById('eq-diff');if(d){const v=Number(this.value)-${now};d.textContent=this.value===''?'':(v>0?'+':'')+v+' (tofauti)';}">
    <div id="eq-diff" style="font-size:11px;color:#64748b;margin:-2px 0 4px">${diff ? (diff > 0 ? "+" : "") + diff + " (tofauti)" : ""}</div>
    <input id="eq-note" class="field field-sm" placeholder="Sababu (hiari) — mf. nilihesabu upya" value="${esc(UI.editQtyNote)}" oninput="UI.editQtyNote=this.value">
    ${UI.editQtyMsg ? `<p class="np-msg" style="font-size:11.5px;margin:2px 0 4px">${esc(UI.editQtyMsg)}</p>` : ""}
    <div style="display:flex;gap:6px">
      <button class="btn btn-sm btn-ghost" style="flex:1" onclick="UI.editQtyId=null;rerender();">Cancel</button>
      <button class="btn btn-sm btn-primary" style="flex:1" onclick="saveEditQty()">💾 Hifadhi</button>
    </div></div>`;
}
function saveEditQty() {
  const it = STATE.stockItems.find((x) => x.id === UI.editQtyId);
  if (!it) { UI.editQtyId = null; return rerender(); }
  const v = String(UI.editQtyVal).trim();
  if (v === "" || isNaN(Number(v)) || Number(v) < 0) { UI.editQtyMsg = "Andika idadi sahihi (0 au zaidi)."; return rerender(); }
  const now = qtyOf(it.id), want = Number(v), diff = want - now;
  if (diff === 0) { UI.editQtyId = null; return rerender(); }
  if (!confirm(`Badilisha stock ya "${it.name}" kutoka ${now} kuwa ${want}?`)) return;
  const note = `Marekebisho (reset) ya mkono: ${now} → ${want}${UI.editQtyNote.trim() ? " · " + UI.editQtyNote.trim() : ""}`;
  STATE.stockMovements.push({ id: uid(), itemId: it.id, type: diff > 0 ? "in" : "out", qty: Math.abs(diff), date: todayStr(), hidden: true, note, adj: true, createdAt: Date.now() });
  invalidateStock();
  saveStockMovements();
  UI.editQtyId = null;
  (UI.justReceived || (UI.justReceived = {}))[it.id] = Date.now();
  rerender();
}
function saveCategory(itemId) {
  const val = document.getElementById("cat-" + itemId).value;
  STATE.stockItems = STATE.stockItems.map((it) => (it.id === itemId ? { ...it, category: val } : it));
  saveStockItems();
  UI.editingCategoryId = null;
  rerender();
}

function renderMovementsByMonth(list, search, openKey) {
  const s = (search || "").trim().toLowerCase();
  const filtered = list.filter((m) => {
    if (!s) return true;
    const item = STATE.stockItems.find((it) => it.id === m.itemId);
    return item && item.name.toLowerCase().includes(s);
  });
  if (filtered.length === 0) return `<p class="empty-note">${s ? `No items match "${esc(search)}".` : "Nothing here yet."}</p>`;
  const groups = {};
  filtered.forEach((m) => { const mo = m.date.slice(0, 7); (groups[mo] = groups[mo] || []).push(m); });
  const months = Object.keys(groups).sort((a, b) => (a < b ? 1 : -1));
  const forceOpen = !!s;
  if (!UI[openKey]) UI[openKey] = {};
  return months.map((mo) => {
    const isOpen = forceOpen || UI[openKey][mo];
    return `
    <div style="border:1px solid var(--line);border-radius:8px;margin-bottom:8px;overflow:hidden">
      <button class="history-toggle" style="width:100%;justify-content:space-between;padding:10px 12px;margin:0" onclick="UI.${openKey}['${mo}']=!UI.${openKey}['${mo}'];rerender();">
        <span>📁 ${mo} (${groups[mo].length})</span>
        <span>${isOpen ? "▲" : "▼"}</span>
      </button>
      ${isOpen ? renderMovementsTable(groups[mo]) : ""}
    </div>`;
  }).join("");
}
function renderMovementsTable(list) {
  if (list.length === 0) return `<p class="empty-note">Nothing here yet.</p>`;
  const sorted = [...list].sort((a, b) => {
    const an = (STATE.stockItems.find((it) => it.id === a.itemId) || {}).name || "";
    const bn = (STATE.stockItems.find((it) => it.id === b.itemId) || {}).name || "";
    return an.localeCompare(bn);
  });
  return `
    <table class="recent-table"><tbody>
      ${sorted.map((m) => {
        const item = STATE.stockItems.find((it) => it.id === m.itemId);
        const isEditing = UI.editingMovementId === m.id;
        if (isEditing) {
          return `<tr><td colspan="5">
            <div class="entry-form" style="margin:6px 0">
              <input id="em-qty-${m.id}" class="field field-sm" type="text" inputmode="numeric" placeholder="Qty" value="${m.qty}" oninput="this.value=sanitizeNum(this.value)">
              ${m.type === "in" ? `
                <input id="em-supplier-${m.id}" class="field field-sm" placeholder="From (supplier)" value="${esc(m.supplier || "")}">
                <input id="em-price-${m.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Price" value="${m.price != null ? m.price : ""}" oninput="this.value=sanitizeNum(this.value)">
              ` : `
                <input id="em-dest-${m.id}" class="field field-sm" placeholder="Going to" value="${esc(m.destination || "")}">
                <input id="em-oprice-${m.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Price" value="${m.price != null ? m.price : ""}" oninput="this.value=sanitizeNum(this.value)">
              `}
              <input id="em-date-${m.id}" class="field field-sm" type="date" value="${m.date}">
              <div class="form-actions">
                <button class="btn btn-ghost btn-sm" onclick="UI.editingMovementId=null;rerender();">Cancel</button>
                <button class="btn btn-primary btn-sm" onclick="saveMovementEdit('${m.id}')">Save</button>
              </div>
            </div>
          </td></tr>`;
        }
        return `<tr>
          <td>${item ? esc(item.name) : "—"}</td>
          <td class="rt-amount">${m.qty}</td>
          <td>${m.type === "in" ? esc(m.supplier || "") : esc(m.destination || "")}${m.price != null ? ` · ${fmt(m.price)}` : ""}</td>
          <td class="rt-date">${m.date}</td>
          <td style="white-space:nowrap">
            <button class="icon-btn" style="color:#1677ff" onclick="fungua('editingMovementId','${m.id}')">✏️</button>
            <button class="icon-btn" onclick="deleteMovement('${m.id}')">🗑️</button>
          </td>
        </tr>`;
      }).join("")}
    </tbody></table>`;
}
function saveMovementEdit(id) {
  const m = STATE.stockMovements.find((x) => x.id === id);
  if (!m) return;
  const qty = Number(document.getElementById("em-qty-" + id).value) || m.qty;
  const date = document.getElementById("em-date-" + id).value || m.date;
  const updated = { ...m, qty, date };
  if (m.type === "in") {
    updated.supplier = document.getElementById("em-supplier-" + id).value.trim();
    const priceVal = document.getElementById("em-price-" + id).value;
    updated.price = priceVal ? Number(priceVal) : null;
  } else {
    updated.destination = document.getElementById("em-dest-" + id).value.trim();
    const priceVal2 = document.getElementById("em-oprice-" + id).value;
    updated.price = priceVal2 ? Number(priceVal2) : null;
  }
  STATE.stockMovements = STATE.stockMovements.map((x) => (x.id === id ? updated : x));
  // rekodi ya mzigo (Mizigo ya Suppliers) nayo ibadilike — idadi na bei zifanane kila mahali
  if (m.type === "in") {
    let touched = false;
    STATE.deliveries = (STATE.deliveries || []).map((d) => {
      if (!(d.rows || []).some((r) => r.movementId === id)) return d;
      touched = true;
      const rows = d.rows.map((r) => { if (r.movementId !== id) return r; const price = updated.price != null ? updated.price : r.price; return { ...r, qty, price, total: (Number(price) || 0) * qty }; });
      return { ...d, rows, total: rows.reduce((a, r) => a + (Number(r.price) || 0) * (Number(r.qty) || 0), 0) };
    });
    if (touched) saveDeliveries();
  }
  if (m.type === "in" && updated.price != null && !/^(Godown|Dukani) Transfer$/.test(updated.supplier || "")) {
    const item = itemById(m.itemId);
    if (item) { setBuyPriceEverywhere(item.name, updated.price); saveStockItems(); saveProducts(); }
  }
  saveStockMovements();
  UI.editingMovementId = null;
  rerender();
}
/* ---------- 📜 HISTORIA YA BIDHAA — stock iliyopo imetoka wapi ----------
   Stock = vyote vilivyopokelewa − vilivyouzwa − vilivyotolewa (± marekebisho).
   Inaonyesha kila tukio kwa mpangilio wa tarehe na salio baada ya kila moja. */
function openItemHistory(id) { UI.historyItemId = id; rerender(); }
function itemHistoryEvents(itemId) {
  const ev = [];
  STATE.stockMovements.forEach((m) => {
    if (m.itemId !== itemId) return;
    const q = Number(m.qty) || 0;
    let kind, who;
    if (m.type === "in") {
      const tr = /^(godown|dukani) transfer$/i.test(m.supplier || "");
      kind = m.hidden && /reset/i.test(m.note || "") ? "adj" : tr ? "in" : "in";
      who = tr ? (/^dukani/i.test(m.supplier) ? "Kutoka Dukani" : "Kutoka Godown") : (m.supplier || "Mzigo");
    } else {
      kind = m.destination === "Sale" ? "sale" : /reset/i.test(m.note || "") ? "adj" : "out";
      if (kind === "sale") { const sl = (STATE.sales || []).find((x) => x.movementId === m.id); who = "Mauzo" + (sl && sl.customer ? " · " + sl.customer : ""); }
      else who = kind === "adj" ? "Marekebisho (reset)" : "Imetolewa" + (m.destination ? " · " + m.destination : "");
    }
    ev.push({ date: m.date || "", ts: m.createdAt || 0, kind, who, delta: m.type === "in" ? q : -q, hidden: !!m.hidden, mid: m.id });
  });
  (STATE.posSales || []).forEach((s) => (s.items || []).forEach((i) => {
    if (i.itemId !== itemId) return;
    ev.push({ date: s.date || "", ts: s.createdAt || 0, kind: "sale", who: "POS " + (s.no || "") + (s.customer ? " · " + s.customer : "") + (s.deleted ? " (imefutwa — stock haikurudi)" : ""), delta: -(Number(i.qty) || 0) });
  }));
  ev.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.kind === "in" ? -1 : 0) - (b.kind === "in" ? -1 : 0) || a.ts - b.ts));
  let bal = 0; ev.forEach((e) => { bal += e.delta; e.bal = bal; });
  return ev;
}
function renderItemHistoryModal() {
  const it = itemById(UI.historyItemId);
  const close = `<button class="btn btn-ghost" style="width:100%;margin-top:10px" onclick="UI.historyItemId=null;rerender();">Funga</button>`;
  if (!it) return `<div class="modal-overlay"><div class="modal-stack" style="max-width:420px"><div class="panel" style="margin:0"><p>Bidhaa haipatikani.</p>${close}</div></div></div>`;
  const ev = itemHistoryEvents(it.id);
  const sum = (k) => ev.filter((e) => e.kind === k).reduce((a, e) => a + e.delta, 0);
  const rin = sum("in"), sold = -sum("sale"), out = -sum("out"), adj = sum("adj"), now = qtyOf(it.id);
  const col = { in: "#0f9d58", sale: "#dc2636", out: "#b8862f", adj: "#6b7280" };
  const lbl = { in: "📥 Imepokelewa", sale: "🛒 Imeuzwa", out: "📤 Imetolewa", adj: "⚙️ Marekebisho" };
  const box = (t, v, c) => `<div style="flex:1;min-width:90px;background:#f6f8fb;border-radius:10px;padding:8px;text-align:center"><div style="font-size:11px;color:#6b7280">${t}</div><div style="font-size:18px;font-weight:800;color:${c}">${v}</div></div>`;
  return `<div class="modal-overlay"><div class="modal-stack" style="max-width:620px"><div class="panel" style="margin:0;max-height:85vh;overflow:auto">
    <h3 style="margin:0 0 2px">📜 ${esc(it.name)}</h3>
    <div style="font-size:12px;color:#6b7280;margin-bottom:10px">${(it.store || "dukani") === "godown" ? "🏭 Godown" : "🏪 Dukani"} · historia kamili ya stock</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
      ${box("Imepokelewa", "+" + rin, col.in)}${box("Imeuzwa", "−" + sold, col.sale)}${box("Imetolewa", "−" + out, col.out)}${adj ? box("Marekebisho", (adj > 0 ? "+" : "") + adj, col.adj) : ""}${box("Iliyopo sasa", now, "#0b1b30")}
    </div>
    <div style="font-size:12.5px;background:#eef6ff;border-radius:8px;padding:8px;margin-bottom:10px"><b>Hesabu:</b> ${rin} − ${sold} − ${out}${adj ? (adj > 0 ? " + " : " − ") + Math.abs(adj) : ""} = <b>${rin - sold - out + adj}</b>${rin - sold - out + adj !== now ? ` <span style="color:#dc2636">(tofauti na ${now} — niambie)</span>` : " ✅"}</div>
    ${ev.length ? `<table class="recent-table"><thead><tr><th>Tarehe</th><th>Tukio</th><th style="text-align:right">Idadi</th><th style="text-align:right">Salio</th></tr></thead><tbody>
      ${ev.map((e) => `<tr><td style="white-space:nowrap">${esc(e.date)}</td><td><span style="color:${col[e.kind]};font-weight:700">${lbl[e.kind]}</span> <span style="color:#6b7280;font-size:12px">${esc(e.who || "")}${e.hidden && e.kind !== "adj" ? " · rekodi imefichwa kwenye orodha" : ""}</span></td><td style="text-align:right;color:${e.delta < 0 ? "#dc2636" : "#0f9d58"};font-weight:700">${e.delta > 0 ? "+" : ""}${e.delta}</td><td style="text-align:right;font-weight:700${e.bal < 0 ? ";color:#dc2636" : ""}">${e.bal}</td></tr>`).join("")}
    </tbody></table>
    <p style="font-size:11.5px;color:#6b7280;margin:6px 0 0">Salio jekundu (chini ya 0) = kiliuzwa kabla mzigo wake haujaingizwa, au mzigo uliingizwa pungufu.</p>` : `<p class="empty-note">Hakuna kumbukumbu za bidhaa hii.</p>`}
    ${close}
  </div></div></div>`;
}
function deleteMovement(id) {
  if (!confirm("Delete this record from the list?\n\nStock will NOT change — it stays exactly as it is now. (To correct a wrong quantity, use ✏️ Edit instead.)")) return;
  STATE.stockMovements = STATE.stockMovements.map((m) => (m.id === id ? { ...m, hidden: true } : m));
  saveStockMovements();
  rerender();
}

/* =====================================================================
   POKEA MZIGO — receive a supplier's delivery (many items at once)
   ===================================================================== */
function newDeliveryRow() { return { id: uid(), name: "", price: "", qty: "", category: "", limit: "" }; }
function startReceiveStock(store) {
  UI.stockForm = { store, supplier: "", date: todayStr(), ref: "", note: "", rows: [newDeliveryRow(), newDeliveryRow(), newDeliveryRow()] };
  UI.deliveryMsg = null;
  rerender();
}
function deliveryRowTotal(r) { return (Number(r.price) || 0) * (Number(r.qty) || 0); }
function deliveryRowHint(f, r) {
  if (!r.name.trim()) return "";
  if (!inProducts(r.name)) return newProductRowMsg(r.name);
  const item = storeItems(f.store).find((it) => normName(it.name) === normName(r.name));
  if (item) {
    const bp = buyPriceOf(item);
    let t = `In stock: ${qtyOf(item.id)}${bp != null ? ` · last buying price ${fmt(bp)}` : ""} · limit ${item.lowStockLimit != null && item.lowStockLimit !== "" ? item.lowStockLimit : "haijawekwa"}`;
    const p = Number(r.price);
    if (bp != null && p > 0 && p !== bp) t += ` · <strong style="color:${p > bp ? "#dc2636" : "var(--green)"}">${p > bp ? "▲ higher" : "▼ lower"} than last time</strong>`;
    return t;
  }
  const cat = r.category || guessCategory(r.name);
  return `🆕 New item · Category:
    <select class="field field-sm" style="width:auto;display:inline-block;padding:2px 6px;height:auto" onchange="setDeliveryRow('${r.id}','category',this.value)">
      ${STOCK_CATEGORIES.map((c) => `<option value="${c}" ${cat === c ? "selected" : ""}>${c}</option>`).join("")}
    </select>`;
}
function renderReceiveForm() {
  const f = UI.stockForm;
  const total = f.rows.reduce((s, r) => s + deliveryRowTotal(r), 0);
  const count = f.rows.filter((r) => r.name.trim() && Number(r.qty) > 0).length;
  const cols = "grid-template-columns:1.6fr 1fr .6fr .7fr 1fr auto";
  return `
  <div class="entry-form" style="margin-top:12px">
    <label class="due-label">🚚 Supplier (aliyeleta mzigo)</label>
    <input list="supplier-datalist" id="dl-supplier" class="field" placeholder="Supplier name" value="${esc(f.supplier)}" oninput="setDeliveryField('supplier',this.value)">
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <div style="flex:1 1 150px">
        <label class="due-label">📅 Date received</label>
        <input id="dl-date" class="field" type="date" value="${esc(f.date)}" oninput="setDeliveryField('date',this.value)">
      </div>
      <div style="flex:1 1 150px">
        <label class="due-label">🧾 Invoice / Ref No. (optional)</label>
        <input id="dl-ref" class="field" placeholder="e.g. INV-2041" value="${esc(f.ref)}" oninput="setDeliveryField('ref',this.value)">
      </div>
    </div>
    <div class="items-block" style="margin-top:6px">
      <div class="item-row item-row-head" style="${cols}">
        <span>Item</span><span>Buying price</span><span>Qty</span><span title="Stock ikifika idadi hii au chini, unapata tahadhari">Limit ⚠️</span><span>Total</span><span></span>
      </div>
      ${f.rows.map((r) => `
        <div class="item-row" style="${cols}">
          <input list="product-datalist" id="dr-name-${r.id}" class="field field-sm${inProducts(r.name) ? "" : " np-bad"}" placeholder="Item name" value="${esc(r.name)}" oninput="setDeliveryRow('${r.id}','name',this.value)" onchange="onDeliveryItemChange('${r.id}')">
          <input id="dr-price-${r.id}" class="field field-sm" type="text" inputmode="decimal" placeholder="Bei ya kununua" value="${esc(r.price)}" oninput="this.value=sanitizeNum(this.value);setDeliveryRow('${r.id}','price',this.value)">
          <input id="dr-qty-${r.id}" class="field field-sm" type="text" inputmode="numeric" placeholder="Qty" value="${esc(r.qty)}" oninput="this.value=sanitizeNum(this.value);setDeliveryRow('${r.id}','qty',this.value)">
          <input id="dr-limit-${r.id}" class="field field-sm" type="text" inputmode="numeric" placeholder="Limit" title="Tahadhari stock ikifika idadi hii" value="${esc(r.limit || "")}" oninput="this.value=sanitizeNum(this.value);setDeliveryRow('${r.id}','limit',this.value)">
          <span class="item-line-total" id="lt-${r.id}">${fmt(deliveryRowTotal(r))}</span>
          ${f.rows.length > 1 ? `<button class="icon-btn" title="Remove row" onclick="removeDeliveryRow('${r.id}')">🗑️</button>` : `<span></span>`}
        </div>
        <div id="drh-${r.id}" style="font-size:10.5px;color:#8290a4;margin:-4px 0 6px 2px">${deliveryRowHint(f, r)}</div>
        `).join("")}
      <button class="add-row-btn" onclick="addDeliveryRow()">＋ Add Item</button>
      <div class="grand-total-row"><span>Grand Total (<span id="gc-delivery">${count}</span> items)</span><span id="gt-delivery">${fmt(total)}</span></div>
    </div>
    <input id="dl-note" class="field" placeholder="💬 Comment (si lazima)" value="${esc(f.note)}" oninput="setDeliveryField('note',this.value)">
    <p style="font-size:11px;color:#6b7280;margin:2px 0">💡 The buying price you enter becomes the item's buying price everywhere (Products, stock and sales), so profit/loss is calculated automatically.</p>
    ${UI.deliveryMsg ? `<p class="settings-msg ${UI.deliveryMsg.ok ? "ok" : "err"}">${esc(UI.deliveryMsg.text)}</p>` : ""}
    <div class="form-actions">
      <button class="btn btn-ghost" onclick="UI.stockForm=null;UI.deliveryMsg=null;rerender();">Cancel</button>
      <button class="btn btn-ghost" onclick="submitDelivery(false)">💾 Save</button>
      <button class="btn btn-primary" onclick="submitDelivery(true)">💾 Save & 🖨️ Print</button>
    </div>
  </div>`;
}
function setDeliveryField(field, value) { UI.stockForm[field] = value; }
function refreshDeliveryTotals(rowId) {
  const f = UI.stockForm;
  const r = f.rows.find((x) => x.id === rowId);
  if (r) {
    setText("lt-" + rowId, fmt(deliveryRowTotal(r)));
    const h = document.getElementById("drh-" + rowId);
    if (h && r.name.trim() && storeItems(f.store).some((it) => normName(it.name) === normName(r.name))) h.innerHTML = deliveryRowHint(f, r);
  }
  setText("gt-delivery", fmt(f.rows.reduce((s, x) => s + deliveryRowTotal(x), 0)));
  setText("gc-delivery", String(f.rows.filter((x) => x.name.trim() && Number(x.qty) > 0).length));
}
function setDeliveryRow(rowId, field, value) {
  const f = UI.stockForm;
  const r = f.rows.find((x) => x.id === rowId);
  if (!r) return;
  r[field] = value;
  if (field === "name") {
    r.simOk = false; r.simOthers = null;
    // v81: Products papo hapo
    const ok = markProdField(document.getElementById("dr-name-" + rowId));
    const h = document.getElementById("drh-" + rowId);
    if (h) h.innerHTML = ok ? (r.name.trim() && storeItems(f.store).some((it) => normName(it.name) === normName(r.name)) ? deliveryRowHint(f, r) : "") : newProductRowMsg(r.name);
  }
  if (field === "name" || field === "category" || field === "limit") return;
  refreshDeliveryTotals(rowId);
}
// When an item is picked, suggest the last buying price (you can change it).
function onDeliveryItemChange(rowId) {
  const f = UI.stockForm;
  const r = f.rows.find((x) => x.id === rowId);
  if (!r) return;
  if (productByName(r.name)) r.name = productByName(r.name).name;   // v84
  if (!r.price && r.name.trim()) {
    const item = storeItems(f.store).find((it) => normName(it.name) === normName(r.name));
    const bp = item ? buyPriceOf(item) : (productByName(r.name) || {}).buyPrice;
    if (bp != null && bp !== "") r.price = String(Math.round(Number(bp)));
  }
  if (!r.limit && r.name.trim()) {   // limit iliyopo tayari kwa bidhaa hii — unaweza kuibadilisha hapa
    const it = storeItems(f.store).find((x) => normName(x.name) === normName(r.name));
    if (it && it.lowStockLimit != null && it.lowStockLimit !== "") r.limit = String(it.lowStockLimit);
  }
  if (f.rows[f.rows.length - 1].id === rowId && r.name.trim()) f.rows.push(newDeliveryRow()); // always keep a spare empty row
  rerender();
}
function addDeliveryRow() { UI.stockForm.rows.push(newDeliveryRow()); rerender(); }
function removeDeliveryRow(rowId) { UI.stockForm.rows = UI.stockForm.rows.filter((r) => r.id !== rowId); rerender(); }

function submitDelivery(andPrint) {
  const f = UI.stockForm;
  UI.deliveryMsg = null;
  const supplier = f.supplier.trim();
  const rows = f.rows.filter((r) => r.name.trim() && Number(r.qty) > 0);
  if (!supplier) { UI.deliveryMsg = { ok: false, text: "Enter the supplier's name." }; return rerender(); }
  if (rows.length === 0) { UI.deliveryMsg = { ok: false, text: "Add at least one item with a quantity." }; return rerender(); }
  const halfFilled = f.rows.filter((r) => (r.name.trim() && !(Number(r.qty) > 0)) || (!r.name.trim() && (r.qty || r.price)));
  if (halfFilled.length) { UI.deliveryMsg = { ok: false, text: "Some rows are incomplete — every item needs a name and a quantity (or clear the row)." }; return rerender(); }
  // v130: bidhaa isiyo kwenye Products -> inauliza NDIYO/HAPANA; NDIYO = inaingia Products yenyewe na details zake
  const notProd = f.rows.filter((r) => r.name.trim() && !inProducts(r.name));
  if (notProd.length) {
    if (!askAddToProducts(notProd.map((r) => ({ name: r.name, buyPrice: r.price })))) {
      UI.deliveryMsg = { ok: false, text: `⛔ Haipo kwenye Products: ${notProd.map((r) => r.name.trim()).join(", ")}. Umechagua HAPANA — rekebisha jina, au hifadhi tena uchague NDIYO iongezwe Products.` };
      return rerender();
    }
  }
  // v87: kisanduku cha "Bidhaa hizi zinafanana" kimeondolewa — hakizuii tena kuhifadhi

  const deliveryId = uid();
  const date = f.date || todayStr();
  const savedRows = [];
  rows.forEach((r) => {
    const name = canonName(r.name);
    const qty = Number(r.qty);
    const price = r.price !== "" ? Number(r.price) : null;
    const limit = String(r.limit || "").trim() !== "" && Number(r.limit) >= 0 ? String(Number(r.limit)) : null;
    let item = storeItems(f.store).find((it) => normName(it.name) === normName(name));
    if (!item) {
      item = { id: uid(), name, category: r.category || guessCategory(name), lowStockLimit: limit, store: f.store };
      STATE.stockItems.push(item);
    } else if (limit != null && String(item.lowStockLimit ?? "") !== limit) {
      const id = item.id;
      STATE.stockItems = STATE.stockItems.map((it) => (it.id === id ? { ...it, lowStockLimit: limit } : it));
      item = STATE.stockItems.find((it) => it.id === id);
    }
    const movementId = uid();
    STATE.stockMovements.push({ id: movementId, itemId: item.id, type: "in", qty, supplier, date, price, deliveryId });
    if (price != null) setBuyPriceEverywhere(name, price);
    else if (!productByName(name)) STATE.products.push({ id: uid(), name, price: 0 });
    savedRows.push({ name, qty, price, total: (price || 0) * qty, itemId: item.id, movementId });
  });
  const total = savedRows.reduce((s, r) => s + r.total, 0);
  STATE.deliveries.push({ id: deliveryId, store: f.store, supplier, date, ref: f.ref.trim(), note: f.note.trim(), rows: savedRows, total, archived: false, createdAt: Date.now() });

  // 🔒 vyote vinne kwa MKUPUO MMOJA — vinafika vyote au hakuna
  saveAtomic(["stockItems", "stockMovements", "products", "deliveries"]);
  // 🆕 folda za bidhaa hizi zifunguke, na bidhaa zionekane kwa rangi
  const openKey = "openStockCategories" + f.store;
  if (!UI[openKey]) UI[openKey] = {};
  if (!UI.justReceived) UI.justReceived = {};
  savedRows.forEach((r) => { const it = STATE.stockItems.find((x) => x.id === r.itemId); if (it) UI[openKey][it.category] = true; UI.justReceived[r.itemId] = Date.now(); });
  UI.stockSearch = "";
  UI.stockForm = null;
  UI.deliveryListMsg = { ok: true, text: `⏳ Mzigo wa ${supplier} umehifadhiwa — bidhaa ${savedRows.length}, jumla ${fmt(total)}. Unatumwa cloud… angalia alama ✅ kwenye mzigo.` };
  if (andPrint) UI.grnId = deliveryId;
  rerender();
}

/* ---------- sales made in the POS app (read-only here) ---------- */
function renderPosSalesPanel(store) {
  const list = (STATE.posSales || []).filter((s) => s.store === store && !s.deleted).sort((a, b) => b.createdAt - a.createdAt);
  if (!list.length) return "";
  const today = todayStr();
  const todayTotal = list.filter((s) => s.date === today).reduce((a, s) => a + s.total, 0);
  const open = UI["showPos" + store];
  return `
  <div class="panel" style="margin-top:16px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <h3 style="margin:0">🛒 Mauzo ya POS — ${store === "godown" ? "Godown" : "Dukani"}</h3>
      <span style="font-size:12.5px">Leo: <strong style="color:var(--green)">${fmt(todayTotal)}</strong></span>
    </div>
    <p style="font-size:11.5px;color:#8290a4;margin:4px 0 8px">Yanatoka kwenye app ya POS. Stock iliyo juu tayari imepunguzwa kwa mauzo haya.</p>
    <button class="history-toggle" onclick="UI.showPos${store}=!UI.showPos${store};rerender();">Mauzo ya karibuni (${Math.min(list.length, 40)}) ${open ? "▲" : "▼"}</button>
    ${open ? `<table class="recent-table" style="width:100%"><tbody>
      ${list.slice(0, 40).map((s) => `<tr>
        <td style="padding:7px 6px;white-space:nowrap">${s.date}<div style="font-size:10.5px;color:#8290a4">${esc(s.no)} · ${esc(s.userName)}</div></td>
        <td style="padding:7px 6px">${s.items.map((i) => esc(i.name) + " ×" + i.qty).join(", ")}${s.customer ? `<div style="font-size:10.5px;color:#8290a4">${esc(s.customer)}</div>` : ""}</td>
        <td style="padding:7px 6px;text-align:right;font-weight:600">${fmt(s.total)}<div style="font-size:10.5px;color:#8290a4">${s.pay === "M-Pesa" ? "Simu/Benki" : esc(s.pay)}</div></td>
      </tr>`).join("")}
    </tbody></table>` : ""}
  </div>`;
}

/* ---------- supplier deliveries list + history ---------- */
function renderDeliveriesPanel(store) {
  if (!UI.mizigoUnlocked) return guardMizigo("Mizigo ya Suppliers — " + (store === "godown" ? "Godown" : "Dukani"), () => "");
  const all = (STATE.deliveries || []).filter((d) => d.store === store);
  const q = (UI.deliverySearch || "").trim().toLowerCase();
  const match = (d) => !q || d.supplier.toLowerCase().includes(q) || (d.ref || "").toLowerCase().includes(q) || d.rows.some((r) => r.name.toLowerCase().includes(q));
  const byDate = (a, b) => (a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : a.date < b.date ? 1 : -1);
  const active = all.filter((d) => !d.archived && match(d)).sort(byDate);
  const history = all.filter((d) => d.archived && match(d)).sort(byDate);
  const openKey = "showDeliveryHistory" + store;
  return `
  <div class="panel" style="margin-top:16px">
    <h3 style="margin:0 0 10px">🚚 Mizigo ya Suppliers — ${store === "godown" ? "Godown" : "Dukani"} (${all.filter((d) => !d.archived).length})</h3>
    ${UI.deliveryListMsg ? `<p class="settings-msg ${UI.deliveryListMsg.ok ? "ok" : "err"}">${esc(UI.deliveryListMsg.text)}</p>` : ""}
    <input id="delivery-search-${store}" class="field field-sm" style="max-width:280px;margin-bottom:12px" placeholder="🔍 Search supplier, item or ref..." value="${esc(UI.deliverySearch || "")}" oninput="UI.deliverySearch=this.value;softRerender();">
    ${searchProdNote(UI.deliverySearch, (STATE.deliveries || []).flatMap((d) => [d.supplier, d.ref]))}
    ${active.length === 0 ? `<p class="empty-note">${q ? "No deliveries match your search." : "No supplier deliveries yet. Tap 📥 Pokea Mzigo above to record one."}</p>` : renderDeliveriesByMonth(active, "dlvDays" + store, !!q)}
    <button class="history-toggle" onclick="UI.${openKey}=!UI.${openKey};rerender();">🗄️ History (${history.length}) ${UI[openKey] ? "▲" : "▼"}</button>
    ${UI[openKey] ? (history.length === 0 ? `<p class="empty-note">History is empty.</p>` : renderDeliveriesByMonth(history, "dlvHistDays" + store, !!q)) : ""}
  </div>`;
}
/* v82: mizigo ya suppliers kwa FOLDA ZA TAREHE — kila tarehe: idadi ya mizigo, suppliers na jumla.
   Tarehe ya karibuni iko wazi; ukitafuta, folda zote zinazolingana zinafunguka. */
function deliveryDayLabel(ds) {
  const d = new Date(ds + "T12:00:00");
  if (isNaN(d)) return ds || "—";
  const t = todayStr(), y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const days = ["Jumapili", "Jumatatu", "Jumanne", "Jumatano", "Alhamisi", "Ijumaa", "Jumamosi"];
  const mons = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ago", "Sep", "Okt", "Nov", "Des"];
  const base = `${days[d.getDay()]}, ${d.getDate()} ${mons[d.getMonth()]} ${d.getFullYear()}`;
  return ds === t ? "Leo · " + base : ds === y ? "Jana · " + base : base;
}
/* v88: folda za MWEZI — ndani yake folda za tarehe. Mwezi wa karibuni uko wazi. */
const DLV_MONTHS = ["Januari", "Februari", "Machi", "Aprili", "Mei", "Juni", "Julai", "Agosti", "Septemba", "Oktoba", "Novemba", "Desemba"];
function deliveryMonthLabel(mk) {
  const [y, m] = String(mk).split("-").map(Number);
  if (!y || !m) return mk || "—";
  return (mk === todayStr().slice(0, 7) ? "Mwezi huu · " : "") + DLV_MONTHS[m - 1] + " " + y;
}
function renderDeliveriesByMonth(list, key, forceOpen) {
  const months = {};
  list.forEach((d) => { const mk = (d.date || "—").slice(0, 7); (months[mk] = months[mk] || []).push(d); });
  const keys = Object.keys(months).sort((a, b) => (a < b ? 1 : -1));
  const mKey = key + "Months";
  if (!UI[mKey]) UI[mKey] = {};
  return keys.map((mk, i) => {
    const g = months[mk];
    const st = UI[mKey][mk];
    const open = forceOpen || (st == null ? i === 0 : st);
    const total = g.reduce((a, d) => a + (Number(d.total) || 0), 0);
    const days = new Set(g.map((d) => d.date)).size;
    const comments = g.filter((d) => (d.note || "").trim()).length;
    return `<div style="border:2px solid #c7d2fe;border-radius:12px;margin-bottom:12px;overflow:hidden">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:11px 12px;background:#e0e7ff;cursor:pointer" onclick="UI['${mKey}']['${mk}']=!${open};rerender();">
        <div><strong style="font-size:14.5px">🗓️ ${esc(deliveryMonthLabel(mk))}</strong>
          <div style="font-size:11px;color:#475569">Siku ${days} · Mizigo ${g.length}${comments ? ` · 💬 ${comments}` : ""}</div></div>
        <div style="display:flex;align-items:center;gap:6px"><span style="color:#64748b">${open ? "▲" : "▼"}</span></div>
      </div>
      ${open ? `<div style="padding:10px 10px 0">${renderDeliveriesByDate(g, key, forceOpen)}</div>` : ""}
    </div>`;
  }).join("");
}
function renderDeliveriesByDate(list, key, forceOpen) {
  const groups = {};
  list.forEach((d) => { (groups[d.date || "—"] = groups[d.date || "—"] || []).push(d); });
  const dates = Object.keys(groups).sort((a, b) => (a < b ? 1 : -1));
  if (!UI[key]) UI[key] = {};
  return dates.map((ds, i) => {
    const g = groups[ds];
    const st = UI[key][ds];
    const open = forceOpen || (st == null ? i === 0 : st);
    const total = g.reduce((a, d) => a + (Number(d.total) || 0), 0);
    const sups = [...new Set(g.map((d) => d.supplier))];
    return `<div style="border:1px solid var(--line);border-radius:10px;margin-bottom:10px;overflow:hidden">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;background:#eef2ff;cursor:pointer" onclick="UI['${key}']['${ds}']=!${open};rerender();">
        <div><strong style="font-size:13.5px">📅 ${esc(deliveryDayLabel(ds))}</strong>
          <div style="font-size:11px;color:#64748b">Mizigo ${g.length} · ${esc(sups.slice(0, 4).join(", "))}${sups.length > 4 ? ` +${sups.length - 4}` : ""}${g.some((d) => (d.note || "").trim()) ? ` · 💬 ${g.filter((d) => (d.note || "").trim()).length}` : ""}</div></div>
        <div style="display:flex;align-items:center;gap:6px"><span style="color:#8290a4">${open ? "▲" : "▼"}</span></div>
      </div>
      ${open ? `<div style="padding:8px 8px 0">${g.map(renderDeliveryCard).join("")}</div>` : ""}
    </div>`;
  }).join("");
}
/* 🔗 v84 — UKAGUZI WA MAJINA: kila bidhaa kwenye Stock, Mauzo na Mizigo iunganike na jina lake la PRODUCTS.
   1) Tofauti ya herufi/nafasi tu ("chain  bm150" vs "CHAIN BM150") -> inarekebishwa yote kwa kubofya mara moja
      (bidhaa mbili za stoo moja zenye jina hilo hilo zinaunganishwa: stock, mauzo na mizigo vinahamia moja).
   2) Stock isiyo na jina lolote Products -> ongeza Products, au unganisha na jina linalofanana. */
function nameLinkScan() {
  const fix = { stock: 0, sales: 0, dlv: 0, dup: 0 }, orphans = [];
  const seen = {};
  STATE.stockItems.forEach((it) => {
    const p = productByName(it.name);
    if (!p) { orphans.push(it); return; }
    if (it.name !== p.name) fix.stock++;
    const k = (it.store || "dukani") + "|" + normName(it.name);
    if (seen[k]) fix.dup++; else seen[k] = 1;
  });
  STATE.sales.forEach((x) => { const p = productByName(x.itemName); if (p && x.itemName !== p.name) fix.sales++; });
  (STATE.deliveries || []).forEach((d) => (d.rows || []).forEach((r) => { const p = productByName(r.name); if (p && r.name !== p.name) fix.dlv++; }));
  return { fix, total: fix.stock + fix.sales + fix.dlv + fix.dup, orphans };
}
function fixNameLinks() {
  const remap = new Map();
  ["dukani", "godown"].forEach((store) => {
    const groups = {};
    STATE.stockItems.filter((it) => (it.store || "dukani") === store && productByName(it.name)).forEach((it) => { (groups[normName(it.name)] = groups[normName(it.name)] || []).push(it); });
    Object.values(groups).forEach((g) => {
      if (g.length < 2) return;
      const keep = g.slice().sort((a, b) => qtyOf(b.id) - qtyOf(a.id))[0];
      g.forEach((o) => { if (o.id !== keep.id) remap.set(o.id, keep.id); });
      const lim = g.map((x) => x.lowStockLimit).find((v) => v != null && v !== "");
      const bp = g.map((x) => x.buyPrice).find((v) => v != null && v !== "");
      if (keep.lowStockLimit == null && lim != null) keep.lowStockLimit = lim;
      if ((keep.buyPrice == null || keep.buyPrice === "") && bp != null) keep.buyPrice = bp;
    });
  });
  STATE.stockItems = STATE.stockItems.filter((it) => !remap.has(it.id)).map((it) => { const p = productByName(it.name); return p && it.name !== p.name ? { ...it, name: p.name } : it; });
  if (remap.size) STATE.stockMovements = STATE.stockMovements.map((m) => (remap.has(m.itemId) ? { ...m, itemId: remap.get(m.itemId) } : m));
  STATE.sales = STATE.sales.map((x) => { const p = productByName(x.itemName); const id = remap.get(x.itemId); return (p && x.itemName !== p.name) || id ? { ...x, itemName: p ? p.name : x.itemName, itemId: id || x.itemId } : x; });
  STATE.deliveries = (STATE.deliveries || []).map((d) => (d.rows || []).some((r) => { const p = productByName(r.name); return (p && r.name !== p.name) || remap.has(r.itemId); })
    ? { ...d, rows: d.rows.map((r) => { const p = productByName(r.name); return { ...r, name: p ? p.name : r.name, itemId: remap.get(r.itemId) || r.itemId }; }) } : d);
  invalidateStock(); invalidateLookups();
  saveAtomic(["stockItems", "stockMovements", "sales", "deliveries"]);
  UI.nameLinkMsg = "✅ Majina yote yameunganishwa na Products.";
  rerender();
}
function orphanToProduct(itemId) {
  const it = STATE.stockItems.find((x) => x.id === itemId); if (!it || productByName(it.name)) return rerender();
  STATE.products.push({ id: uid(), name: it.name.trim().replace(/\s+/g, " "), price: 0, ...(it.buyPrice != null && it.buyPrice !== "" ? { buyPrice: Number(it.buyPrice) } : {}) });
  invalidateLookups(); saveAtomic(["products"]);
  UI.nameLinkMsg = `✅ "${it.name}" imeongezwa Products (weka bei ya kuuza kwenye orodha ya Products).`;
  rerender();
}
function renderNameLinkPanel() {
  const r = nameLinkScan();
  const msg = UI.nameLinkMsg ? `<p class="settings-msg ok">${esc(UI.nameLinkMsg)}</p>` : "";
  if (!r.total && !r.orphans.length) return `<div class="panel" style="margin-top:16px"><h3 style="margin:0 0 6px">🔗 Ukaguzi wa majina</h3>${msg}<p style="font-size:12.5px;color:#065f46;margin:0">✅ Majina yote ya Stock, Mauzo na Mizigo yameunganika sawasawa na Products.</p></div>`;
  return `<div class="panel" style="margin-top:16px;border:2px solid #f59e0b">
    <h3 style="margin:0 0 6px">🔗 Ukaguzi wa majina — yaunganike na Products</h3>${msg}
    ${r.total ? `<div style="background:#fffbeb;border-radius:8px;padding:8px 10px;font-size:12.5px;margin-bottom:10px">
      Majina <b>${r.total}</b> yameandikwa tofauti kidogo na Products (herufi kubwa/ndogo au nafasi):
      Stock ${r.fix.stock} · Mauzo ${r.fix.sales} · Mizigo ${r.fix.dlv}${r.fix.dup ? ` · bidhaa ${r.fix.dup} zimejirudia kwenye stoo moja (zitaunganishwa)` : ""}.
      <div style="margin-top:6px"><button class="btn btn-sm btn-primary" onclick="fixNameLinks()">🔗 Rekebisha yote kwa jina la Products</button></div></div>` : ""}
    ${r.orphans.length ? `<div style="font-size:12.5px;margin-bottom:6px"><b>⛔ Stock ${r.orphans.length} haina jina Products:</b></div>
      ${r.orphans.slice(0, 60).map((it) => { const g = similarGroup(it.name).filter((e) => productByName(e.name) && normName(e.name) !== normName(it.name)); return `<div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;border-top:1px solid var(--line);padding:6px 0;font-size:12.5px">
        <span><b>${esc(it.name)}</b> <span style="color:#8290a4">· ${(it.store || "dukani") === "godown" ? "Godown" : "Dukani"} · ${qtyOf(it.id)} in stock</span></span>
        <span style="display:flex;gap:6px;flex-wrap:wrap">${g.slice(0, 2).map((e) => `<button class="btn btn-sm btn-ghost" onclick="mergeSimilarNames(${esc(JSON.stringify(productByName(e.name).name))}, ${esc(JSON.stringify([it.name]))})">🔗 Ni "${esc(productByName(e.name).name)}"</button>`).join("")}
          <button class="btn btn-sm btn-ghost" onclick="orphanToProduct('${it.id}')">➕ Ongeza Products</button></span></div>`; }).join("")}
      ${r.orphans.length > 60 ? `<p class="empty-note">…na mengine ${r.orphans.length - 60}</p>` : ""}` : ""}
  </div>`;
}
// ⏳ / ✅ — je, kumbukumbu hii imefika cloud (vifaa vyote vinaiona)?
function syncBadge(pending) {
  return pending
    ? `<span title="Iko kwenye kifaa hiki tu — usifunge app mpaka iwe ✅" style="display:inline-block;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:20px;background:#fef3c7;color:#92400e;border:1px solid #f59e0b">⏳ Bado haujafika cloud</span>`
    : `<span title="Vifaa vyote vinaiona" style="display:inline-block;font-size:10.5px;font-weight:700;padding:2px 8px;border-radius:20px;background:#d1fae5;color:#065f46;border:1px solid #10b981">✅ Umefika cloud</span>`;
}
function renderDeliveryCard(d) {
  if (!UI.openDeliveries) UI.openDeliveries = {};
  const open = UI.openDeliveries[d.id];
  return `
  <div style="border:1px solid var(--line);border-radius:8px;margin-bottom:8px;overflow:hidden">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;background:var(--paper-alt);cursor:pointer" onclick="UI.openDeliveries['${d.id}']=!UI.openDeliveries['${d.id}'];rerender();">
      <div>
        <strong style="font-size:13px">🚚 ${esc(d.supplier)}</strong> ${syncBadge(isDeliveryPending(d.id))}
        <div style="font-size:11px;color:#8290a4">${d.date}${d.ref ? ` · Ref ${esc(d.ref)}` : ""} · ${d.rows.length} item(s)${d.archived ? " · in history" : ""}</div>
        ${d.note && !open ? `<div style="font-size:11.5px;color:#334155;margin-top:3px">💬 ${esc(d.note.length > 70 ? d.note.slice(0, 70) + "…" : d.note)}</div>` : ""}
      </div>
      <div style="display:flex;align-items:center;gap:6px">
        <strong style="color:var(--green)">${fmt(d.total)}</strong>
        <span style="color:#8290a4">${open ? "▲" : "▼"}</span>
      </div>
    </div>
    ${open ? `
    <table class="recent-table" style="width:100%">
      <thead><tr>
        <th style="text-align:left;font-size:10.5px;color:#8290a4;padding:6px">Item</th>
        <th style="text-align:right;font-size:10.5px;color:#8290a4;padding:6px">Qty</th>
        <th style="text-align:right;font-size:10.5px;color:#8290a4;padding:6px">Buying price</th>
        <th style="text-align:right;font-size:10.5px;color:#8290a4;padding:6px">Total</th>
      </tr></thead>
      <tbody>
        ${d.rows.map((r) => `<tr>
          <td style="padding:7px 6px">${esc(r.name)}</td>
          <td style="padding:7px 6px;text-align:right">${r.qty}</td>
          <td style="padding:7px 6px;text-align:right">${r.price != null ? fmt(r.price) : "—"}</td>
          <td style="padding:7px 6px;text-align:right;font-weight:600">${fmt(r.total)}</td>
        </tr>`).join("")}
      </tbody>
    </table>
    <div style="padding:8px 12px 0">
      <label style="font-size:11.5px;color:#475569;font-weight:600">💬 Comment <span style="font-weight:400;color:#8290a4">(si lazima)</span></label>
      <textarea id="dlv-cm-${d.id}" class="field" rows="2" style="width:100%;margin:4px 0 6px;font-size:12.5px;resize:vertical" placeholder="Andika comment kuhusu mzigo huu…" oninput="(UI.dlvCm=UI.dlvCm||{})['${d.id}']=this.value">${esc(UI.dlvCm && UI.dlvCm[d.id] != null ? UI.dlvCm[d.id] : d.note || "")}</textarea>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn btn-sm btn-primary" onclick="saveDeliveryComment('${d.id}')">💾 Hifadhi comment</button>
        ${d.note ? `<button class="btn btn-sm btn-ghost" onclick="saveDeliveryComment('${d.id}', true)">✖ Futa comment</button>` : ""}
      </div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;padding:8px 12px 12px">
      <button class="btn btn-sm btn-ghost" onclick="UI.grnId='${d.id}';rerender();">🖨️ Print</button>
      ${d.archived
        ? `<button class="btn btn-sm btn-ghost" onclick="archiveDelivery('${d.id}',false)">↩️ Restore</button>`
        : `<button class="btn btn-sm btn-ghost" onclick="archiveDelivery('${d.id}',true)">🗄️ Move to History</button>`}
      <button class="btn btn-sm btn-ghost" style="color:#dc2636" onclick="UI.deleteDeliveryId='${d.id}';rerender();">🗑️ Delete</button>
    </div>` : ""}
  </div>`;
}
function saveDeliveryComment(id, clear) {
  const el = document.getElementById("dlv-cm-" + id);
  const note = clear ? "" : String(el ? el.value : "").trim();
  STATE.deliveries = STATE.deliveries.map((d) => (d.id === id ? { ...d, note } : d));
  if (UI.dlvCm) delete UI.dlvCm[id];
  saveDeliveries();
  UI.deliveryListMsg = { ok: true, text: clear ? "✖ Comment imefutwa." : note ? "💬 Comment imehifadhiwa." : "Comment iko wazi." };
  rerender();
}
function archiveDelivery(id, toHistory) {
  STATE.deliveries = STATE.deliveries.map((d) => (d.id === id ? { ...d, archived: toHistory, archivedDate: toHistory ? todayStr() : null } : d));
  saveDeliveries();
  UI.deliveryListMsg = null;
  rerender();
}

/* Delete: you choose whether the stock stays (default) or is removed because
   the delivery was entered by mistake. */
function deliveryStockCheck(d) {
  const problems = [];
  d.rows.forEach((r) => {
    const exists = STATE.stockMovements.some((m) => m.id === r.movementId);
    if (!exists) return;
    const have = qtyOf(r.itemId);
    if (have < r.qty) problems.push(`${r.name}: only ${have} left (delivery added ${r.qty})`);
  });
  return problems;
}
function renderDeleteDeliveryModal() {
  const d = (STATE.deliveries || []).find((x) => x.id === UI.deleteDeliveryId);
  if (!d) return "";
  const problems = deliveryStockCheck(d);
  return `
  <div class="modal-overlay">
    <div class="modal-stack" style="max-width:460px">
      <div class="receipt-print" style="padding:20px">
        <h3 style="margin:0 0 6px">🗑️ Delete delivery from ${esc(d.supplier)}?</h3>
        <p style="font-size:12.5px;color:#6b7280;margin:0 0 14px">${d.date} · ${d.rows.length} item(s) · ${fmt(d.total)}</p>
        <button class="btn btn-primary" style="width:100%;margin-bottom:8px" onclick="deleteDelivery('${d.id}','record')">Delete record only — stock stays</button>
        <button class="btn btn-ghost" style="width:100%;margin-bottom:6px;color:#dc2636;border-color:#dc2636" ${problems.length ? "disabled" : ""} onclick="deleteDelivery('${d.id}','stock')">Delete AND remove this stock (I entered it by mistake)</button>
        ${problems.length ? `<p style="font-size:11px;color:#dc2636;margin:0 0 8px">Can't remove the stock — some of it is already sold or moved:<br>${problems.map(esc).join("<br>")}</p>` : ""}
        <button class="btn btn-ghost" style="width:100%" onclick="UI.deleteDeliveryId=null;rerender();">Cancel</button>
      </div>
    </div>
  </div>`;
}
function deleteDelivery(id, mode) {
  const d = STATE.deliveries.find((x) => x.id === id);
  if (!d) return;
  if (mode === "stock") {
    if (deliveryStockCheck(d).length) return;
    const ids = new Set(d.rows.map((r) => r.movementId));
    STATE.stockMovements = STATE.stockMovements.filter((m) => !ids.has(m.id));
    saveStockMovements();
  }
  STATE.deliveries = STATE.deliveries.filter((x) => x.id !== id);
  saveDeliveries();
  UI.deleteDeliveryId = null;
  UI.deliveryListMsg = { ok: true, text: mode === "stock" ? "Delivery deleted and its stock removed." : "Delivery record deleted. Stock was not changed." };
  rerender();
}

/* ---------- printable Goods Received Note ---------- */
function renderGrnModal() {
  const d = (STATE.deliveries || []).find((x) => x.id === UI.grnId);
  if (!d) return "";
  return `
  <div class="modal-overlay">
    <div class="modal-stack" style="max-width:560px">
      <div class="receipt-print">
        <div style="text-align:center;margin-bottom:14px">
          <div style="display:flex;justify-content:center;margin-bottom:6px">${companyLogo(48)}</div>
          <h2 style="margin:0">E.E.MSANGO COMPANY LIMITED</h2>
          <p style="font-size:11.5px;color:#6b7280;margin-top:4px">P.O. Box, Arusha</p>
          <p style="font-size:13px;font-weight:700;margin-top:8px;text-decoration:underline">GOODS RECEIVED NOTE</p>
        </div>
        <div class="receipt-meta" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px 16px">
          <div>Supplier: <strong>${esc(d.supplier)}</strong></div>
          <div>Date: ${d.date}</div>
          <div>Store: ${d.store === "godown" ? "Godown" : "Dukani"}</div>
          ${d.ref ? `<div>Ref No: ${esc(d.ref)}</div>` : ""}
        </div>
        <table class="receipt-table">
          <thead><tr><th>#</th><th>Item</th><th>Qty</th><th>Buying Price</th><th>Total</th></tr></thead>
          <tbody>
            ${d.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${r.qty}</td><td>${r.price != null ? fmt(r.price) : "—"}</td><td>${fmt(r.total)}</td></tr>`).join("")}
          </tbody>
        </table>
        <div class="receipt-total-row"><span>Total Quantity</span><span>${d.rows.reduce((s, r) => s + r.qty, 0)}</span></div>
        <div class="receipt-total-row"><span>Grand Total</span><span>${fmt(d.total)}</span></div>
        ${d.note ? `<p style="font-size:11.5px;margin-top:8px">Comment: ${esc(d.note)}</p>` : ""}
        <div style="display:flex;justify-content:space-between;margin-top:40px;gap:20px">
          <div style="flex:1;text-align:center">
            <div style="border-top:1px solid #172033;margin-top:30px;padding-top:4px;font-size:11.5px">Received by (Signature)</div>
          </div>
          <div style="flex:1;text-align:center">
            <div style="border-top:1px solid #172033;margin-top:30px;padding-top:4px;font-size:11.5px">Supplier / Delivered by</div>
          </div>
        </div>
      </div>
      <div class="modal-actions no-print">
        <button class="btn btn-ghost" onclick="UI.grnId=null;rerender();">Close</button>
        <button class="btn btn-primary" onclick="window.print()">🖨️ Print</button>
      </div>
    </div>
  </div>`;
}

function saveLimit(itemId) {
  const val = document.getElementById("limit-" + itemId).value;
  STATE.stockItems = STATE.stockItems.map((it) => (it.id === itemId ? { ...it, lowStockLimit: val || null } : it));
  saveStockItems();
  UI.editingLimitId = null;
  rerender();
}

function startDispatchStock(store) {
  UI.dispatchForm = { store, mode: "transfer", itemName: "", qty: "", destination: "", price: "", date: todayStr() };
  rerender();
}
function renderDispatchForm() {
  const f = UI.dispatchForm;
  const matched = STATE.stockItems.find((it) => normName(it.name) === normName(f.itemName) && (it.store || "dukani") === f.store);
  return `
  <div class="entry-form" style="margin-top:12px">
    <div class="mode-toggle">
      <button class="mode-btn ${f.mode === "transfer" ? "active" : ""}" onclick="setDispatchField('mode','transfer')">🔁 Send to Dukani</button>
      <button class="mode-btn ${f.mode === "customer" ? "active" : ""}" onclick="setDispatchField('mode','customer')">🧾 Sell to Customer</button>
    </div>
    <input list="product-datalist" id="ds-item" class="field${inProducts(f.itemName) ? "" : " np-bad"}" placeholder="Type item name" value="${esc(f.itemName)}" oninput="setDispatchField('itemName',this.value);markProdField(this);const h=document.getElementById('ds-np');if(h)h.innerHTML=inProducts(this.value)?'':notInProductsMsg(this.value);" onchange="if(productByName(this.value))UI.dispatchForm.itemName=productByName(this.value).name;rerender()">
    <div id="ds-np" style="font-size:10.5px;margin:-4px 0 4px 2px">${inProducts(f.itemName) ? "" : notInProductsMsg(f.itemName)}</div>
    ${f.itemName.trim() && inProducts(f.itemName) ? `<div style="font-size:10.5px;color:${matched ? "#8290a4" : "#dc2636"};margin:-4px 0 4px 2px">${matched ? `${qtyOf(matched.id)} currently in stock` : "⚠️ Not found in this store's stock"}</div>` : ""}
    <input id="ds-qty" class="field" type="text" inputmode="numeric" placeholder="Quantity to dispatch" value="${esc(f.qty)}" oninput="this.value=sanitizeNum(this.value);setDispatchField('qty',this.value)">
    ${f.mode === "customer" ? `
      <input id="ds-dest" class="field" placeholder="Customer / place" value="${esc(f.destination)}" oninput="setDispatchField('destination',this.value)">
      <input id="ds-price" class="field" type="text" inputmode="decimal" placeholder="Price (optional)" value="${esc(f.price)}" oninput="this.value=sanitizeNum(this.value);setDispatchField('price',this.value)">
    ` : `<p style="font-size:11.5px;color:#6b7280;margin:2px 0">This will move stock out of Godown and automatically appear in Dukani's stock, received the same day.</p>`}
    <label class="due-label">📅 Date</label>
    <input id="ds-date" class="field" type="date" value="${esc(f.date)}" oninput="setDispatchField('date',this.value)">
    <div class="form-actions">
      <button class="btn btn-ghost" onclick="UI.dispatchForm=null;rerender();">Cancel</button>
      <button class="btn btn-primary" onclick="submitDispatchStock()">Save${f.mode === "customer" ? " & Create Delivery Note" : ""}</button>
    </div>
  </div>`;
}
function setDispatchField(field, value) {
  UI.dispatchForm[field] = value;
  if (TYPING_FIELDS.includes(field)) return;
  rerender();
}
function submitDispatchStock() {
  const f = UI.dispatchForm;
  const qty = Number(f.qty);
  if (!f.itemName.trim() || !qty || qty <= 0) return;
  if (f.mode === "customer" && !f.destination.trim()) return;
  if (!inProducts(f.itemName)) { alert(`⛔ "${f.itemName.trim()}" haipo kwenye Products. Ongeza kwanza kwenye Products.`); return; }
  const item = STATE.stockItems.find((it) => normName(it.name) === normName(f.itemName) && (it.store || "dukani") === f.store);
  if (!item) { UI.err = "That item was not found in this store's stock."; return rerender(); }
  const available = qtyOf(item.id);
  if (qty > available) { UI.err = "Not enough stock available for that quantity."; return rerender(); }
  const date = f.date || todayStr();

  if (f.mode === "transfer") {
    STATE.stockMovements.push({ id: uid(), itemId: item.id, type: "out", qty, destination: "Dukani (transfer)", date });
    let target = STATE.stockItems.find((it) => normName(it.name) === normName(item.name) && (it.store || "dukani") === "dukani");
    if (!target) {
      target = { id: uid(), name: item.name, category: item.category, lowStockLimit: item.lowStockLimit, store: "dukani" };
      STATE.stockItems.push(target);
    }
    const avgPrice = buyPriceOf(item);
    if (avgPrice != null && target.buyPrice == null) target.buyPrice = avgPrice;
    STATE.stockMovements.push({ id: uid(), itemId: target.id, type: "in", qty, supplier: "Godown Transfer", date, price: avgPrice });
    saveStockItems();
    saveStockMovements();
    UI.dispatchForm = null;
    UI.err = null;
    alert(`${qty} × ${item.name} sent to Dukani.`);
    rerender();
    return;
  }

  const movement = { id: uid(), itemId: item.id, type: "out", qty, destination: f.destination.trim(), date, price: f.price ? Number(f.price) : null };
  STATE.stockMovements.push(movement);
  saveStockMovements();
  UI.dispatchForm = null;
  UI.deliveryNoteId = movement.id;
  rerender();
}


function renderDeliveryNoteModal() {
  const m = STATE.stockMovements.find((x) => x.id === UI.deliveryNoteId);
  if (!m) return "";
  const item = STATE.stockItems.find((it) => it.id === m.itemId);
  return `
  <div class="modal-overlay">
    <div class="modal-stack" style="max-width:520px">
      <div class="receipt-print">
        <div style="text-align:center;margin-bottom:14px">
          <div style="display:flex;justify-content:center;margin-bottom:6px">${companyLogo(48)}</div>
          <h2 style="margin:0">E.E.MSANGO COMPANY LIMITED</h2>
          <p style="font-size:11.5px;color:#6b7280;margin-top:4px">P.O. Box, Arusha</p>
          <p style="font-size:13px;font-weight:700;margin-top:8px;text-decoration:underline">DELIVERY NOTE</p>
        </div>
        <div class="receipt-meta">
          <div>Date: ${m.date}</div>
        </div>
        <table class="receipt-table">
          <thead><tr><th>Item</th><th>Going To</th><th>Quantity</th></tr></thead>
          <tbody><tr><td>${item ? esc(item.name) : ""}</td><td>${esc(m.destination)}</td><td>${m.qty}</td></tr></tbody>
        </table>
        <div class="receipt-total-row"><span>Total Quantity</span><span>${m.qty}</span></div>
        <div style="display:flex;justify-content:space-between;margin-top:40px;gap:20px">
          <div style="flex:1;text-align:center">
            <div style="border-top:1px solid #172033;margin-top:30px;padding-top:4px;font-size:11.5px">Sender's Signature</div>
          </div>
          <div style="flex:1;text-align:center">
            <div style="border-top:1px solid #172033;margin-top:30px;padding-top:4px;font-size:11.5px">Receiver's Signature</div>
          </div>
        </div>
      </div>
      <div class="modal-actions no-print">
        <button class="btn btn-ghost" onclick="UI.deliveryNoteId=null;rerender();">Close</button>
        <button class="btn btn-primary" onclick="window.print()">🖨️ Print</button>
      </div>
    </div>
  </div>`;
}

/* ---------- NOTIFICATIONS (best-effort, only while this site is open) ---------- */
function checkAlertsForNotification() {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const active = STATE.entries.filter((e) => !e.archived);
  active.filter((e) => dueStatus(e)).forEach((e) => {
    const key = "due-" + e.id + "-" + e.dueDate;
    if (!notifiedKeys.has(key)) {
      notifiedKeys.add(key);
      new Notification("Payment reminder", { body: `${e.name} — ${fmt(balanceOf(e))} (${dueStatus(e) === "overdue" ? "overdue" : "due today"})` });
    }
  });
  STATE.stockItems.filter((it) => isLowStock(it)).forEach((it) => {
    const key = "stock-" + it.id;
    if (!notifiedKeys.has(key)) {
      notifiedKeys.add(key);
      new Notification("Low stock", { body: `${it.name} — only ${qtyOf(it.id)} left` });
    }
  });
}

/* ---------- RECEIPT ---------- */
/* ---------- Risiti ya mtindo wa POS (sawa na EE.POS): Bidhaa | Pcs | Bei | Jumla ---------- */
const RC_THANKS = "Asante kwa kutuamini! 🙏<br>Bidhaa bora kwa bei nzuri.<br>Karibu tena — tunakuthamini sana.";
const rcDate = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || "")); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d || ""); };
const rcNum = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
function rcShop() {
  const shop = typeof SHOP !== "undefined" && SHOP ? SHOP : null;
  return shop
    ? { name: shop.name || "", line: (shop.brand && shop.brand.tagline) || "", phone: shop.phone || "", address: shop.location || "" }
    : { name: "E.E.MSANGO COMPANY LIMITED", line: "SPEA ZA PIKIPIKI — JUMLA NA REJAREJA", phone: "", address: "" };
}
/** r = { dateLine, customer, phone, items:[{name, qty, price, total, sub}], total, rows:[[label, value]], note, credit } */
function posStyleReceipt(r) {
  const sh = rcShop();
  return `<div class="receipt-print rcp">
    <h3 style="font-size:20px;letter-spacing:3px">INVOICE</h3>
    ${sh.line ? `<div class="c b">${esc(sh.line)}</div>` : ""}
    ${sh.phone ? `<div class="c">Simu: ${esc(sh.phone)}</div>` : ""}${sh.address ? `<div class="c">${esc(sh.address)}</div>` : ""}
    <div class="dl"></div>
    ${r.dateLine ? `<div>${esc(r.dateLine)}</div>` : ""}
    ${r.customer ? `<div>Mteja: ${esc(r.customer)}</div>` : ""}${r.phone ? `<div>Simu: ${esc(r.phone)}</div>` : ""}
    <div class="dl"></div>
    <table class="ri"><thead><tr><th>Bidhaa</th><th class="q">Pcs</th><th class="n">Bei</th><th class="n">Jumla</th></tr></thead><tbody>
    ${r.items.map((i) => `<tr><td>${esc(i.name)}${i.sub ? `<div class="sub">${esc(i.sub)}</div>` : ""}</td><td class="q">${i.qty}</td><td class="n">${rcNum(i.price)}</td><td class="n">${rcNum(i.total)}</td></tr>`).join("")}
    </tbody></table>
    <div class="dl"></div>
    <div class="rr big"><span>JUMLA</span><span>TSh ${rcNum(r.total)}</span></div>
    ${(r.rows || []).map(([a, b]) => `<div class="rr"><span>${esc(a)}</span><span>${esc(b)}</span></div>`).join("")}
    ${r.credit ? `<div class="c" style="margin-top:4px">*** MKOPO — imeandikwa kwenye deni ***</div>` : ""}
    ${r.note ? `<div class="c" style="margin-top:4px;font-style:italic">${esc(r.note)}</div>` : ""}
    <div class="dl"></div><div class="c">${RC_THANKS}</div>
  </div>`;
}

function renderReceiptModal() {
  const entry = STATE.entries.find((e) => e.id === UI.receiptEntryId);
  if (!entry) return "";
  const charges = getCharges(entry).filter((c) => c.items && c.items.length);
  const charge = charges[charges.length - 1];
  if (!charge) return "";
  return `
  <div class="modal-overlay">
    <div class="modal-stack">
      ${posStyleReceipt({
        dateLine: "Tarehe: " + rcDate(charge.date),
        customer: entry.name, phone: entry.phone,
        items: charge.items.map((it) => {
          const qty = Number(it.qty) || 0, total = Number(it.lineTotal) || 0;
          const off = it.discountPercent ? it.discountPercent + "%" : (Number(it.discountPrice) ? "TSh " + rcNum(it.discountPrice) : "");
          return { name: it.name, qty, price: qty ? total / qty : it.price, total, sub: off ? "Punguzo " + off : "" };
        }),
        total: charge.amount,
        rows: entry.dueDate ? [["Tarehe ya kulipa", rcDate(entry.dueDate)]] : [],
        credit: entry.kind === "owed_to_me",
        note: charge.description || "",
      })}
      <div class="modal-actions no-print">
        <button class="btn btn-ghost" onclick="UI.receiptEntryId=null;rerender();">Close</button>
        <button class="btn btn-primary" onclick="window.print()">🖨️ Print</button>
      </div>
    </div>
  </div>`;
}

/* ---------- CHARTS ---------- */
function renderCharts() {
  Object.values(charts).forEach((c) => c && c.destroy());
  charts = {};

  const collectCanvas = document.getElementById("chart-collect-pay");
  if (collectCanvas) {
    const active = STATE.entries.filter((e) => !e.archived);
    const owed = active.filter((e) => e.kind === "owed_to_me");
    const owe = active.filter((e) => e.kind === "i_owe");
    const totalReceivable = owed.reduce((s, e) => s + Math.max(balanceOf(e), 0), 0);
    const totalPayable = owe.reduce((s, e) => s + Math.max(balanceOf(e), 0), 0);
    charts.collectPay = new Chart(collectCanvas, {
      type: "bar",
      data: { labels: ["To Collect", "To Pay"], datasets: [{ data: [totalReceivable, totalPayable], backgroundColor: ["#1677ff", "#e2632b"], borderRadius: 6 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: (v) => (v / 1000).toFixed(0) + "k" } } }, maintainAspectRatio: false },
    });
  }

  const monthlyCanvas = document.getElementById("chart-monthly");
  if (monthlyCanvas) {
    const map = {};
    STATE.entries.forEach((e) => {
      const key = e.dateCreated.slice(0, 7);
      if (!map[key]) map[key] = { Debtors: 0, Creditors: 0 };
      if (e.kind === "owed_to_me") map[key].Debtors += totalAmount(e);
      else map[key].Creditors += totalAmount(e);
    });
    const months = Object.keys(map).sort().slice(-6);
    charts.monthly = new Chart(monthlyCanvas, {
      type: "bar",
      data: {
        labels: months,
        datasets: [
          { label: "Debtors", data: months.map((m) => map[m].Debtors), backgroundColor: "#08b66c", borderRadius: 6 },
          { label: "Creditors", data: months.map((m) => map[m].Creditors), backgroundColor: "#e2632b", borderRadius: 6 },
        ],
      },
      options: { scales: { y: { ticks: { callback: (v) => (v / 1000).toFixed(0) + "k" } } }, maintainAspectRatio: false },
    });
  }
}

/* ---------- boot ---------- */
loadState();
render();
setTimeout(() => {
  if (CONFIG_IS_SET && (!AUTH_READY || !STATE_LOADED)) {
    UI.err = "This is taking too long. Check your Firestore database and security rules in Firebase Console.";
    rerender();
  }
}, 8000);

/* =====================================================================
   RASIMU (DRAFT): kazi inayoandikwa haipotei ukirefresh / app ikifungwa
   Fomu zilizo wazi (wadaiwa/wadai, oda za bidhaa, mauzo, stock, matumizi)
   zinahifadhiwa kwenye kifaa hiki kila unapoandika, na zinarudishwa
   ukifungua tena. Rasimu inafutwa yenyewe ukibonyeza Save au Cancel.
   ===================================================================== */
(function () {
  const KEY = "rasimu_v1:" + location.pathname + location.search.replace(/([?&])v=\d+&?/, "$1").replace(/[?&]$/, "");   // ?v=… ya kusasisha haibadilishi rasimu
  const FORMS = ["formOwed", "formOwe", "addChargeTo", "editingChargeId", "saleForm", "editSaleForm", "editingSaleId", "stockForm", "dispatchForm", "expForm"];
  const CTX = ["page", "expandedOwed", "expandedOwe", "salesStore"];
  const SKIP = new Set(["id", "mode", "discountMode", "store", "date", "_day", "category", "via", "qty", "dueDate", "entryId", "forceNew"]);
  const has = (o) => {
    if (o == null) return false;
    if (typeof o === "string") return o.trim() !== "";
    if (typeof o === "number") return o !== 0;
    if (typeof o !== "object") return false;
    if (Array.isArray(o)) return o.some(has);
    return Object.entries(o).some(([k, v]) => !SKIP.has(k) && has(v));
  };
  const dirty = () => FORMS.some((k) => !/^editing/.test(k) && has(UI[k]));
  function save() {
    try {
      if (!dirty()) { if (!held) localStorage.removeItem(KEY); return; }
      const d = { _ts: Date.now() };
      for (const k of FORMS) if (UI[k] != null) d[k] = UI[k];
      for (const k of CTX) d["_" + k] = UI[k];
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch (e) {}
  }
  let t = null, held = null;   // v129: rasimu inayosubiri uamuzi wako (haiwekwi kwenye fomu yenyewe)
  const later = () => { clearTimeout(t); t = setTimeout(save, 300); };
  function banner(ts) {
    const old = document.getElementById("rasimu-bar"); if (old) old.remove();
    const b = document.createElement("div");
    b.id = "rasimu-bar";
    b.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;max-width:92vw;background:#111827;color:#fff;border:1px solid #c9a24a;border-radius:12px;padding:10px 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;box-shadow:0 8px 30px rgba(0,0,0,.35);font:14px system-ui,sans-serif";
    const when = new Date(ts).toLocaleString("sw-TZ", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" });
    b.innerHTML = `<span>📝 Kazi uliyokuwa ukiandika (${when}) imerudishwa - haikuwa imehifadhiwa bado.</span>
      <button id="rasimu-ok" style="background:#c9a24a;color:#111;border:0;border-radius:8px;padding:6px 12px;font-weight:600;cursor:pointer">Sawa, endelea</button>
      <button id="rasimu-del" style="background:transparent;color:#fca5a5;border:1px solid #fca5a5;border-radius:8px;padding:6px 12px;cursor:pointer">Futa rasimu</button>`;
    document.body.appendChild(b);
    document.getElementById("rasimu-ok").onclick = () => b.remove();
    // v124: kibao kinajifunga chenyewe ukihama ukurasa au baada ya sekunde 15 (rasimu inabaki)
    const startPage = UI.page;
    const iv = setInterval(() => { if (!document.body.contains(b)) return clearInterval(iv); if (UI.page !== startPage) { b.remove(); clearInterval(iv); } }, 400);
    setTimeout(() => { if (document.body.contains(b)) b.remove(); }, 15000);
    document.getElementById("rasimu-del").onclick = () => {
      if (!confirm("Futa kazi hii iliyorudishwa? Haitarudi tena.")) return;
      for (const k of FORMS) UI[k] = null;
      try { localStorage.removeItem(KEY); } catch (e) {}
      b.remove(); rerender();
    };
  }
  function apply(d) {
    for (const k of FORMS) if (d[k] != null) UI[k] = d[k];
    for (const k of CTX) if (d["_" + k] !== undefined) UI[k] = d["_" + k];
  }
  // v129: rasimu HAIRUDI YENYEWE tena (ilikuwa ikiongeza vitu na bei kwenye fomu bila wewe kuandika).
  // Inarudi yenyewe TU pale tab hii hii ilipojireload yenyewe (toleo jipya / kitufe cha Reload).
  // Vinginevyo inakuuliza: Rudisha au Futa.
  function ask(d) {
    held = d;
    const old = document.getElementById("rasimu-bar"); if (old) old.remove();
    const b = document.createElement("div");
    b.id = "rasimu-bar";
    b.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;max-width:92vw;background:#111827;color:#fff;border:1px solid #c9a24a;border-radius:12px;padding:10px 12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;font:14px system-ui,sans-serif";
    const when = new Date(d._ts).toLocaleString("sw-TZ", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" });
    b.innerHTML = `<span>📝 Kuna kazi ambayo haikuhifadhiwa (${when}). Unataka kuirudisha?</span>
      <button id="rasimu-yes" style="background:#c9a24a;color:#111;border:0;border-radius:8px;padding:6px 12px;font-weight:600;cursor:pointer">Rudisha</button>
      <button id="rasimu-no" style="background:transparent;color:#fca5a5;border:1px solid #fca5a5;border-radius:8px;padding:6px 12px;cursor:pointer">Futa</button>`;
    document.body.appendChild(b);
    document.getElementById("rasimu-yes").onclick = () => { b.remove(); const h = held; held = null; if (h) { apply(h); rerender(); } };
    document.getElementById("rasimu-no").onclick = () => { b.remove(); held = null; try { localStorage.removeItem(KEY); } catch (e) {} save(); };
  }
  function restore() {
    try {
      let auto = false; try { auto = sessionStorage.getItem("ee_rasimu_auto") === "1"; sessionStorage.removeItem("ee_rasimu_auto"); } catch (e) {}
      const raw = localStorage.getItem(KEY); if (!raw) return;
      const d = JSON.parse(raw);
      if (!d._ts || Date.now() - d._ts > 3 * 86400000) { localStorage.removeItem(KEY); return; }
      if (!auto) return ask(d);
      apply(d); rerender(); banner(d._ts);
    } catch (e) {}
  }
  // kila mabadiliko ya skrini na kila herufi inayoandikwa -> hifadhi
  const _rerender = rerender;
  rerender = function () { const r = _rerender.apply(this, arguments); save(); return r; };
  document.addEventListener("input", later, true);
  document.addEventListener("change", later, true);
  document.addEventListener("click", later, true);
  window.addEventListener("pagehide", save);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") save(); });
  // onyo la browser ukijaribu kurefresh/kufunga wakati kuna kazi haijahifadhiwa
  window.addEventListener("beforeunload", (e) => { save(); if (dirty() && !window.__eeReloading) { e.preventDefault(); e.returnValue = ""; } });
  window.__rasimuSave = save; window.__rasimuDirty = dirty;
  restore();
})();

/* =====================================================================
   📱 VIFAA: kila kifaa kinachotumia mfumo, kiliingia/kilitoka saa ngapi,
   kiko hewani sasa, ubora wa internet yake, na kama kina data
   zinazosubiri kutumwa. Pia onyo la "internet dhaifu - usirefreshi".
   Kila kifaa kinaandika hati moja ndogo (dev_<id>) kila dakika 3.
   ===================================================================== */
const DEV = (function () {
  const APP = "Wadai";
  let id; try { id = localStorage.getItem("ee_dev_id"); if (!id) { id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); localStorage.setItem("ee_dev_id", id); } } catch (e) { id = "dtemp" + Math.random().toString(36).slice(2, 7); }
  const ua = navigator.userAgent || "";
  const type = /iPad|Tablet|SM-T|Tab\b/i.test(ua) ? "Tablet" : /Mobi|Android|iPhone/i.test(ua) ? "Simu" : "Kompyuta";
  const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iPhone" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "Mac" : /Linux/i.test(ua) ? "Linux" : "";
  const br = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "";
  const st = { list: {}, writeMs: null, lastBeat: 0, hiddenAt: 0 };
  const SKEY = "ee_dev_sessions:" + APP;
  let sessions = []; try { sessions = JSON.parse(localStorage.getItem(SKEY) || "[]"); } catch (e) {}
  function newSession() { sessions.push({ in: Date.now(), out: null }); sessions = sessions.slice(-12); try { localStorage.setItem(SKEY, JSON.stringify(sessions)); } catch (e) {} }
  function endSession() { const s = sessions[sessions.length - 1]; if (s && !s.out) s.out = Date.now(); try { localStorage.setItem(SKEY, JSON.stringify(sessions)); } catch (e) {} }
  newSession();
  const label = () => { try { return localStorage.getItem("ee_dev_label") || ""; } catch (e) { return ""; } };
  function net() { const c = navigator.connection || {}; return { online: navigator.onLine !== false, type: c.effectiveType || null, rtt: c.rtt != null ? c.rtt : null, down: c.downlink != null ? c.downlink : null, writeMs: (st.writeAt && Date.now() - st.writeAt < 240000) ? st.writeMs : null }; }
  function quality(n) {
    if (!n || n.online === false) return "offline";
    if (n.type === "slow-2g" || n.type === "2g" || (n.rtt != null && n.rtt > 900) || (n.writeMs != null && n.writeMs > 5000)) return "dhaifu";
    if (n.type === "3g" || (n.rtt != null && n.rtt > 350) || (n.writeMs != null && n.writeMs > 2000)) return "wastani";
    return "nzuri";
  }
  const ref = () => { const c = colRef; return c ? c.doc("dev_" + id) : null; };
  function beat(extra) {
    const r = ref(); if (!r) return;
    const t0 = Date.now(); st.lastBeat = t0;
    const doc = { kind: "device", id, app: APP, label: label(), type, os, browser: br, user: "" || "", ver: APP_VERSION, lastSeen: t0, online: true, leftAt: null,
      sessionStart: (sessions[sessions.length - 1] || {}).in || t0, sessions, net: net(), pending: !!((UI.sync && UI.sync.pending)), ...(extra || {}) };
    const wasOn = navigator.onLine !== false;   // kasi inapimwa tu ikiwa ilianza na internet (si muda wa kusubiri offline)
    r.set(doc, { merge: true }).then(() => { if (wasOn && navigator.onLine !== false) { st.writeMs = Date.now() - t0; st.writeAt = Date.now(); } }).catch(() => {});
  }
  function leave() { endSession(); beat({ online: false, leftAt: Date.now() }); }
  setInterval(() => { if (document.visibilityState !== "hidden") beat(); }, 180000);
  (function first(n) { if (ref()) beat(); else if (n < 40) setTimeout(() => first(n + 1), 3000); })(0);
  window.addEventListener("online", () => { st.writeMs = null; st.writeAt = 0; try { db.enableNetwork().catch(() => {}); } catch (e) {} beat(); setTimeout(banner, 300); });
  window.addEventListener("offline", () => { st.writeMs = null; banner(); });
  window.addEventListener("pagehide", leave);
  window.addEventListener("beforeunload", (e) => { if (((UI.sync && UI.sync.pending) || anyPending()) && !window.__eeReloading) { e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") { st.hiddenAt = Date.now(); leave(); }
    else { if (Date.now() - st.hiddenAt > 10 * 60000) newSession(); else { const s = sessions[sessions.length - 1]; if (s) s.out = null; } beat(); }
  });
  function load(docs) { const L = {}; Object.keys(docs).forEach((k) => { if (k.startsWith("dev_") && docs[k] && docs[k].kind === "device") L[docs[k].id || k.slice(4)] = docs[k]; }); st.list = L; }

  // ---------- onyo la internet dhaifu (nje ya #app, halifutwi na render)
  function banner() {
    const q = eeOffline() ? "offline" : quality(net()); const rawPend = !!((UI.sync && UI.sync.pending));
    if (rawPend) { if (!st.pendSince) st.pendSince = Date.now(); } else st.pendSince = 0;
    const pend = rawPend && Date.now() - st.pendSince > 15000;   // data zimekaa >15s bila kufika (si kila mauzo madogo)
    let b = document.getElementById("dev-net-bar");
    if (q !== "offline" && q !== "dhaifu" && !pend) { if (b) b.remove(); return; }
    if (q !== "offline" && Date.now() - st.lastBeat > 30000) beat();   // pima kasi upya kila 30s wakati kuna tatizo
    if (!b) { b = document.createElement("div"); b.id = "dev-net-bar"; b.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:9998;padding:7px 12px;font:13px system-ui,sans-serif;text-align:center;color:#111"; document.body.appendChild(b); }
    b.style.background = q === "offline" ? "#fca5a5" : "#fde68a";
    const msg = (q === "offline" ? "📵 Hakuna mtandao — HUWEZI KUHIFADHI mpaka mtandao urudi. Ulichoandika hakipotei, kiko hapa hapa. USIREFRESH."
      : q === "dhaifu" ? "📶 Internet dhaifu - USIREFRESH. Kazi yako inahifadhiwa kwenye kifaa hiki na itatumwa yenyewe."
      : "⏳ Data zinachelewa kufika cloud - acha mfumo wazi.") + (pend ? " (⏳ kuna data zinasubiri kutumwa)" : "");
    if (b.dataset.msg !== msg) {
      b.dataset.msg = msg; b.textContent = msg + " ";
      if (q !== "offline") { const k = document.createElement("button"); k.textContent = "🔄 Tuma sasa"; k.style.cssText = "margin-left:6px;border:1px solid #111;background:#fff;border-radius:6px;padding:2px 8px;font:12px system-ui;cursor:pointer"; k.onclick = () => DEV.flush(); b.appendChild(k); }
    }
  }
  setInterval(banner, 5000); setTimeout(banner, 1500);

  // ---------- jopo la Settings
  const T = (t) => t ? new Date(t).toLocaleString("sw-TZ", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
  const ago = (t) => { if (!t) return "—"; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "sasa hivi" : m < 60 ? `dakika ${m} zilizopita` : m < 1440 ? `saa ${Math.round(m / 60)} zilizopita` : `siku ${Math.round(m / 1440)} zilizopita`; };
  const E = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const QL = { nzuri: "🟢 Nzuri", wastani: "🟡 Wastani", dhaifu: "🔴 Dhaifu", offline: "⚫ Hakuna" };
  function panel() {
    const me = id, now = Date.now();
    const rows = Object.values(st.list).sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
    const isOn = (d) => d.online && now - (d.lastSeen || 0) < 7 * 60000;
    const body = rows.map((d) => {
      const on = isOn(d), q = on ? quality(d.net) : "offline";
      const name = d.label || `${d.type || "Kifaa"} · ${d.os || ""} ${d.browser || ""}`.trim();
      const ses = (d.sessions || []).slice().reverse().slice(0, 8).map((s) => `<div>▸ ${T(s.in)} → ${s.out ? T(s.out) : (on ? "<b>bado yupo</b>" : "—")}</div>`).join("");
      return `<tr style="border-top:1px solid rgba(127,127,127,.2)">
        <td style="padding:8px 6px"><b>${E(name)}</b>${d.id === me ? ' <span style="color:#10b981">(hiki)</span>' : ""}<div style="font-size:11px;opacity:.7">${E(d.app)}${d.user ? " · " + E(d.user) : ""} · ${E(d.ver || "")}</div>
          ${ses ? `<details style="font-size:11px;opacity:.85;margin-top:4px"><summary>Historia ya kuingia/kutoka</summary>${ses}</details>` : ""}</td>
        <td style="padding:8px 6px;white-space:nowrap">${T(d.sessionStart)}</td>
        <td style="padding:8px 6px;white-space:nowrap">${on ? "<b style='color:#10b981'>🟢 Yupo sasa</b>" : "⚪ Alitoka " + T(d.leftAt || d.lastSeen)}<div style="font-size:11px;opacity:.7">alionekana ${ago(d.lastSeen)}</div></td>
        <td style="padding:8px 6px;white-space:nowrap">${on ? QL[q] : "—"}<div style="font-size:11px;opacity:.7">${on ? "" : "mara ya mwisho: "}${d.net && d.net.type ? E(d.net.type) : ""}${d.net && d.net.rtt != null ? " · " + d.net.rtt + "ms" : ""}${d.net && d.net.writeMs != null ? " · kuhifadhi " + (d.net.writeMs / 1000).toFixed(1) + "s" : ""}</div></td>
        <td style="padding:8px 6px;white-space:nowrap">${d.pending ? "⏳ Zinasubiri kutumwa" : "✓ Zimefika"}</td>
        <td style="padding:8px 6px">${d.id === me ? `<button class="btn btn-ghost" style="padding:4px 8px;font-size:12px" onclick="DEV.rename()">✏️ Jina</button>` : `<button class="btn btn-ghost" style="padding:4px 8px;font-size:12px" onclick="DEV.remove('${E(d.id)}')">Ondoa</button>`}</td></tr>`;
    }).join("");
    const myQ = quality(net());
    return `<div class="panel settings-panel" style="margin-top:16px"><h3>📱 Vifaa vinavyotumia mfumo</h3>
      <p style="font-size:12.5px;margin:4px 0 10px">Kifaa hiki: internet ${QL[myQ]}${st.writeMs != null ? " · kuhifadhi kunachukua " + (st.writeMs / 1000).toFixed(1) + "s" : ""} · ${(UI.sync && UI.sync.pending) ? "⏳ kuna data zinasubiri kutumwa" : "✓ data zote zimefika cloud"}
        <button class="btn btn-ghost" style="padding:4px 10px;font-size:12px;margin-left:6px" onclick="DEV.flush()">🔄 Tuma data sasa</button></p>
      <div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;opacity:.7"><th style="padding:6px">Kifaa</th><th style="padding:6px">Aliingia</th><th style="padding:6px">Hali / alitoka</th><th style="padding:6px">Internet</th><th style="padding:6px">Data</th><th></th></tr></thead>
      <tbody>${body || `<tr><td colspan="6" style="padding:10px;opacity:.7">Bado hakuna taarifa - vifaa vitaonekana baada ya kufunguliwa (dakika 1).</td></tr>`}</tbody></table></div>
      <p style="font-size:11.5px;opacity:.7;margin-top:8px">"Yupo sasa" = kimeonekana ndani ya dakika 7. Internet: Nzuri / Wastani / Dhaifu kwa kasi halisi ya kuhifadhi data. Kifaa kikiwa na data "zinasubiri", kisizimwe wala kufuta browser mpaka zifike.</p></div>`;
  }
  function rename() { const v = prompt("Jina la kifaa hiki (mf. Simu ya Juma, Computer ya duka):", label()); if (v == null) return; try { localStorage.setItem("ee_dev_label", v.trim().slice(0, 40)); } catch (e) {} beat(); setTimeout(() => rerender(), 400); }
  function remove(did) { if (!confirm("Ondoa kifaa hiki kwenye orodha? (Kikitumika tena kitaonekana tena.)")) return; const c = colRef; if (c) c.doc("dev_" + did).delete().catch(() => {}); }
  function flush() {
    const el = document.getElementById("dev-flush-msg");
    const done = (m) => alert(m);
    if (navigator.onLine === false) return done("Hakuna internet sasa. Data ziko salama kwenye kifaa hiki na zitatumwa yenyewe internet ikirudi - usifute browser wala app.");
    try { db.enableNetwork().catch(() => {}); } catch (e) {}
    try { mergeFlush(); } catch (e) {}
    const t = setTimeout(() => done("Bado inatuma (internet ni dhaifu). Acha app wazi - itamaliza yenyewe."), 15000);
    db.waitForPendingWrites().then(() => { clearTimeout(t); beat(); done("✅ Data zote zimefika cloud."); }).catch(() => { clearTimeout(t); done("Imeshindwa kuthibitisha - jaribu tena baadaye."); });
  }
  return { id, load, panel, beat, rename, remove, flush, quality, net };
})();

/* =====================================================================
   🔎 MAJINA YANAYOFANANA ("sporket bm 150" / "Sporket BM150" / "sprocket bm 150")
   Ukipokea mzigo, system inakuuliza jina lipi ni sahihi. Ukichagua, unaweza kufuta
   yaliyobaki MAZIMA: stock yao inahamia kwenye jina sahihi, mauzo ya zamani yanabadilishwa
   jina kuwa la sahihi, na jina baya linaondoka Products, Dukani, Godown na picha.
   ===================================================================== */
function simKey(n) { return String(n || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function simDigits(n) { return (String(n || "").match(/\d+/g) || []).join(","); }
function editDist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); best = Math.min(best, cur[j]); }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
// namba lazima zifanane (BM 150 si sawa na BM 125); herufi zinaweza kutofautiana kidogo
function namesSimilar(a, b) {
  const ka = simKey(a), kb = simKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  if (simDigits(a) !== simDigits(b)) return false;
  const L = Math.min(ka.length, kb.length);
  if (L < 5) return false;
  return editDist(ka, kb, L >= 10 ? 2 : 1) <= (L >= 10 ? 2 : 1);
}
// majina yote tofauti yaliyopo (Products + Dukani + Godown), moja kwa kila jina
function allNameEntries() {
  const m = new Map();
  const add = (name) => { const k = normName(name); if (!k) return; if (!m.has(k)) m.set(k, { name: String(name).trim(), key: k }); };
  STATE.products.forEach((p) => { if (!p.deleted) add(p.name); });
  STATE.stockItems.forEach((it) => add(it.name));
  return [...m.values()];
}
function nameStock(key) {
  let d = 0, g = 0, found = false;
  STATE.stockItems.forEach((it) => { if (normName(it.name) === key) { found = true; if ((it.store || "dukani") === "godown") g += qtyOf(it.id); else d += qtyOf(it.id); } });
  return { d, g, found };
}
// majina yanayofanana na `name` (pamoja na jina lenyewe kama lipo) — zikiwa 2+ ni lazima kuchagua
function similarGroup(name) {
  const k = normName(name);
  if (!k) return [];
  return allNameEntries().filter((e) => e.key === k || namesSimilar(e.name, name));
}
// makundi yote ya majina yanayojirudia (kwa ukurasa wa Products)
function allSimilarGroups() {
  const list = allNameEntries();
  const buckets = {};
  list.forEach((e) => { (buckets[simDigits(e.name)] = buckets[simDigits(e.name)] || []).push(e); });
  const parent = new Map(list.map((e) => [e.key, e.key]));
  const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
  Object.values(buckets).forEach((b) => {
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (namesSimilar(b[i].name, b[j].name)) parent.set(find(b[i].key), find(b[j].key));
  });
  const groups = {};
  list.forEach((e) => { (groups[find(e.key)] = groups[find(e.key)] || []).push(e); });
  return Object.values(groups).filter((g) => g.length > 1).sort((a, b) => a[0].name.localeCompare(b[0].name));
}
function simChoiceLabel(e) {
  const s = nameStock(e.key);
  return `${esc(e.name)} <span style="font-size:10.5px;color:#8290a4">· ${s.found ? `Dukani ${s.d} · Godown ${s.g}` : "Products tu"}</span>`;
}

// ---------- ndani ya fomu ya Pokea Mzigo ----------
function deliverySimBox(r) {
  if (!r.name || !r.name.trim()) return "";
  if (r.simOk) {
    const others = (r.simOthers || []).filter((n) => STATE.products.some((p) => !p.deleted && normName(p.name) === normName(n)) || STATE.stockItems.some((it) => normName(it.name) === normName(n)));
    if (!others.length) return "";
    return `<div style="border:1px solid #10b981;background:rgba(16,185,129,.08);border-radius:8px;padding:8px 10px;margin:0 0 8px;font-size:12px">
      ✅ Umechagua <b>${esc(r.name)}</b>. Majina mengine yanayofanana: ${others.map((n) => `<b>${esc(n)}</b>`).join(", ")}
      <div style="margin-top:6px"><button class="btn btn-sm" style="background:#dc2626;color:#fff" onclick="mergeSimilarNames(${esc(JSON.stringify(r.name))}, ${esc(JSON.stringify(others))})">🗑️ Futa yaliyobaki (stock yao inahamia "${esc(r.name)}")</button></div></div>`;
  }
  const g = similarGroup(r.name);
  if (g.length < 2) return "";
  return `<div style="border:2px solid #f59e0b;background:rgba(245,158,11,.10);border-radius:8px;padding:8px 10px;margin:0 0 8px;font-size:12.5px">
    <b>⚠️ Bidhaa hizi zinafanana — ni ipi sahihi?</b>
    <div style="display:flex;flex-direction:column;gap:4px;margin:6px 0">
      ${g.map((e) => `<button class="btn btn-sm btn-ghost" style="text-align:left" onclick="pickSimilarName(${esc(JSON.stringify(r.id))}, ${esc(JSON.stringify(e.name))})">○ ${simChoiceLabel(e)}</button>`).join("")}
    </div>
    <button class="btn btn-sm btn-ghost" onclick="pickSimilarName(${esc(JSON.stringify(r.id))}, null)">➕ Hii ni bidhaa MPYA kabisa (jina "${esc(r.name)}" ni sahihi)</button>
  </div>`;
}
function pickSimilarName(rowId, name) {
  const f = UI.stockForm; if (!f) return;
  const r = f.rows.find((x) => x.id === rowId); if (!r) return;
  if (name) {
    const g = similarGroup(r.name);
    r.name = name; r.price = ""; r.limit = "";
    r.simOthers = g.map((e) => e.name).filter((n) => normName(n) !== normName(name));
  } else r.simOthers = [];
  r.simOk = true;
  onDeliveryItemChange(rowId);
}

// ---------- kuunganisha: jina sahihi linabaki, mengine yanafutika mazima ----------
function mergeSimilarNames(keepName, dropNames, noAsk) {
  const keepN = normName(keepName);
  const dropN = new Set((dropNames || []).map(normName).filter((k) => k && k !== keepN));
  if (!dropN.size) return;
  const allN = new Set([keepN, ...dropN]);
  const moving = [...dropN].map((k) => { const s = nameStock(k); return s.found ? ` (Dukani ${s.d}, Godown ${s.g})` : ""; });
  if (!noAsk && !confirm(`Futa majina haya MAZIMA na ubaki na "${keepName}" tu?\n\n${[...dropN].map((k, i) => "• " + ((dropNames.find((n) => normName(n) === k)) || k) + moving[i]).join("\n")}\n\n✔ Stock yao inahamia "${keepName}"\n✔ Mauzo ya zamani yanabadilishwa jina kuwa "${keepName}"\n✔ Yanaondoka Products, Dukani, Godown na picha zake\n\nHaiwezi kurudishwa.`)) return;

  const today = todayStr();
  const remap = new Map();   // id ya bidhaa inayofutwa -> id ya inayobaki
  ["dukani", "godown"].forEach((store) => {
    const group = STATE.stockItems.filter((it) => (it.store || "dukani") === store && allN.has(normName(it.name)));
    if (!group.length) return;
    let keep = group.filter((it) => normName(it.name) === keepN).sort((a, b) => qtyOf(b.id) - qtyOf(a.id))[0] || group.sort((a, b) => qtyOf(b.id) - qtyOf(a.id))[0];
    const others = group.filter((it) => it.id !== keep.id);
    const lim = [keep, ...others].map((x) => x.lowStockLimit).find((v) => v != null && v !== "");
    const bp = [keep, ...others].map((x) => x.buyPrice).find((v) => v != null && v !== "");
    others.forEach((o) => {
      remap.set(o.id, keep.id);
      // mauzo ya POS ya jina hili (hati zake hazibadilishwi hapa) — idadi yao inatolewa kwenye inayobaki
      let pos = 0;
      (STATE.posSales || []).forEach((s) => (s.items || []).forEach((i) => { if (i.itemId === o.id) pos += Number(i.qty) || 0; }));
      if (pos) STATE.stockMovements.push({ id: uid(), itemId: keep.id, type: "out", qty: pos, supplier: "Kuunganisha: mauzo ya POS ya " + o.name, date: today, hidden: true });
    });
    STATE.stockItems = STATE.stockItems.filter((it) => !others.some((o) => o.id === it.id))
      .map((it) => (it.id === keep.id ? { ...it, name: keepName, lowStockLimit: it.lowStockLimit ?? lim ?? null, buyPrice: it.buyPrice != null && it.buyPrice !== "" ? it.buyPrice : bp } : it));
  });
  // idadi zote (mzigo, mauzo, dispatch) zinahamia kwenye bidhaa inayobaki
  STATE.stockMovements = STATE.stockMovements.map((m) => (remap.has(m.itemId) ? { ...m, itemId: remap.get(m.itemId) } : m));
  // mauzo ya zamani: jina jipya (2b)
  STATE.sales = STATE.sales.map((s) => (remap.has(s.itemId) || allN.has(normName(s.itemName)) ? { ...s, itemId: remap.get(s.itemId) || s.itemId, itemName: allN.has(normName(s.itemName)) ? keepName : s.itemName } : s));
  STATE.deliveries = STATE.deliveries.map((d) => (d.rows || []).some((r) => remap.has(r.itemId) || allN.has(normName(r.name)))
    ? { ...d, rows: d.rows.map((r) => ({ ...r, itemId: remap.get(r.itemId) || r.itemId, name: allN.has(normName(r.name)) ? keepName : r.name })) } : d);
  let entriesChanged = false;
  STATE.entries = STATE.entries.map((e) => {
    if (!e.charges || !e.charges.some((c) => (c.items || []).some((i) => dropN.has(normName(i.name))))) return e;
    entriesChanged = true;
    return { ...e, charges: e.charges.map((c) => ({ ...c, items: (c.items || []).map((i) => (dropN.has(normName(i.name)) ? { ...i, name: keepName } : i)) })) };
  });
  // Products: moja tu inabaki, mengine yanafutika kabisa (hata yaliyo kwenye trash)
  const prods = STATE.products.filter((p) => allN.has(normName(p.name)));
  if (prods.length) {
    const keepP = prods.find((p) => !p.deleted && normName(p.name) === keepN) || prods.find((p) => !p.deleted) || prods[0];
    const pick = (k) => [keepP, ...prods].map((p) => p[k]).find((v) => v != null && v !== "" && v !== 0);
    const merged = { ...keepP, name: keepName, deleted: false, price: keepP.price || pick("price") || 0, buyPrice: keepP.buyPrice != null && keepP.buyPrice !== "" ? keepP.buyPrice : pick("buyPrice") };
    if (merged.buyPrice === undefined) delete merged.buyPrice;
    STATE.products = STATE.products.filter((p) => !allN.has(normName(p.name)) || p.id === keepP.id).map((p) => (p.id === keepP.id ? merged : p));
  } else STATE.products.push({ id: uid(), name: keepName, price: 0 });
  invalidateStock(); invalidateLookups();
  saveAtomic(["stockItems", "stockMovements", "products", "sales", "deliveries"].concat(entriesChanged ? ["entries"] : []));

  // mauzo ya POS: majina yabadilishwe (kwa ripoti), picha: hamisha kama inayobaki haina
  try {
    const batch = db.batch(); let n = 0;
    (STATE.posSales || []).forEach((s) => {
      if (!s || !s.id || !(s.items || []).some((i) => dropN.has(normName(i.name)))) return;
      batch.set(colRef.doc("possale_" + s.id), { items: s.items.map((i) => (dropN.has(normName(i.name)) ? { ...i, name: keepName } : i)) }, { merge: true }); n++;
    });
    const keepDoc = imgDocId(keepName);
    let keepPhoto = photoOf(keepName);
    [...dropN].forEach((k) => {
      const nm = (dropNames.find((x) => normName(x) === k)) || k;
      const ph = photoOf(nm), id = imgDocId(nm);
      if (id === keepDoc) return;
      if (ph && !keepPhoto) { batch.set(colRef.doc(keepDoc), { name: keepName, key: imgKey(keepName), data: ph, at: Date.now() }); keepPhoto = ph; n++; }
      if (ph) { batch.delete(colRef.doc(id)); n++; }
    });
    if (n) batch.commit().catch(onSaveError);
  } catch (e) {}

  // fomu ya mzigo iliyo wazi: safisha
  if (UI.stockForm) UI.stockForm.rows.forEach((r) => { if (dropN.has(normName(r.name))) r.name = keepName; if (r.simOthers) r.simOthers = r.simOthers.filter((x) => !dropN.has(normName(x))); });
  if (UI.simGroups) { UI.simGroups = allSimilarGroups(); UI.simDel = {}; UI.simKeep = {}; }
  eeToast(`✅ Imeunganishwa: sasa ni "${keepName}" tu.`);
  rerender();
}

// ---------- ukurasa wa Products: tafuta makundi yote, chagua (✓) unazotaka kufuta ----------
function simSel(gi) { UI.simDel = UI.simDel || {}; return (UI.simDel[gi] = UI.simDel[gi] || {}); }
function simToggle(gi, name, on) { const s = simSel(gi); if (on) s[name] = true; else delete s[name]; rerender(); }
// jina litakalobaki (linapokea stock ya zilizofutwa): uliyochagua, au la kwanza ambalo halifutwi
function simKeepOf(gi, g) {
  const del = simSel(gi), left = g.filter((e) => !del[e.name]);
  const k = (UI.simKeep || {})[gi];
  return left.find((e) => e.name === k) ? k : left.length ? left[0].name : null;
}
function simDeleteGroup(gi) {
  const g = (UI.simGroups || [])[gi]; if (!g) return;
  const drops = g.filter((e) => simSel(gi)[e.name]).map((e) => e.name);
  const keep = simKeepOf(gi, g);
  if (!drops.length) return eeToast("Chagua (✓) jina unalotaka kufuta kwanza.", true);
  if (!keep) return eeToast("Acha angalau jina MOJA lisifutwe — ndilo litakalopokea stock.", true);
  mergeSimilarNames(keep, drops);
}
function simDeleteAll() {
  const jobs = (UI.simGroups || []).map((g, gi) => ({ g, gi, drops: g.filter((e) => simSel(gi)[e.name]).map((e) => e.name), keep: simKeepOf(gi, g) })).filter((j) => j.drops.length);
  if (!jobs.length) return eeToast("Hujachagua (✓) jina lolote la kufuta.", true);
  if (jobs.some((j) => !j.keep)) return eeToast("Kila kundi lazima libaki na jina MOJA lisilofutwa.", true);
  if (!confirm(`Futa majina ${jobs.reduce((a, j) => a + j.drops.length, 0)} uliyochagua MAZIMA?\n\n${jobs.map((j) => "• " + j.drops.join(", ") + "  →  stock inahamia \"" + j.keep + "\"").join("\n")}\n\nMauzo ya zamani yanabadilishwa jina. Haiwezi kurudishwa.`)) return;
  jobs.forEach((j) => mergeSimilarNames(j.keep, j.drops, true));
}
function renderSimilarPanel() {
  const groups = UI.simGroups;
  const totalSel = (groups || []).reduce((a, g, gi) => a + g.filter((e) => simSel(gi)[e.name]).length, 0);
  return `<div class="panel" style="margin-top:12px;border:2px solid #f59e0b">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <h3 style="margin:0">🔎 Majina yanayofanana${groups && groups.length ? ` (makundi ${groups.length})` : ""}</h3>
      <button class="btn btn-sm btn-primary" onclick="UI.simGroups=allSimilarGroups();UI.simDel={};UI.simKeep={};rerender();">${groups ? "🔄 Tafuta upya" : "🔎 Tafuta majina yanayojirudia"}</button>
    </div>
    ${!groups ? `<p style="font-size:12px;color:#6b7280;margin:6px 0 0">Mfano: "sporket bm 150" na "Sporket BM150". Weka alama ✓ kwenye majina unayotaka kufuta — stock yao inahamia kwenye jina linalobaki.</p>`
    : !groups.length ? `<p class="settings-msg ok">✅ Hakuna majina yanayojirudia.</p>`
    : `<p style="font-size:12px;color:#6b7280;margin:6px 0">Weka ✓ kwenye majina unayotaka <b>kufuta</b>. Ambayo huja-✓ yanabaki. Stock ya yaliyofutwa inahamia kwenye jina lenye ⭐.</p>
      ${groups.map((g, gi) => {
        const del = simSel(gi), keep = simKeepOf(gi, g), n = g.filter((e) => del[e.name]).length;
        return `<div style="border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-top:8px">
          ${g.map((e) => {
            const on = !!del[e.name], isKeep = !on && e.name === keep;
            return `<div style="display:flex;gap:8px;align-items:center;font-size:12.5px;padding:4px 6px;border-radius:6px;${on ? "background:rgba(220,38,38,.10);text-decoration:line-through;" : isKeep ? "background:rgba(16,185,129,.10);" : ""}">
              <label style="display:flex;gap:6px;align-items:center;cursor:pointer;flex:1"><input type="checkbox" ${on ? "checked" : ""} onchange="simToggle(${gi}, ${esc(JSON.stringify(e.name))}, this.checked)"> ${on ? "🗑️" : ""} ${simChoiceLabel(e)}</label>
              ${on ? "" : isKeep ? `<span style="font-size:11px;font-weight:700;color:#059669">⭐ linabaki</span>` : `<button class="btn btn-sm btn-ghost" style="padding:2px 8px;font-size:11px" onclick="UI.simKeep=UI.simKeep||{};UI.simKeep[${gi}]=${esc(JSON.stringify(e.name))};rerender();">⭐ Fanya hili libaki</button>`}
            </div>`;
          }).join("")}
          ${n ? `<button class="btn btn-sm" style="margin-top:6px;background:#dc2626;color:#fff" onclick="simDeleteGroup(${gi})">🗑️ Futa ${n} niliyochagua → stock inahamia "${esc(keep || "?")}"</button>` : ""}
        </div>`;
      }).join("")}
      ${totalSel ? `<div style="position:sticky;bottom:44px;margin-top:10px;text-align:center"><button class="btn" style="background:#dc2626;color:#fff;font-weight:800;box-shadow:0 6px 20px rgba(0,0,0,.3)" onclick="simDeleteAll()">🗑️ Futa YOTE niliyochagua (${totalSel})</button></div>` : ""}`}
  </div>`;
}
// ---------- ukurasa wa Products: bidhaa zenye stock 0 (Dukani + Godown), chagua (✓) na ufute ----------
/* Orodha ya bidhaa zenye stock 0. Inajumuisha pia bidhaa za stock ambazo HAZIPO kwenye Products.
   scope: "both" = Dukani + Godown zote 0 · "dukani" = Dukani 0 · "godown" = Godown 0 */
function zeroStockList(scope) {
  scope = scope || UI.zeroScope || "both";
  const by = new Map();
  const get = (name) => { const k = simKey(name); if (!k) return null; /* "Chain Kit BM-150" = "chain kit bm150" */ let r = by.get(k); if (!r) { r = { id: k, name: String(name).trim(), pid: null, inProducts: false, d: 0, g: 0, dIds: [], gIds: [] }; by.set(k, r); } return r; };
  STATE.products.forEach((p) => { if (p.deleted) return; const r = get(p.name); if (r) { r.inProducts = true; r.pid = r.pid || p.id; r.name = String(p.name).trim(); } });
  STATE.stockItems.forEach((it) => { const r = get(it.name); if (!r) return; if ((it.store || "dukani") === "godown") { r.g += qtyOf(it.id); r.gIds.push(it.id); } else { r.d += qtyOf(it.id); r.dIds.push(it.id); } });
  const all = [...by.values()].map((r) => ({ ...r, everStock: r.dIds.length + r.gIds.length > 0 }));
  let out = all.filter((r) => scope === "dukani" ? r.dIds.length && r.d <= 0 : scope === "godown" ? r.gIds.length && r.g <= 0 : r.d + r.g <= 0);
  // jina la Products ambalo stock yake iko kwa jina linalotofautiana kidogo (mfano "sporket"/"sprocket") — HAIJAISHA, ni jina tu
  const hidden = [];
  if (scope === "both") {
    const withStock = {};
    all.forEach((r) => { if (r.d + r.g > 0) (withStock[simDigits(r.name)] = withStock[simDigits(r.name)] || []).push(r); });
    out = out.filter((r) => {
      const twin = (withStock[simDigits(r.name)] || []).find((w) => namesSimilar(w.name, r.name));
      if (twin) { hidden.push({ name: r.name, twin: twin.name, qty: twin.d + twin.g }); return false; }
      return true;
    });
  }
  UI.zeroTwins = hidden;
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
function zeroVisible() {
  const q = (UI.zeroSearch || "").trim().toLowerCase(), f = (UI.zeroScope || "both") === "both" ? UI.zeroFilter || "all" : "all";
  return (UI.zeroList || []).filter((x) => (f === "all" || (f === "was" ? x.everStock : f === "never" ? !x.everStock : !x.inProducts)) && (!q || x.name.toLowerCase().includes(q)));
}
function zeroScope(sc) { UI.zeroScope = sc; UI.zeroFilter = "all"; UI.zeroSel = {}; UI.zeroLimit = 100; UI.zeroList = zeroStockList(sc); try { UI.zeroLost = new Set(fullAudit().lost.map((x) => simKey(x.r.name))); } catch (e) { UI.zeroLost = null; } rerender(); }
function zeroToggle(id, on) { UI.zeroSel = UI.zeroSel || {}; if (on) UI.zeroSel[id] = true; else delete UI.zeroSel[id]; rerender(); }
function zeroSelectVisible(on) { UI.zeroSel = UI.zeroSel || {}; zeroVisible().forEach((x) => { if (on) UI.zeroSel[x.id] = true; else delete UI.zeroSel[x.id]; }); rerender(); }
// futa MAZIMA: Products + Dukani + Godown + picha. Mauzo ya zamani yanabaki kama yalivyo.
// futa: "Zote 0" = MAZIMA (Products + Dukani + Godown + picha). "Dukani 0"/"Godown 0" = stoo hiyo tu, Products inabaki.
function deleteZeroSelected() {
  const scope = UI.zeroScope || "both";
  const sel = UI.zeroSel || {};
  const list = (UI.zeroList || []).filter((x) => sel[x.id]);
  if (!list.length) return eeToast("Hujachagua (✓) bidhaa yoyote.", true);
  const fresh = new Map(zeroStockList(scope).map((x) => [x.id, x]));   // bado ni 0? (huenda mzigo umeingia sasa hivi)
  const go = list.filter((x) => fresh.has(x.id)).map((x) => fresh.get(x.id));
  const skipped = list.length - go.length;
  if (!go.length) return eeToast("Bidhaa ulizochagua zina stock sasa — hazijafutwa.", true);
  const where = scope === "dukani" ? "Dukani tu (Products na Godown zinabaki)" : scope === "godown" ? "Godown tu (Products na Dukani zinabaki)" : "Products, Dukani, Godown na picha zake";
  if (!confirm(`Futa bidhaa ${go.length} zenye stock 0?\n\n${go.slice(0, 15).map((x) => "• " + x.name).join("\n")}${go.length > 15 ? `\n… na nyingine ${go.length - 15}` : ""}\n\n✔ Zinaondoka: ${where}\n✔ Mauzo ya zamani yanabaki kama yalivyo\n\nHaiwezi kurudishwa.`)) return;
  const itemIds = new Set();
  go.forEach((x) => (scope === "godown" ? x.gIds : scope === "dukani" ? x.dIds : x.dIds.concat(x.gIds)).forEach((id) => itemIds.add(id)));
  const keys = new Set(go.map((x) => x.id));
  if (scope === "both") STATE.products = STATE.products.filter((p) => !keys.has(simKey(p.name)));
  STATE.stockItems = STATE.stockItems.filter((it) => !itemIds.has(it.id));
  STATE.stockMovements = STATE.stockMovements.filter((m) => !itemIds.has(m.itemId));
  // kumbukumbu za mizigo zinabaki (historia), ila hazielekezi tena kwenye bidhaa iliyofutwa — ukaguzi hautairudisha
  STATE.deliveries = STATE.deliveries.map((d) => (d.rows || []).some((r) => itemIds.has(r.itemId)) ? { ...d, rows: d.rows.map((r) => (itemIds.has(r.itemId) ? { ...r, itemId: null, movementId: null } : r)) } : d);
  invalidateStock(); invalidateLookups();
  saveAtomic((scope === "both" ? ["products"] : []).concat(["stockItems", "stockMovements", "deliveries"]));
  if (scope === "both") try {
    const batch = db.batch(); let n = 0;
    go.forEach((x) => { if (photoOf(x.name)) { batch.delete(colRef.doc(imgDocId(x.name))); n++; } });
    if (n) batch.commit().catch(onSaveError);
  } catch (e) {}
  UI.zeroSel = {}; UI.zeroList = zeroStockList(scope);
  eeToast(`✅ Bidhaa ${go.length} zimefutwa.${skipped ? ` (${skipped} hazikufutwa — zina stock sasa)` : ""}`);
  rerender();
}
function zeroPrintData() {
  const vis = zeroVisible(), sc = UI.zeroScope || "both", f = sc === "both" ? UI.zeroFilter || "all" : "all";
  const title = { both: "Dukani + Godown zote 0", dukani: "Dukani 0", godown: "Godown 0" }[sc]
    + (f !== "all" ? " · " + { was: "Zilikuwa na stock", never: "Hazijawahi kuingia stock", nop: "Hazipo Products" }[f] : "")
    + (UI.zeroSearch ? " · Utafutaji: " + UI.zeroSearch : "");
  const price = (x) => { const p = productByName(x.name); return p && Number(p.price) ? Math.round(Number(p.price)).toLocaleString("en-US") : x.inProducts ? "-" : "Haipo Products"; };
  return { vis, title, rows: vis.map((x, i) => [i + 1, x.name, x.dIds.length ? x.d : "-", x.gIds.length ? x.g : "-", x.everStock ? "Imeisha" : "Haijawahi", price(x), ""]) };
}
const ZERO_HEAD = ["#", "Bidhaa", "Dukani", "Godown", "Hali", "Bei ya kuuza", "Agiza (idadi)"];
function printZeroList() {
  const { vis, title, rows } = zeroPrintData();
  if (!vis.length) return eeToast("Hakuna bidhaa za kuprint.", true);
  // tumia njia ya kuprint ya system (#print-root + body.printing) — ndiyo inayofanya kazi kwenye simu na PC
  let el = document.getElementById("ee-print-sheet");
  if (!el) { el = document.createElement("div"); el.id = "ee-print-sheet"; el.style.display = "none"; document.body.appendChild(el); }
  const th = "border:1px solid #0b1b30;padding:6px 7px;background:#0b1b30;color:#fff;font-size:11px;text-align:left;-webkit-print-color-adjust:exact;print-color-adjust:exact";
  const td = (i, z) => `border:1px solid #c7ccd4;padding:5px 7px;font-size:11.5px;${z ? "background:#f1f4f8;-webkit-print-color-adjust:exact;print-color-adjust:exact;" : ""}${i === 1 ? "font-weight:600;" : ""}${i === 6 ? "width:90px;" : ""}`;
  el.innerHTML = `<div class="receipt-print" style="font-family:system-ui,Arial,sans-serif;color:#111;padding:6px">
    <div style="text-align:center;border-bottom:3px solid #0b1b30;padding-bottom:8px;margin-bottom:10px">
      <div style="font-size:20px;font-weight:800;letter-spacing:.5px">E.E.MSANGO COMPANY LIMITED</div>
      <div style="font-size:11px;color:#444">Spea za pikipiki · TIN 118-065-771 · Arusha</div>
      <div style="font-size:15px;font-weight:800;margin-top:8px">BIDHAA ZENYE STOCK 0</div>
      <div style="font-size:11.5px;color:#333">${esc(title)} · Tarehe: ${todayStr()} · Bidhaa ${vis.length}</div>
    </div>
    <table style="width:100%;border-collapse:collapse">
      <thead><tr>${ZERO_HEAD.map((h) => `<th style="${th}">${h}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r, ri) => `<tr>${r.map((c, i) => `<td style="${td(i, ri % 2)}">${esc(String(c))}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>
    <div style="display:flex;justify-content:space-between;margin-top:28px;font-size:11.5px">
      <div>Imeandaliwa na: ____________________</div><div>Sahihi: ____________________</div>
    </div>
  </div>`;
  const root = document.getElementById("print-root");
  if (root) { root.innerHTML = ""; root.appendChild(el.firstElementChild.cloneNode(true)); document.body.classList.add("printing"); }
  const done = () => { el.innerHTML = ""; window.removeEventListener("afterprint", done); };
  window.addEventListener("afterprint", done);
  setTimeout(() => window.print(), 50);
}
async function pdfZeroList() {
  const { vis, title, rows } = zeroPrintData();
  if (!vis.length) return eeToast("Hakuna bidhaa za kuweka kwenye PDF.", true);
  try {
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
    await loadScriptOnce("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
  } catch (e) { return eeToast("Imeshindikana kupakua PDF — angalia internet kisha jaribu tena.", true); }
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4" });
  doc.setFontSize(15); doc.setFont(undefined, "bold"); doc.text("E.E.MSANGO COMPANY LIMITED", 105, 16, { align: "center" });
  doc.setFontSize(12); doc.text("BIDHAA ZENYE STOCK 0 — " + title, 105, 24, { align: "center" }); doc.setFont(undefined, "normal");
  doc.setFontSize(9.5); doc.text("Tarehe: " + todayStr() + "  ·  Bidhaa " + vis.length, 105, 30, { align: "center" });
  doc.autoTable({ head: [ZERO_HEAD], body: rows.map((r) => r.map(String)), startY: 35, styles: { fontSize: 8.5 }, headStyles: { fillColor: [11, 27, 48] }, columnStyles: { 6: { cellWidth: 25 } } });
  doc.save("stock-0-" + (UI.zeroFilter || "all") + "-" + todayStr() + ".pdf");
}
function renderZeroPanel() {
  const list = UI.zeroList, sc = UI.zeroScope || "both";
  const sel = UI.zeroSel || {};
  const nSel = (list || []).filter((x) => sel[x.id]).length;
  const vis = list ? zeroVisible() : [];
  const lim = UI.zeroLimit || 100;
  const allVisOn = vis.length && vis.every((x) => sel[x.id]);
  const f = UI.zeroFilter || "all";
  const cnt = (k) => (list || []).filter((x) => k === "all" || (k === "was" ? x.everStock : k === "never" ? !x.everStock : !x.inProducts)).length;
  const tab = (k, label) => `<button class="btn btn-sm ${f === k ? "btn-primary" : "btn-ghost"}" onclick="UI.zeroFilter='${k}';UI.zeroLimit=100;rerender();">${label} (${cnt(k)})</button>`;
  const stab = (k, label) => `<button class="btn btn-sm ${sc === k ? "btn-primary" : "btn-ghost"}" style="font-weight:800" onclick="zeroScope('${k}')">${label}</button>`;
  return `<div class="panel" style="margin-top:12px;border:2px solid #6366f1">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <h3 style="margin:0">0️⃣ Bidhaa zenye stock 0${list ? ` (${list.length})` : ""}</h3>
      <button class="btn btn-sm btn-primary" onclick="zeroScope(UI.zeroScope||'both')">${list ? "🔄 Tafuta upya" : "🔎 Onyesha bidhaa zenye stock 0"}</button>
    </div>
    ${!list ? `<p style="font-size:12px;color:#6b7280;margin:6px 0 0">Bidhaa zote zenye 0 — za Products na za stock (hata zisizo kwenye Products). Unaweza kuangalia Dukani na Godown pamoja au kila stoo peke yake.</p>`
    : `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">${stab("both", "🏪+🏭 Zote 0")}${stab("dukani", "🏪 Dukani 0")}${stab("godown", "🏭 Godown 0")}</div>
      ${sc === "both" && (UI.zeroTwins || []).length ? `<details style="border:1px solid #f59e0b;background:rgba(245,158,11,.08);border-radius:8px;padding:6px 10px;margin:0 0 8px;font-size:12px"><summary style="cursor:pointer;font-weight:700">⚠️ Bidhaa ${UI.zeroTwins.length} za Products HAZIJAISHA — stock yake iko kwa jina linalotofautiana kidogo (hazijawekwa kwenye orodha hii)</summary>
        <ol style="margin:6px 0 4px;padding-left:18px">${UI.zeroTwins.slice(0, 200).map((t) => `<li><b>${esc(t.name)}</b> → stock iko kama <b>${esc(t.twin)}</b> (${t.qty})</li>`).join("")}</ol>
        <div style="color:#6b7280">Ziunganishe kwenye <b>🔎 Majina yanayofanana</b> (juu) ili jina moja tu libaki.</div></details>` : ""}
      ${sc !== "both" ? `<p style="font-size:11.5px;color:#6b7280;margin:0 0 6px">Bidhaa zenye 0 ${sc === "dukani" ? "Dukani" : "Godown"} (hata kama ${sc === "dukani" ? "Godown" : "Dukani"} ina stock). Ukifuta hapa, inaondoka ${sc === "dukani" ? "Dukani" : "Godown"} tu.</p>` : ""}
      ${!list.length ? `<p class="settings-msg ok">✅ Hakuna bidhaa yenye stock 0 hapa.</p>` : `
      ${sc === "both" ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:0 0 8px">${tab("all", "Zote")}${tab("was", "Zilikuwa na stock, sasa 0")}${tab("never", "Hazijawahi kuingia stock")}${cnt("nop") ? tab("nop", "⚠️ Hazipo Products") : ""}</div>` : ""}
      <input id="zero-search-input" type="search" autocomplete="off" class="field field-sm" placeholder="🔍 Tafuta jina…" value="${esc(UI.zeroSearch || "")}" oninput="UI.zeroSearch=this.value;UI.zeroLimit=100;softRerender(250)" style="width:100%;margin-bottom:6px">
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px"><button class="btn btn-sm btn-ghost" onclick="printZeroList()">🖨️ Print (${vis.length})</button><button class="btn btn-sm btn-ghost" onclick="pdfZeroList()">📄 PDF</button></div>
      <label style="display:flex;gap:6px;align-items:center;font-size:12.5px;font-weight:700;padding:4px 6px;cursor:pointer"><input type="checkbox" ${allVisOn ? "checked" : ""} onchange="zeroSelectVisible(this.checked)"> Chagua zote zinazoonekana (${vis.length})</label>
      <div style="max-height:420px;overflow:auto;border:1px solid var(--line);border-radius:8px">
        ${vis.slice(0, lim).map((x) => `<label style="display:flex;gap:8px;align-items:center;font-size:12.5px;padding:5px 8px;border-bottom:1px solid var(--line);cursor:pointer;${sel[x.id] ? "background:rgba(220,38,38,.10);text-decoration:line-through;" : ""}">
          <input type="checkbox" ${sel[x.id] ? "checked" : ""} onchange="zeroToggle(${esc(JSON.stringify(x.id))}, this.checked)">
          <span style="flex:1">${esc(x.name)}${x.inProducts ? "" : ` <span style="font-size:10px;font-weight:700;color:#b45309">⚠️ haipo Products</span>`}${UI.zeroLost && UI.zeroLost.has(x.id) ? ` <span style="font-size:10px;font-weight:800;color:#fff;background:#dc2626;border-radius:6px;padding:1px 6px">📦 Mzigo upo, haukuingia stock — angalia 🩺 Ukaguzi kamili</span>` : ""}</span>
          <span style="font-size:10.5px;color:#8290a4;white-space:nowrap">${x.everStock ? [x.dIds.length ? `Dukani ${x.d}` : "", x.gIds.length ? `Godown ${x.g}` : ""].filter(Boolean).join(" · ") : "haijawahi kuwa stock"}</span>
        </label>`).join("") || `<p class="empty-note" style="margin:8px">Hakuna.</p>`}
      </div>
      ${vis.length > lim ? `<button class="history-toggle" onclick="UI.zeroLimit=${lim + 200};rerender();">Onyesha zaidi (${vis.length - lim} zimebaki) ▼</button>` : ""}
      ${nSel ? `<div style="position:sticky;bottom:44px;margin-top:10px;text-align:center"><button class="btn" style="background:#dc2626;color:#fff;font-weight:800;box-shadow:0 6px 20px rgba(0,0,0,.3)" onclick="deleteZeroSelected()">🗑️ Futa niliyochagua (${nSel})</button></div>` : ""}`}`}
  </div>`;
}
/* =====================================================================
   🩺 UKAGUZI KAMILI — kila kitu kinachoonekana si sawa, hasa
   "MZIGO ULIPOKELEWA LAKINI HAUONEKANI KWENYE STOCK".
   Inalinganisha KILA mzigo uliowahi kupokelewa na stock iliyopo (Dukani + Godown).
   ===================================================================== */
function fullAudit() {
  const items = new Map(STATE.stockItems.map((it) => [it.id, it]));
  const moves = new Map(STATE.stockMovements.map((m) => [m.id, m]));
  const byDelivery = new Set(STATE.stockMovements.filter((m) => m.deliveryId).map((m) => m.deliveryId + "|" + m.itemId));
  const byQtyDate = new Set(STATE.stockMovements.filter((m) => m.type === "in").map((m) => m.itemId + "|" + Number(m.qty) + "|" + m.date));   // mizigo ya zamani isiyo na namba ya idadi
  const lost = [], qtyDiff = [];
  (STATE.deliveries || []).forEach((d) => {
    (d.rows || []).forEach((r, ri) => {
      if (!r.itemId || !r.name || !(Number(r.qty) > 0)) return;   // itemId tupu = ilifutwa makusudi
      let mv = r.movementId ? moves.get(r.movementId) : null;
      const hasMove = mv || (!r.movementId && (byDelivery.has(d.id + "|" + r.itemId) || byQtyDate.has(r.itemId + "|" + Number(r.qty) + "|" + d.date)));
      const pre = !(d.createdAt >= STOCK_HEALTH_FROM) && !(String(d.date || "") >= "2026-10-16");
      if (!hasMove) lost.push({ key: d.id + "#" + ri, d, r, ri, itemGone: !items.has(r.itemId), pre });
      else if (!items.has(r.itemId)) lost.push({ key: d.id + "#" + ri, d, r, ri, itemGone: true, onlyItem: true, pre });
      else if (mv && Number(mv.qty) !== Number(r.qty)) qtyDiff.push({ d, r, mv });
    });
  });
  // idadi ambazo bidhaa yake haipo tena (zinazohesabika)
  const orphan = {};
  STATE.stockMovements.forEach((m) => { if (!items.has(m.itemId) && !lost.some((x) => x.r.itemId === m.itemId)) { const o = orphan[m.itemId] || (orphan[m.itemId] = { itemId: m.itemId, net: 0, n: 0 }); o.net += m.type === "in" ? Number(m.qty) || 0 : -(Number(m.qty) || 0); o.n++; } });
  const orphans = Object.values(orphan).filter((o) => o.net !== 0).map((o) => {
    let name = "", store = "";
    STATE.deliveries.forEach((d) => (d.rows || []).forEach((r) => { if (r.itemId === o.itemId) { name = r.name; store = d.store; } }));
    if (!name) { const s = STATE.sales.find((x) => x.itemId === o.itemId); if (s) { name = s.itemName; store = s.store; } }
    return { ...o, name, store };
  });
  const negative = STATE.stockItems.filter((it) => qtyOf(it.id) < 0);
  const noPrice = STATE.stockItems.filter((it) => qtyOf(it.id) > 0).filter((it) => { const p = productByName(it.name); return p && !(Number(p.price) > 0); });
  const h = stockHealth();
  const pending = (STATE.deliveries || []).filter((d) => isDeliveryPending(d.id));
  let similar = 0; try { similar = allSimilarGroups().length; } catch (e) {}
  return { lost, lostNow: lost.filter((x) => !x.pre), lostPre: lost.filter((x) => x.pre), qtyDiff, orphans, negative, noPrice, noProduct: h.noProduct, dups: h.dups, pending, similar };
}
function auditToggle(key, on) { UI.auditSel = UI.auditSel || {}; if (on) UI.auditSel[key] = true; else delete UI.auditSel[key]; rerender(); }
function auditSelectAll(which, on) { const a = UI.audit; if (!a) return; UI.auditSel = UI.auditSel || {}; a[which].forEach((x) => { if (on) UI.auditSel[x.key] = true; else delete UI.auditSel[x.key]; }); rerender(); }
// rejesha idadi (na bidhaa kama ilipotea) za mizigo iliyochaguliwa
function auditRestore() {
  const a = fullAudit(); const sel = UI.auditSel || {};
  const go = a.lost.filter((x) => sel[x.key]);
  if (!go.length) return eeToast("Chagua (✓) mzigo wa kurejesha kwanza.", true);
  const qty = go.filter((x) => !x.onlyItem).reduce((s, x) => s + Number(x.r.qty), 0);
  if (!confirm(`Rejesha kwenye stock?\n\n${go.slice(0, 15).map((x) => `• ${x.r.name}  +${x.onlyItem ? 0 : x.r.qty}  (${x.d.store === "godown" ? "Godown" : "Dukani"}, ${x.d.date}, ${x.d.supplier})`).join("\n")}${go.length > 15 ? `\n… na nyingine ${go.length - 15}` : ""}\n\nJumla idadi: +${qty}`)) return;
  const have = new Set(STATE.stockItems.map((it) => it.id));
  go.forEach((x) => {
    const { d, r } = x;
    if (!have.has(r.itemId)) {
      // bidhaa ya jina hili ipo stoo hii kwa id nyingine? tumia hiyo
      const same = STATE.stockItems.find((it) => (it.store || "dukani") === (d.store || "dukani") && simKey(it.name) === simKey(r.name));
      if (same) { STATE.deliveries = STATE.deliveries.map((dd) => (dd.id === d.id ? { ...dd, rows: dd.rows.map((rr, i) => (i === x.ri ? { ...rr, itemId: same.id } : rr)) } : dd)); r.itemId = same.id; }
      else { STATE.stockItems.push({ id: r.itemId, name: String(r.name).trim(), category: guessCategory(r.name), lowStockLimit: null, store: d.store || "dukani", buyPrice: r.price != null ? r.price : undefined }); have.add(r.itemId); }
    }
    if (x.onlyItem) return;
    const mid = r.movementId || uid();
    STATE.stockMovements.push({ id: mid, itemId: r.itemId, type: "in", qty: Number(r.qty), supplier: d.supplier, date: d.date, price: r.price != null ? r.price : null, deliveryId: d.id });
    if (!r.movementId) STATE.deliveries = STATE.deliveries.map((dd) => (dd.id === d.id ? { ...dd, rows: dd.rows.map((rr, i) => (i === x.ri ? { ...rr, movementId: mid } : rr)) } : dd));
  });
  // kila bidhaa iwe na jina kwenye Products
  STATE.stockItems.forEach((it) => { if (!productByName(it.name)) STATE.products.push({ id: uid(), name: it.name, price: 0 }); });
  invalidateStock(); invalidateLookups();
  saveAtomic(["stockItems", "stockMovements", "deliveries", "products"]);
  UI.auditSel = {}; UI.audit = fullAudit();
  eeToast(`✅ Imerejeshwa: mizigo ${go.length}, idadi +${qty}.`);
  rerender();
}
function auditRestoreOrphan(itemId) {
  const o = (fullAudit().orphans || []).find((x) => x.itemId === itemId);
  if (!o || !o.name) return;
  if (!confirm(`Rudisha bidhaa "${o.name}" (${o.store === "godown" ? "Godown" : "Dukani"}) yenye idadi ${o.net}?`)) return;
  STATE.stockItems.push({ id: o.itemId, name: o.name, category: guessCategory(o.name), lowStockLimit: null, store: o.store || "dukani" });
  if (!productByName(o.name)) STATE.products.push({ id: uid(), name: o.name, price: 0 });
  invalidateStock(); invalidateLookups();
  saveAtomic(["stockItems", "products"]);
  UI.audit = fullAudit(); rerender();
}
function renderAuditButton() {
  return `<div style="margin:0 0 10px"><button class="btn btn-sm" style="background:#0b1b30;color:#fff;font-weight:800" onclick="UI.auditOpen=!UI.auditOpen;UI.audit=UI.auditOpen?fullAudit():null;UI.auditSel={};rerender();">🩺 ${UI.auditOpen ? "Funga ukaguzi kamili" : "Ukaguzi kamili — onyesha kila kisicho sawa"}</button></div>
  ${UI.auditOpen ? renderFullAudit() : ""}`;
}
function renderFullAudit() {
  const a = UI.audit || (UI.audit = fullAudit());
  const sel = UI.auditSel || {};
  const st = (s) => (s === "godown" ? "🏭 Godown" : "🏪 Dukani");
  const sec = (icon, title, n, body, color) => `<details ${n ? "open" : ""} style="border:1px solid ${n ? color || "#dc2626" : "var(--line)"};border-radius:8px;padding:6px 10px;margin-top:8px">
    <summary style="cursor:pointer;font-weight:800;font-size:13px">${icon} ${title} — ${n ? `<span style="color:${color || "#dc2626"}">${n}</span>` : `<span style="color:#059669">✅ 0</span>`}</summary>${n ? `<div style="margin-top:6px;font-size:12px">${body}</div>` : ""}</details>`;
  const lostRow = (x) => `<label style="display:flex;gap:8px;align-items:flex-start;padding:4px 2px;border-bottom:1px solid var(--line);cursor:pointer">
      <input type="checkbox" ${sel[x.key] ? "checked" : ""} onchange="auditToggle(${esc(JSON.stringify(x.key))}, this.checked)">
      <span style="flex:1"><b>${esc(x.r.name)}</b> ${x.onlyItem ? "" : `<b style="color:#059669">+${x.r.qty}</b>`} · ${st(x.d.store)}<br>
      <span style="color:#8290a4;font-size:11px">🚚 ${esc(x.d.supplier || "")} · ${esc(x.d.date || "")} · sasa stock: ${x.itemGone ? "<b style='color:#dc2626'>bidhaa haipo kabisa</b>" : qtyOf(x.r.itemId)}${x.onlyItem ? " · idadi ipo, bidhaa tu ndiyo imepotea" : ""}</span></span></label>`;
  const nSel = a.lost.filter((x) => sel[x.key]).length;
  const lostBody = (list, which) => `<label style="display:flex;gap:6px;align-items:center;font-weight:700;padding:2px 0 6px;cursor:pointer"><input type="checkbox" ${list.length && list.every((x) => sel[x.key]) ? "checked" : ""} onchange="auditSelectAll('${which}', this.checked)"> Chagua zote (${list.length})</label>
      <div style="max-height:360px;overflow:auto">${list.slice(0, 400).map(lostRow).join("")}</div>`;
  return `<div class="panel" style="border:2px solid #0b1b30;margin-bottom:12px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
      <h3 style="margin:0">🩺 Ukaguzi kamili (Dukani + Godown)</h3>
      <button class="btn btn-sm btn-ghost" onclick="UI.audit=fullAudit();rerender();">🔄 Kagua upya</button>
    </div>
    ${sec("📦", "Mzigo ULIPOKELEWA lakini HAUKUINGIA stock (baada ya 15 Okt)", a.lostNow.length,
      `<p style="margin:0 0 6px;color:#6b7280">Kumbukumbu ya mzigo ipo, lakini idadi yake haipo kwenye stock. Chagua ✓ kisha bonyeza <b>Rejesha</b>.</p>${lostBody(a.lostNow, "lostNow")}`)}
    ${sec("🗓️", "Mizigo ya KABLA ya 15 Okt ambayo haipo stock", a.lostPre.length,
      `<p style="margin:0 0 6px;color:#92400e">Stock yote ilifutwa makusudi tarehe 15 Okt 2026 ili kuanza upya. Rejesha hizi <b>tu kama</b> bidhaa hizo bado ziko dukani/godown kweli.</p>${lostBody(a.lostPre, "lostPre")}`, "#d97706")}
    ${nSel ? `<div style="position:sticky;bottom:44px;margin-top:10px;text-align:center"><button class="btn" style="background:#059669;color:#fff;font-weight:800;box-shadow:0 6px 20px rgba(0,0,0,.3)" onclick="auditRestore()">♻️ Rejesha niliyochagua (${nSel})</button></div>` : ""}
    ${sec("⏳", "Mizigo bado haijafika cloud (iko kwenye kifaa hiki tu)", a.pending.length,
      a.pending.map((d) => `• ${esc(d.supplier)} · ${esc(d.date)} · ${st(d.store)}`).join("<br>") + `<br><span style="color:#6b7280">Acha app wazi ikiwa na mtandao mpaka zibadilike ✅.</span>`, "#d97706")}
    ${sec("➖", "Bidhaa zenye stock CHINI ya 0 (hasi)", a.negative.length,
      a.negative.map((it) => `• <b>${esc(it.name)}</b> · ${st(it.store)} · <b style="color:#dc2626">${qtyOf(it.id)}</b>`).join("<br>") + `<br><span style="color:#6b7280">Imeuzwa zaidi ya iliyoingia — mara nyingi mzigo wake haukuingia (angalia 📦 juu), au uliuza kwa jina lingine.</span>`)}
    ${sec("🧩", "Idadi ambazo bidhaa yake imepotea", a.orphans.length,
      a.orphans.map((o) => `• ${o.name ? `<b>${esc(o.name)}</b> · ${st(o.store)}` : "<i>jina halijulikani</i>"} · idadi ${o.net} ${o.name ? `<button class="btn btn-sm btn-ghost" style="padding:1px 8px" onclick="auditRestoreOrphan(${esc(JSON.stringify(o.itemId))})">♻️ Rudisha</button>` : ""}`).join("<br>"))}
    ${sec("🏷️", "Bidhaa za stock HAZIPO kwenye Products (hazina bei)", a.noProduct.length,
      a.noProduct.map((it) => `• ${esc(it.name)} · ${st(it.store)} · stock ${qtyOf(it.id)}`).join("<br>") + `<br><button class="btn btn-sm btn-primary" style="margin-top:6px" onclick="repairStock();UI.audit=fullAudit();">🛠️ Ziongeze Products</button>`, "#d97706")}
    ${sec("💰", "Bidhaa zenye stock lakini BEI YA KUUZA ni 0", a.noPrice.length,
      a.noPrice.map((it) => `• ${esc(it.name)} · ${st(it.store)} · stock ${qtyOf(it.id)}`).join("<br>") + `<br><button class="btn btn-sm btn-ghost" style="margin-top:6px" onclick="setPage('products')">➡️ Nenda Products uweke bei</button>`, "#d97706")}
    ${sec("👯", "Bidhaa zilizojirudia stoo moja (stock imegawanyika)", a.dups.length,
      a.dups.map((g) => `• ${esc(g[0].name)} · ${st(g[0].store)} · mara ${g.length}`).join("<br>") + `<br><button class="btn btn-sm btn-primary" style="margin-top:6px" onclick="repairStock();UI.audit=fullAudit();">🛠️ Ziunganishe</button>`, "#d97706")}
    ${sec("🔎", "Makundi ya majina yanayofanana", a.similar,
      `Mfano "sporket bm 150" na "Sporket BM150". <button class="btn btn-sm btn-ghost" onclick="setPage('products');UI.simGroups=allSimilarGroups();rerender();">➡️ Yaangalie Products</button>`, "#d97706")}
    ${sec("✏️", "Idadi iliyobadilishwa baada ya mzigo (taarifa tu)", a.qtyDiff.length,
      a.qtyDiff.slice(0, 100).map((x) => `• ${esc(x.r.name)} · mzigo ${x.r.qty} → stock ${x.mv.qty} · ${esc(x.d.date)}`).join("<br>") + `<br><span style="color:#6b7280">Hii ni kawaida kama ulirekebisha idadi kwa ✏️ Edit.</span>`, "#6b7280")}
  </div>`;
}

/* =====================================================================
   📵 HAKUNA MTANDAO = HAKUNA KUHIFADHI
   Mtandao (au muunganiko na cloud) ukikatika, vitufe vya kuhifadhi havifanyi kazi mpaka
   mtandao urudi — hakuna kitu kinachohifadhiwa nusu au kubaki kwenye simu moja.
   Ulichoandika kwenye fomu HAKIPOTEI: kinasubiri hapo hapo.
   Simu inapewa taarifa (notification + mtetemo) mtandao ukikatika na ukirudi.
   ===================================================================== */
function eeOffline() {
  if (navigator.onLine === false) return true;
  const s = typeof LIVE !== "undefined" && LIVE.since ? LIVE.since() : 0;
  return !!(s && STATE_LOADED && Date.now() - s > 60000);   // cloud haijaunganika >60s (15s ilizuia mauzo kwenye internet ya polepole)
}
function eeToast(text, bad) {
  let t = document.getElementById("ee-toast");
  if (!t) { t = document.createElement("div"); t.id = "ee-toast"; document.body.appendChild(t); }
  t.style.cssText = `position:fixed;left:50%;top:46px;transform:translateX(-50%);z-index:10001;max-width:92vw;padding:12px 16px;border-radius:12px;font:600 14px system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35);background:${bad ? "#b91c1c" : "#047857"};color:#fff;text-align:center`;
  t.textContent = text;
  clearTimeout(eeToast._t); eeToast._t = setTimeout(() => t.remove(), bad ? 6000 : 3500);
}
function eeNotify(title, body) {
  try { navigator.vibrate && navigator.vibrate([250, 120, 250]); } catch (e) {}
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const opt = { body, tag: "ee-net", renotify: true, icon: "icon-192.png", badge: "icon-192.png", vibrate: [250, 120, 250] };
  const plain = () => { try { new Notification(title, opt); } catch (e) {} };
  if ("serviceWorker" in navigator) navigator.serviceWorker.getRegistration().then((r) => (r ? r.showNotification(title, opt) : plain())).catch(plain);
  else plain();
}
// ruhusa ya notifications inaombwa mara ya kwanza unapobonyeza kitu (browser zinataka hivyo)
document.addEventListener("click", function askOnce() {
  document.removeEventListener("click", askOnce, true);
  try { if ("Notification" in window && Notification.permission === "default") Notification.requestPermission(); } catch (e) {}
}, true);

function offlineBlocked() {
  eeToast("📵 Hakuna mtandao — HAIJAHIFADHIWA. Ulichoandika kiko salama hapa. Subiri mtandao urudi, kisha bonyeza tena.", true);
  try { navigator.vibrate && navigator.vibrate(200); } catch (e) {}
}
// kila kitendo kinachoandika data kinalindwa
[
  "addProduct", "archiveDelivery", "archiveEntry", "archiveRepFolder", "archiveReportRow", "archiveCustomerSales",
  "changeAppPassword", "changeReportsPassword", "deleteCharge", "deleteDelivery", "deleteMainExpense", "deleteMovement",
  "deletePayment", "deleteSale", "deleteSaleFile", "restoreLostSales", "returnLostStock", "handleLogoUpload", "importBulkProducts", "mergeAccounts", "mergeAllDuplicates",
  "permanentlyDeleteProduct", "purgeSalesForever", "purgeAfterPdf", "purgeRepFolder", "rcvDeleteSelected", "recordPayment",
  "removeLogo", "removePhoto", "renameProduct", "repairStock", "restoreEntry", "restoreProduct", "restorePurge", "restoreRepFolder",
  "restoreReportRow", "restoreSaleFile", "saveCategory", "saveEditedCharge", "saveEditedSale", "saveLimit", "saveMainExpense",
  "saveMovementEdit", "savePhotoTaker", "saveProductPrice", "seedAllProducts", "submitAddCharge", "submitDelivery",
  "submitDispatchStock", "submitEntry", "submitSale", "trashProduct", "undoReportClear", "mergeSimilarNames", "simDeleteAll", "simDeleteGroup", "deleteZeroSelected", "auditRestore", "auditRestoreOrphan",
  "saveEditQty", "deleteStockItemFull", "saveDeliveryComment", "fixNameLinks", "orphanToProduct",
].forEach((n) => {
  const fn = window[n];
  if (typeof fn !== "function") return;
  window[n] = function () {
    if (eeOffline()) { offlineBlocked(); return; }
    return fn.apply(this, arguments);
  };
});

(function netWatch() {
  let was = null, since = 0;
  const style = document.createElement("style");
  style.textContent = "body.ee-offline .btn-primary{opacity:.45;filter:grayscale(.6)}body.ee-offline .btn-primary::after{content:' 📵'}";
  document.head.appendChild(style);
  function tick() {
    const off = eeOffline();
    document.body && document.body.classList.toggle("ee-offline", off);
    if (was === null) { was = off; return; }
    if (off === was) { since = 0; return; }
    // badiliko likae sekunde 4 kabla ya kutoa taarifa (si kila kukatika kwa sekunde moja)
    if (!since) { since = Date.now(); return; }
    if (Date.now() - since < 4000) return;
    was = off; since = 0;
    if (off) { eeNotify("📵 Hakuna mtandao", "Wadai na Wadaiwa: huwezi kuhifadhi mpaka mtandao urudi. Ulichoandika hakipotei."); eeToast("📵 Mtandao umekatika — huwezi kuhifadhi mpaka urudi.", true); }
    else { eeNotify("✅ Mtandao umerudi", "Wadai na Wadaiwa: unaweza kuhifadhi sasa."); eeToast("✅ Mtandao umerudi — unaweza kuhifadhi sasa."); mergeFlush(); }
  }
  setInterval(tick, 1000);
  window.addEventListener("online", tick); window.addEventListener("offline", tick);
})();

/* =====================================================================
   🔄 TOLEO + KUJISASISHA YENYEWE
   Chini ya skrini: "Toleo v64" na kitufe cha 🔄 Reload.
   Kila dakika 2 (na app ikirudi kwenye skrini) inaangalia GitHub. Toleo jipya likipanda,
   inajireload YENYEWE — lakini inasubiri kwanza: kama unaandika, inasubiri mpaka uache
   kuandika (sekunde 20), na data zinazotumwa zimalize kufika. Fomu ambayo hujaisave
   inahifadhiwa kwanza (rasimu) na kurudishwa ukurasa ukifunguka upya.
   ===================================================================== */
(function () {
  const mine = (() => { const s = [...document.scripts].map((x) => x.src).find((x) => /app\.js\?v=/.test(x)); const m = s && s.match(/\?v=([\w.-]+)/); return m ? m[1] : null; })();
  let newVer = null, newAt = 0, lastInput = 0;
  ["input", "keydown", "pointerdown"].forEach((ev) => document.addEventListener(ev, () => { lastInput = Date.now(); }, true));

  const foot = document.createElement("div");
  foot.id = "ee-ver";
  foot.style.cssText = "position:fixed;left:8px;bottom:calc(6px + env(safe-area-inset-bottom,0px));z-index:9997;display:flex;align-items:center;gap:6px;font:600 11px system-ui,sans-serif;background:rgba(17,24,39,.82);color:#e5e7eb;padding:4px 6px 4px 10px;border-radius:20px;box-shadow:0 2px 10px rgba(0,0,0,.25)";
  function paint() {
    const txt = newVer ? `🆕 Toleo jipya — linajisasisha…` : `Toleo ${APP_VERSION}`;
    foot.innerHTML = `<span>${txt}</span><button title="Pakia upya (Reload)" style="border:0;border-radius:14px;padding:3px 9px;font:700 11px system-ui;cursor:pointer;background:${newVer ? "#10b981" : "#374151"};color:#fff">🔄 Reload</button>`;
    foot.querySelector("button").onclick = () => reloadNow(true);
  }
  function busySending() { return !!_flushP || Object.keys(MERGE_PENDING).some((f) => mergeHasPending(f)); }
  function reloadNow(manual) {
    if (eeOffline()) { eeToast("📵 Hakuna mtandao — subiri mtandao urudi kabla ya kureload.", true); return; }
    if (busySending() && !mergePersist()) return;            // zihifadhiwe kwenye kifaa kwanza; zitatumwa baada ya kufunguka
    try { window.__rasimuSave && window.__rasimuSave(); } catch (e) {}
    try { sessionStorage.setItem("ee_rasimu_auto", "1"); } catch (e) {}
    window.__eeReloading = true;
    location.replace(location.pathname + "?v=" + Date.now() + location.hash);
  }
  function tryAuto() {
    if (!newVer) return;
    if (eeOffline() || (busySending() && Date.now() - newAt < 60000)) return;   // subiri data dakika 1 tu, usikwame
    if (Date.now() - lastInput < 20000) return;          // unaandika — subiri uache
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && Date.now() - lastInput < 60000) return;
    reloadNow(false);
  }
  function check() {
    if (!mine || newVer || navigator.onLine === false) return Promise.resolve();
    return fetch(location.pathname + "?nocache=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((html) => {
      const m = html.match(/app\.js\?v=([\w.-]+)/);
      if (m && m[1] !== mine) { newVer = m[1]; newAt = Date.now(); paint(); tryAuto(); }
    }).catch(() => {});
  }
  function mount() { if (!document.body) return setTimeout(mount, 200); document.body.appendChild(foot); paint(); }
  mount();
  setTimeout(check, 4000);
  setInterval(check, 2 * 60 * 1000);
  setInterval(tryAuto, 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { check(); tryAuto(); } });
  window.__eeUpdate = { check, tryAuto, reloadNow, state: () => ({ mine, newVer }) };
})();

/* =====================================================================
   ⚡ v90 — KIPIMA KASI + ONYO LA TAB NYINGI
   Inapima ndani ya kifaa hiki: kuchora ukurasa, kupokea data za cloud, kuhifadhi (mtandao),
   na kazi ndefu za browser. Kitufe ⚡ (chini kushoto) kinaonyesha kipi kinachelewa.
   Tab zaidi ya moja za mfumo zikiwa wazi → onyo (zinashindana na cloud na kufanya mfumo mzito).
   ===================================================================== */
(function () {
  const LOG = [], MAX = 40, AGG = { render: [], cloud: [], save: [], long: [] };
  const push = (kind, ms, extra) => {
    ms = Math.round(ms);
    const a = AGG[kind]; a.push(ms); if (a.length > 30) a.shift();
    if (kind === "long" || ms >= (kind === "save" ? 2500 : 250)) { LOG.unshift({ t: Date.now(), kind, ms, page: UI.page, extra: extra || "" }); if (LOG.length > MAX) LOG.pop(); }
    paintBtn();
  };
  const wrapSync = (name, kind) => {
    const f = window[name]; if (typeof f !== "function") return;
    window[name] = function () { const t = performance.now(); try { return f.apply(this, arguments); } finally { push(kind, performance.now() - t); } };
  };
  wrapSync("render", "render");
  wrapSync("applyCloudData", "cloud");
  const mf = window.mergeFlush;
  if (typeof mf === "function") window.mergeFlush = function () {
    const busy = typeof _flushP !== "undefined" && _flushP;
    const t = performance.now(), p = mf.apply(this, arguments);
    if (!busy && p && typeof p.then === "function" && typeof _flushP !== "undefined" && _flushP) p.then(() => push("save", performance.now() - t), () => push("save", performance.now() - t, "imeshindwa"));
    return p;
  };
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration >= 200) push("long", e.duration); })).observe({ entryTypes: ["longtask"] }); } catch (e) {}

  // ---------- tab nyingi (v127: TAB MOJA TU inafanya kazi) ----------
  // Tab mpya ikifunguliwa, tab za zamani zinahifadhi rasimu, zinasubiri data zifike cloud,
  // kisha zinalala (lala.html) — hazigusi cloud tena. Kwa hiyo kuna tab moja tu hai.
  const TAB = Math.random().toString(36).slice(2), BORN = Date.now() + Math.random(), tabs = new Map();
  let ch = null, sleeping = false;
  try { ch = new BroadcastChannel("ee-wadai-tabs"); } catch (e) {}
  const ping = () => { if (ch && !sleeping) try { ch.postMessage({ id: TAB, t: Date.now(), born: BORN }); } catch (e) {} };
  function goSleep() {
    if (sleeping || window.__eeReloading) return;
    sleeping = true;
    // v129: tab inayolala HAIANDIKI rasimu (ingeweza kuingiza vitu vyake vya zamani kwenye tab hai)
    try { if (ch) ch.postMessage({ id: TAB, bye: true }); } catch (e) {}
    const busy = () => { try { return !!_flushP || Object.keys(MERGE_PENDING).some((f) => mergeHasPending(f)); } catch (e) { return false; } };
    try { if (busy()) mergeFlush(); } catch (e) {}
    const t0 = Date.now();
    (function wait() {
      // data ambazo hazijafika zimehifadhiwa kwenye kifaa (ee_pending) — tab hai itazimalizia
      if (busy() && !eeOffline() && Date.now() - t0 < 15000) return setTimeout(wait, 500);
      window.__eeReloading = true;
      location.replace("lala.html" + location.hash);
    })();
  }
  if (ch) ch.onmessage = (e) => {
    const d = e.data || {};
    if (sleeping) return;
    if (d.bye) tabs.delete(d.id);
    else if (d.id && d.id !== TAB) {
      if (d.born && d.born > BORN) return goSleep();          // kuna tab mpya zaidi — hii inalala
      const isNew = !tabs.has(d.id); tabs.set(d.id, Date.now()); if (isNew) ping();
    }
    paintTabs();
  };
  window.addEventListener("pagehide", () => { if (ch) try { ch.postMessage({ id: TAB, bye: true }); } catch (e) {} });
  const otherTabs = () => { const now = Date.now(); for (const [k, v] of tabs) if (now - v > 12000) tabs.delete(k); return tabs.size; };
  setInterval(() => { ping(); paintTabs(); }, 4000); ping();
  function paintTabs() {
    const n = sleeping ? 0 : otherTabs();
    let b = document.getElementById("ee-tabs-bar");
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement("div"); b.id = "ee-tabs-bar"; b.className = "no-print"; b.style.cssText = "position:fixed;top:0;left:0;right:0;z-index:99998;background:#b45309;color:#fff;font:600 13px system-ui;padding:8px 12px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.3)"; document.body.appendChild(b); }
    const txt = `⏳ Tab ${n} nyingine ya mfumo inazimwa yenyewe — hii ndiyo inabaki kufanya kazi.`;
    if (b.dataset.t !== txt) { b.dataset.t = txt; b.textContent = txt; }
  }

  // ---------- kitufe ⚡ na jopo ----------
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  const mx = (a) => (a.length ? Math.max(...a) : null);
  function verdict() {
    const out = [], r = avg(AGG.render), c = avg(AGG.cloud), s = avg(AGG.save), longN = AGG.long.filter((x) => x >= 500).length;
    if (otherTabs()) out.push(["bad", `Tab ${otherTabs() + 1} za mfumo ziko wazi — funga nyingine.`]);
    if (s != null && s >= 4000) out.push(["bad", `Kuhifadhi kwenye cloud kunachukua sekunde ${(s / 1000).toFixed(1)} kwa wastani — INTERNET ni polepole.`]);
    else if (s != null && s >= 2000) out.push(["warn", `Kuhifadhi kunachukua sekunde ${(s / 1000).toFixed(1)} — internet si nzuri sana.`]);
    if (r != null && r >= 300) out.push(["bad", `Kuchora ukurasa kunachukua ${r} ms — PC/browser inachelewa (funga programu na tab nyingine, au restart browser).`]);
    if (c != null && c >= 400) out.push(["warn", `Kupanga data za cloud kunachukua ${c} ms.`]);
    if (longN >= 3) out.push(["bad", `Browser imekwama mara ${longN} (zaidi ya nusu sekunde kila mara).`]);
    if (!out.length) out.push(["ok", "Hakuna kinachochelewa kwa sasa ✅"]);
    return out;
  }
  function paintBtn() {
    let b = document.getElementById("ee-speed-btn");
    if (!b) {
      if (!document.body) return;
      b = document.createElement("button"); b.id = "ee-speed-btn"; b.className = "no-print"; b.title = "Kipima kasi cha mfumo";
      b.style.cssText = "position:fixed;left:10px;bottom:10px;z-index:99990;border:0;border-radius:18px;padding:5px 10px;font:700 12px system-ui;color:#fff;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.25)";
      b.onclick = () => { UI.speedOpen = !UI.speedOpen; paintPanel(); };
      document.body.appendChild(b);
    }
    const v = verdict(), worst = v.some((x) => x[0] === "bad") ? "bad" : v.some((x) => x[0] === "warn") ? "warn" : "ok";
    const bg = { ok: "#059669", warn: "#d97706", bad: "#dc2626" }[worst];
    const label = { ok: "⚡ Chap", warn: "⚡ Kidogo polepole", bad: "🐢 Polepole" }[worst];
    if (b.dataset.l !== label) { b.dataset.l = label; b.textContent = label; b.style.background = bg; }
    if (UI.speedOpen) paintPanel();
  }
  let _pp = 0;
  function paintPanel() {
    let p = document.getElementById("ee-speed-panel");
    if (!UI.speedOpen) { if (p) p.remove(); return; }
    if (Date.now() - _pp < 700 && p) return; _pp = Date.now();
    if (!p) { p = document.createElement("div"); p.id = "ee-speed-panel"; p.className = "no-print"; p.style.cssText = "position:fixed;left:10px;bottom:48px;z-index:99991;width:min(420px,calc(100vw - 20px));max-height:70vh;overflow:auto;background:#fff;color:#111;border:2px solid #0b1b30;border-radius:12px;padding:10px 12px;font:12.5px system-ui;box-shadow:0 8px 24px rgba(0,0,0,.3)"; document.body.appendChild(p); }
    const n = navigator.connection || {}, mem = performance.memory;
    const row = (k, v) => `<tr><td style="padding:2px 0;color:#475569">${k}</td><td style="text-align:right;font-weight:700">${v}</td></tr>`;
    const f = (a, unit) => (a.length ? `${avg(a)}${unit} wastani · ${mx(a)}${unit} juu` : "bado haijapimwa");
    const color = { ok: "#059669", warn: "#b45309", bad: "#dc2626" };
    const KN = { render: "Kuchora", cloud: "Data za cloud", save: "Kuhifadhi", long: "Browser imekwama" };
    p.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font-size:14px">⚡ Kasi ya mfumo — kifaa hiki</b><button onclick="UI.speedOpen=false;document.getElementById('ee-speed-panel').remove()" style="border:0;background:none;font-size:16px;cursor:pointer">✖</button></div>
      ${verdict().map((x) => `<div style="color:${color[x[0]]};font-weight:700;margin:3px 0">• ${esc(x[1])}</div>`).join("")}
      <table style="width:100%;margin-top:6px;border-collapse:collapse"><tbody>
        ${row("Kuchora ukurasa", f(AGG.render, " ms"))}
        ${row("Kupanga data za cloud", f(AGG.cloud, " ms"))}
        ${row("Kuhifadhi kwenye cloud", AGG.save.length ? `${(avg(AGG.save) / 1000).toFixed(1)}s wastani · ${(mx(AGG.save) / 1000).toFixed(1)}s juu` : "bado hujahifadhi")}
        ${row("Browser kukwama (>0.2s)", AGG.long.length + " mara")}
        ${row("Tab za mfumo zilizo wazi", otherTabs() + 1)}
        ${row("Internet (browser inavyokadiria)", n.effectiveType ? `${n.effectiveType}${n.downlink ? " · " + n.downlink + " Mbps" : ""}${n.rtt ? " · " + n.rtt + " ms" : ""}` : "haijulikani")}
        ${row("PC: cores / RAM", `${navigator.hardwareConcurrency || "?"} / ${navigator.deviceMemory ? navigator.deviceMemory + " GB" : "?"}`)}
        ${mem ? row("Memory ya mfumo", Math.round(mem.usedJSHeapSize / 1048576) + " MB") : ""}
        ${row("Data: bidhaa / stock / mauzo", `${STATE.products.length} / ${STATE.stockItems.length} / ${STATE.sales.length}`)}
        ${row("Idadi za stock / POS", `${STATE.stockMovements.length} / ${(STATE.posSales || []).length}`)}
        ${row("Toleo", APP_VERSION)}
      </tbody></table>
      <div style="margin-top:8px;font-weight:700">Vilivyochelewa karibuni:</div>
      ${LOG.length ? `<div style="max-height:160px;overflow:auto">${LOG.slice(0, 15).map((x) => `<div style="border-bottom:1px solid #e5e7eb;padding:2px 0">${new Date(x.t).toLocaleTimeString()} · ${KN[x.kind]} · <b>${x.kind === "save" ? (x.ms / 1000).toFixed(1) + "s" : x.ms + " ms"}</b> · ${esc(x.page || "")} ${esc(x.extra)}</div>`).join("")}</div>` : `<div style="color:#059669">Hakuna 👍</div>`}
      <div style="margin-top:8px;font-size:11px;color:#64748b">Ikiwa polepole: piga screenshot ya jopo hili umtumie Claude.</div>`;
  }
  setInterval(paintBtn, 3000); setTimeout(paintBtn, 1500);
})();

/* =====================================================================
   🔐 v131 — CODE ZA ULINZI (stock na bidhaa)
   Kuuza hakuzuiliwi. Kuongeza/kubadilisha/kufuta stock au bidhaa kunaomba code:
   • Code ya kawaida  -> kazi MOJA tu: ukishahifadhi (au Cancel, au kuhama ukurasa) inajifunga tena.
   • Code ya FULL ACCESS -> haiulizi tena kwenye kifaa hiki mpaka mfumo ufungwe, u-refresh au ubonyeze Lock.
   Hapa zimewekwa hash tu (repo hii ni ya wazi). Zinabadilishwa Settings -> "Code za ulinzi".
   ===================================================================== */
const STOCK_CODE_HASH = "45e9d8d75814192489936fb418d6750025721ee03aa0826a9ba0614cc3d1e3f5";
const FULL_CODE_HASH = "4535d8a26ddc5f8d12da71760c8ed16d8a21f5156f2be22dc42e023d0ce34c5a";
const LINDA = { full: false, key: null, running: false, open: false, dirty: false };
// vinavyofungua fomu: jina -> fomu inayofunguka
const LINDA_OPEN = { startReceiveStock: "stockForm", openQuickReceive: "quickRcv", openEditQty: "editQtyId", startDispatchStock: "dispatchForm", startEditSale: "editingSaleId", fungua: "*" };
// vinavyohifadhi: jina -> fomu yake (null = hakuna fomu, code inaombwa kila mara)
const LINDA_SAVE = {
  submitDelivery: "stockForm", saveQuickReceive: "quickRcv", saveEditQty: "editQtyId", submitDispatchStock: "dispatchForm", saveEditedSale: "editingSaleId",
  saveProductPrice: "editingProductId", saveMovementEdit: "editingMovementId", saveCategory: "editingCategoryId", saveLimit: "editingLimitId",
  addProduct: null, trashProduct: null, restoreProduct: null, permanentlyDeleteProduct: null, importBulkProducts: null, seedAllProducts: null,
  deleteStockItemFull: null, deleteMovement: null, deleteDelivery: null, rcvDeleteSelected: null, returnLostStock: null, repairStock: null,
  fixNameLinks: null, orphanToProduct: null, mergeSimilarNames: null, simDeleteGroup: null, simDeleteAll: null, deleteZeroSelected: null,
  auditRestore: null, auditRestoreOrphan: null,
  deleteSale: null, deleteSaleFile: null, purgeOldDeleted: null, purgeRepFolder: null, purgeAfterPdf: null,   // v134: kufuta mauzo
};
function fungua(key, id) { UI[key] = id; rerender(); }
async function codeHash(code) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("eemsango:" + String(code || "").trim().toLowerCase()));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
function lindaRun(fn, args) {
  const was = LINDA.running; LINDA.running = true;
  try { return fn.apply(window, args); } finally { LINDA.running = was; }
}
function lindaClose(then) {
  const m = document.getElementById("linda-modal"); if (m) m.remove();
  LINDA.open = false;
  try { if (then) then(); } finally { if (LINDA.dirty) { LINDA.dirty = false; rerender(); } }
}
function askCode(then) {
  if (LINDA.open) return;
  LINDA.open = true;
  const m = document.createElement("div");
  m.id = "linda-modal"; m.className = "modal-overlay no-print"; m.style.zIndex = "10000";
  // si type=password: browser isijitolee kuihifadhi code kwenye computer ya duka
  m.innerHTML = `<div style="background:#fff;color:#172033;border-radius:14px;padding:22px 20px;width:100%;max-width:330px">
    <h3 style="margin:0 0 6px;font-size:17px">🔐 Weka code</h3>
    <p style="font-size:12.5px;color:#6b7280;margin:0 0 12px">Kubadilisha stock au bidhaa kunahitaji code.</p>
    <input id="linda-code" class="field" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Code" style="-webkit-text-security:disc;background:#fff;color:#172033">
    <p id="linda-err" class="login-error" style="min-height:16px;margin:6px 0"></p>
    <div style="display:flex;gap:8px"><button id="linda-no" class="btn btn-ghost" style="flex:1;justify-content:center">Cancel</button>
    <button id="linda-ok" class="btn btn-primary" style="flex:1;justify-content:center">Fungua</button></div></div>`;
  document.body.appendChild(m);
  const inp = document.getElementById("linda-code"), err = document.getElementById("linda-err");
  const go = async () => {
    const h = await codeHash(inp.value);
    if (!document.body.contains(m)) return;
    const full = h === (STATE.settings.fullCodeHash || FULL_CODE_HASH);
    if (!full && h !== (STATE.settings.stockCodeHash || STOCK_CODE_HASH)) { err.textContent = "Code si sahihi."; inp.value = ""; inp.focus(); return; }
    if (full) { LINDA.full = true; LINDA.dirty = true; }
    lindaClose(then);
  };
  document.getElementById("linda-ok").onclick = go;
  document.getElementById("linda-no").onclick = () => lindaClose();
  m.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === inp) { e.preventDefault(); go(); } else if (e.key === "Escape") lindaClose(); });
  inp.focus();
}
Object.keys(LINDA_OPEN).forEach((n) => {
  const fn = window[n];
  window[n] = function () {
    const args = arguments;
    if (LINDA.full || LINDA.running) return fn.apply(this, args);
    askCode(() => { LINDA.key = LINDA_OPEN[n] === "*" ? args[0] : LINDA_OPEN[n]; lindaRun(fn, args); });
  };
});
Object.keys(LINDA_SAVE).forEach((n) => {
  const fn = window[n], key = LINDA_SAVE[n];
  window[n] = function () {
    const args = arguments;
    if (LINDA.full || LINDA.running) return fn.apply(this, args);
    if (key && LINDA.key === key && UI[key]) return lindaRun(fn, args);
    askCode(() => { LINDA.key = key; lindaRun(fn, args); });
  };
});
{
  const _rr = rerender;
  rerender = function () {
    if (LINDA.open) { LINDA.dirty = true; return; }   // ulichoandika kwenye ukurasa kisipotee wakati unaweka code
    if (LINDA.key && !UI[LINDA.key]) LINDA.key = null;   // fomu imehifadhiwa au Cancel -> jifunge
    return _rr.apply(this, arguments);
  };
  const _sp = setPage;
  setPage = function (p) { if (p !== UI.page) LINDA.key = null; return _sp.apply(this, arguments); };
  const _lo = handleLogout;
  handleLogout = function () { LINDA.key = null; LINDA.full = false; return _lo.apply(this, arguments); };
}
function lockFull() { LINDA.full = false; LINDA.key = null; rerender(); }
function fullAccessPill() {
  return LINDA.full ? `<button class="logout-btn" title="Full access imewashwa kwenye kifaa hiki — bonyeza kuifunga" onclick="lockFull()" style="white-space:nowrap">🔓 Full</button>` : "";
}
function renderCodePanel() {
  const m = UI.codeMsg;
  return `<div class="panel settings-panel" style="margin-top:16px">
    <h3>🔐 Code za ulinzi (stock na bidhaa)</h3>
    <p style="font-size:12px;color:#6b7280"><b>Code ya kawaida</b>: inafungua kazi moja, ukihifadhi inajifunga. <b>Full access</b>: haiulizi tena kwenye kifaa hiki mpaka mfumo ufungwe.</p>
    <input id="cd-pw" class="field" type="password" autocomplete="off" placeholder="Reports password (lazima)">
    <input id="cd-full" class="field" type="password" autocomplete="new-password" placeholder="Code mpya ya FULL ACCESS">
    <input id="cd-stock" class="field" type="password" autocomplete="new-password" placeholder="Code mpya ya kawaida (acha wazi kama hubadilishi)">
    ${m ? `<p class="settings-msg ${m.ok ? "ok" : "err"}">${esc(m.text)}</p>` : ""}
    <button class="btn btn-primary" onclick="saveCodes()">Hifadhi code</button>
  </div>`;
}
async function saveCodes() {
  const v = (id) => document.getElementById(id).value.trim();
  const pw = document.getElementById("cd-pw").value, full = v("cd-full"), stock = v("cd-stock");
  const say = (ok, text) => { UI.codeMsg = { ok, text }; rerender(); };
  if (eeOffline()) return offlineBlocked();
  if (pw !== (STATE.settings.reportsPassword || "eric1234")) return say(false, "Reports password si sahihi.");
  if (!full && !stock) return say(false, "Andika code mpya.");
  if ((full && full.length < 4) || (stock && stock.length < 4)) return say(false, "Code iwe na herufi 4 au zaidi.");
  const fh = full ? await codeHash(full) : (STATE.settings.fullCodeHash || FULL_CODE_HASH), sh = stock ? await codeHash(stock) : (STATE.settings.stockCodeHash || STOCK_CODE_HASH);
  if (fh === sh) return say(false, "Code mbili lazima ziwe tofauti.");
  if (full) STATE.settings.fullCodeHash = fh;
  if (stock) STATE.settings.stockCodeHash = sh;
  saveSettings();
  say(true, "✅ Code zimehifadhiwa — zinafanya kazi kwenye vifaa vyote.");
}
