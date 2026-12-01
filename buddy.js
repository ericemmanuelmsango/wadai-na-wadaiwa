/* =====================================================================
   🐰 MSANGO — msaidizi hai wa skrini.
   Anatembea chini ya skrini, anakagua mfumo kila sekunde 3 na kutangaza yanayoendelea:
   mauzo mapya (Wadai + POS), mzigo uliopokelewa, stock iliyotoka, madeni mapya, stock ndogo,
   matatizo ya stock (🩺), hali ya mtandao na kuhifadhi. Gusa ili uone muhtasari.
   Kiasi cha pesa kinaonyeshwa tu kama Ripoti zimefunguliwa (UI.financialsUnlocked).
   Anajificha kwenye fomu/dirisha, na unaweza kumficha (anakumbukwa kwenye kifaa hiki).
   ===================================================================== */
(function () {
  const KEY = "ee_buddy_off";
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const css = `
  #eeb{position:fixed;top:0;left:0;z-index:95;width:66px;height:126px;pointer-events:none;will-change:transform}
  #eeb .eeb-body{position:absolute;inset:0;cursor:pointer;pointer-events:auto;transform-origin:50% 100%}
  #eeb img{width:66px;height:auto;display:block;filter:drop-shadow(0 6px 8px rgba(11,27,48,.28));user-select:none;-webkit-user-drag:none}
  #eeb.walk .eeb-body{animation:eeb-hop .5s ease-in-out infinite}
  #eeb.idle .eeb-body{animation:eeb-breath 2.6s ease-in-out infinite}
  #eeb.happy .eeb-body{animation:eeb-jump .55s ease-out 2}
  #eeb.worry img{filter:drop-shadow(0 6px 8px rgba(11,27,48,.28)) saturate(.55) hue-rotate(-12deg)}
  #eeb.flip .eeb-body{transform:scaleX(-1)}
  #eeb .eeb-badge{position:absolute;top:2px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#dc2636;color:#fff;font:800 11px/20px system-ui,sans-serif;text-align:center;padding:0 5px;box-shadow:0 2px 6px rgba(0,0,0,.25);pointer-events:none}
  #eeb .eeb-dot{position:absolute;bottom:4px;left:-2px;width:12px;height:12px;border-radius:50%;border:2px solid #fff;pointer-events:none}
  #eeb-say{position:fixed;z-index:91;max-width:260px;background:#fff;color:#0e2a3f;border-radius:14px;padding:9px 12px;font:600 12.5px/1.35 system-ui,sans-serif;box-shadow:0 8px 26px rgba(11,27,48,.22);opacity:0;transform:translateY(6px);transition:opacity .25s,transform .25s;pointer-events:none}
  #eeb-say.on{opacity:1;transform:none}
  #eeb-say.below:after{top:-7px;bottom:auto;border-top:0;border-bottom:7px solid #fff}
  [data-theme=dark] #eeb-say.below:after{border-bottom-color:#1d2a3d}
  #eeb-say:after{content:"";position:absolute;bottom:-7px;left:var(--tail,24px);border:7px solid transparent;border-bottom:0;border-top-color:#fff}
  [data-theme=dark] #eeb-say{background:#1d2a3d;color:#e8eef7}
  [data-theme=dark] #eeb-say:after{border-top-color:#1d2a3d}
  #eeb-card{position:fixed;z-index:120;bottom:146px;width:290px;max-width:calc(100vw - 20px);background:#fff;color:#0e2a3f;border-radius:16px;box-shadow:0 14px 40px rgba(11,27,48,.3);padding:14px;font:500 13px/1.45 system-ui,sans-serif}
  [data-theme=dark] #eeb-card{background:#1d2a3d;color:#e8eef7}
  #eeb-card h4{margin:0 0 8px;font-size:14px}
  #eeb-card .r{display:flex;justify-content:space-between;gap:8px;padding:5px 0;border-top:1px solid rgba(130,144,164,.25)}
  #eeb-card .r b{font-weight:700}
  #eeb-card .btns{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
  #eeb-card button{border:0;border-radius:9px;padding:7px 10px;font:700 12px system-ui,sans-serif;cursor:pointer;background:#e8eef7;color:#0e2a3f}
  #eeb-card button.p{background:#0e7a4f;color:#fff}
  #eeb-card .log{max-height:130px;overflow:auto;margin-top:6px;font-size:11.5px;color:#6b7280}
  #eeb-card .log div{padding:3px 0}
  #eeb-show{position:fixed;bottom:10px;right:10px;z-index:90;border:0;border-radius:50%;width:40px;height:40px;background:#fff;box-shadow:0 4px 14px rgba(11,27,48,.25);font-size:20px;cursor:pointer}
  @keyframes eeb-hop{0%,100%{translate:0 0;rotate:-3deg}50%{translate:0 -7px;rotate:3deg}}
  @keyframes eeb-breath{0%,100%{scale:1 1}50%{scale:1.02 .98}}
  @keyframes eeb-jump{0%{translate:0 0}40%{translate:0 -22px}100%{translate:0 0}}
  @media print{#eeb,#eeb-say,#eeb-card,#eeb-show{display:none!important}}`;

  let el, body, img, say, card, badge, dot, showBtn;
  let x = 30, y = 9999, dir = 1, target = null, pauseUntil = 0, sayUntil = 0, lastFrame = 0;
  const queue = [], log = [];
  let seen = null, lastNet = null, lastPend = 0, lastHealth = 0, lowSeen = null, tick = 0;

  const off = () => { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } };
  const S = () => (typeof STATE !== "undefined" ? STATE : null);
  const money = (n) => { try { return typeof fmt === "function" ? fmt(n) : "TSh " + Math.round(n).toLocaleString(); } catch (e) { return String(n); } };
  const fin = () => typeof UI !== "undefined" && !!UI.financialsUnlocked;
  const today = () => { try { return todayStr(); } catch (e) { return new Date().toISOString().slice(0, 10); } };
  const esc2 = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function build() {
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    el = document.createElement("div"); el.id = "eeb"; el.className = "idle"; el.dataset.locked = "1";
    el.innerHTML = `<div class="eeb-body" title="Msango — gusa kuona hali ya mfumo"><img src="buddy.png?v=1" alt="Msango"></div><span class="eeb-badge" style="display:none"></span><span class="eeb-dot"></span>`;
    body = el.querySelector(".eeb-body"); img = el.querySelector("img"); badge = el.querySelector(".eeb-badge"); dot = el.querySelector(".eeb-dot");
    body.addEventListener("click", (e) => { e.stopPropagation(); toggleCard(); });
    say = document.createElement("div"); say.id = "eeb-say";
    showBtn = document.createElement("button"); showBtn.id = "eeb-show"; showBtn.textContent = "🐰"; showBtn.title = "Mrudishe Msango";
    showBtn.onclick = () => { try { localStorage.removeItem(KEY); } catch (e) {} apply(); speak("Nimerudi! 🐰 Naendelea kukagua mfumo.", "happy"); };
    document.body.append(el, say, showBtn);
    document.addEventListener("click", (e) => { if (card && !card.contains(e.target)) closeCard(); });
    apply();
  }
  function apply() {
    const o = off();
    el.style.display = o ? "none" : ""; showBtn.style.display = o ? "" : "none";
    if (o) { say.classList.remove("on"); closeCard(); }
  }
  // asiingilie kazi: jificha dirisha (modal) likiwa wazi au mtu akiandika kwenye fomu
  function busy() {
    if (document.querySelector(".modal-overlay")) return true;
    const a = document.activeElement;
    return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && window.innerWidth < 700);
  }
  function bounds() {
    let L = 6;
    const sb = document.querySelector(".sidebar");
    if (sb) { const r = sb.getBoundingClientRect(); if (r.width > 0 && getComputedStyle(sb).display !== "none" && r.right < window.innerWidth * 0.6) L = r.right + 6; }
    const top = document.querySelector(".topbar"); const T = top ? Math.max(6, top.getBoundingClientRect().bottom + 6) : 6;
    return { L, R: window.innerWidth - 76, T, B: window.innerHeight - 136 };
  }

  /* ---------- kutembea ---------- */
  function frame(t) {
    requestAnimationFrame(frame);
    if (!el || off()) return;
    const dt = Math.min(64, t - (lastFrame || t)); lastFrame = t;
    const hide = busy() || el.dataset.locked === "1";
    el.style.opacity = hide ? "0" : ""; el.style.pointerEvents = hide ? "none" : "";
    const { L, R, T, B } = bounds();
    if (x < L) x = L; if (x > R) x = R; if (y > B) y = B; if (y < T) y = Math.min(T, B);
    const now = Date.now();
    if (reduce || card || now < pauseUntil || now < sayUntil) {
      if (!el.classList.contains("happy")) el.className = el.className.replace(/\b(walk|idle)\b/g, "").trim() + " idle";
    } else {
      // anatembea SKRINI NZIMA: kila safari ni sehemu mpya (juu/chini/kushoto/kulia)
      if (!target || Math.hypot(target.x - x, target.y - y) < 4) {
        if (target) { target = null; pauseUntil = now + 1800 + Math.random() * 4200; return; }
        target = { x: L + Math.random() * Math.max(0, R - L), y: T + Math.random() * Math.max(0, B - T) };
      }
      const dx = target.x - x, dy = target.y - y, d = Math.hypot(dx, dy) || 1, step = Math.min(d, 0.07 * dt);   // ~70px kwa sekunde
      x += (dx / d) * step; y += (dy / d) * step;
      if (Math.abs(dx) > 2) dir = dx > 0 ? 1 : -1;
      el.classList.toggle("flip", dir < 0);
      if (!el.classList.contains("happy")) el.className = el.className.replace(/\b(walk|idle)\b/g, "").trim() + " walk";
    }
    el.style.transform = `translate(${x}px, ${y}px)`;
    placeBubble();
  }
  function placeBubble() {
    if (!say.classList.contains("on")) return;
    const w = say.offsetWidth || 220;
    const h = say.offsetHeight || 50;
    let left = x + 33 - 24; left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    const above = y - h - 12 > 8;   // juu yake; akiwa juu kabisa, kiputo kinakaa chini yake
    say.style.left = left + "px"; say.style.bottom = "auto"; say.style.top = (above ? y - h - 10 : y + 132) + "px";
    say.classList.toggle("below", !above);
    say.style.setProperty("--tail", Math.max(12, Math.min(w - 20, x + 33 - left - 7)) + "px");
  }

  /* ---------- kuongea ---------- */
  function speak(text, mood, onTap) {
    log.unshift({ t: new Date(), text }); log.length = Math.min(log.length, 30);
    queue.push({ text, mood, onTap });
    if (queue.length > 4) queue.splice(0, queue.length - 4);
  }
  function nextSay() {
    if (off() || Date.now() < sayUntil || !queue.length) { if (Date.now() >= sayUntil) say.classList.remove("on"); return; }
    const m = queue.shift();
    say.innerHTML = esc2(m.text);
    say.style.pointerEvents = m.onTap ? "auto" : "none"; say.style.cursor = m.onTap ? "pointer" : "";
    say.onclick = m.onTap ? () => { m.onTap(); say.classList.remove("on"); } : null;
    say.classList.add("on"); placeBubble();
    sayUntil = Date.now() + Math.max(4200, Math.min(9000, m.text.length * 75));
    el.classList.remove("worry");
    if (m.mood === "happy") { el.classList.add("happy"); setTimeout(() => el.classList.remove("happy"), 1200); }
    if (m.mood === "worry") el.classList.add("worry");
  }

  /* ---------- kukagua mfumo ---------- */
  function status() {
    const s = S(); const u = typeof UI !== "undefined" ? UI : {};
    const sync = u.sync;
    const net = !sync ? "connecting" : sync.fromCache ? "offline" : "live";
    let pend = 0;
    try { if (typeof MERGE_PENDING !== "undefined") Object.values(MERGE_PENDING).forEach((p) => { pend += Object.keys(p.ups || {}).length + Object.keys(p.dels || {}).length; }); } catch (e) {}
    let health = 0; try { if (typeof stockHealth === "function") health = stockHealth().total; } catch (e) {}
    let low = []; try { if (typeof isLowStock === "function") low = s.stockItems.filter((it) => isLowStock(it) && qtyOf(it.id) > 0); } catch (e) {}
    let zero = 0; try { zero = s.stockItems.filter((it) => qtyOf(it.id) <= 0).length; } catch (e) {}
    const td = today();
    const sales = (s.sales || []).filter((x) => x.date === td);
    const pos = (s.posSales || []).filter((x) => !x.deleted && x.date === td);
    const salesTot = sales.reduce((a, x) => a + (Number(x.total) || 0), 0) + pos.reduce((a, x) => a + (Number(x.total) || 0), 0);
    return { net, pend, health, low, zero, salesN: sales.length + pos.length, salesTot, err: u.err };
  }
  function check() {
    const s = S();
    if (!s || typeof STATE_LOADED === "undefined" || !STATE_LOADED) return;
    // asionekane wala kusema kitu kabla ya kuingia kwa password (mfumo umefungwa)
    const locked = !!document.querySelector(".login-wrap") || (typeof UI !== "undefined" && UI.needDeviceLogin) || (typeof appUnlocked === "function" && !appUnlocked());
    el.dataset.locked = locked ? "1" : "";
    if (locked) { say.classList.remove("on"); closeCard(); return; }
    const ids = (arr) => new Set((arr || []).map((x) => x && x.id));
    const st = status();
    if (!seen) {   // mara ya kwanza: kumbuka kilichopo, usitangaze ya zamani
      seen = { sales: ids(s.sales), pos: ids(s.posSales), del: ids(s.deliveries), mv: ids(s.stockMovements), ent: ids(s.entries) };
      lowSeen = new Set(st.low.map((i) => i.id)); lastNet = st.net; lastHealth = st.health;
      speak(`Habari! Mimi ni Msango 🐰 Ninakagua mfumo wako. ${st.net === "live" ? "Mtandao uko sawa 🟢" : "Ninasubiri mtandao…"}`, "happy");
      if (st.health) speak(`🩺 Nimeona matatizo ${st.health} ya stock — gusa hapa nikupeleke kurekebisha.`, "worry", goFix);
      return;
    }
    // mauzo mapya (Wadai)
    const nSales = (s.sales || []).filter((x) => x && !seen.sales.has(x.id));
    if (nSales.length) {
      const first = nSales[0]; const tot = nSales.reduce((a, x) => a + (Number(x.total) || 0), 0);
      speak(`💰 Mauzo mapya: ${first.itemName} ×${first.qty}${nSales.length > 1 ? ` na mengine ${nSales.length - 1}` : ""}${first.customer ? " — " + first.customer : ""}${fin() ? " · " + money(tot) : ""}`, "happy");
    }
    const nPos = (s.posSales || []).filter((x) => x && !x.deleted && !seen.pos.has(x.id));
    if (nPos.length) speak(`🧾 POS imeuza ${nPos.length === 1 ? "risiti " + (nPos[0].no || "") : nPos.length + " risiti"}${nPos[0].customer ? " — " + nPos[0].customer : ""}${fin() ? " · " + money(nPos.reduce((a, x) => a + (Number(x.total) || 0), 0)) : ""}`, "happy");
    const nDel = (s.deliveries || []).filter((x) => x && !seen.del.has(x.id));
    nDel.forEach((d) => speak(`📦 Mzigo umepokelewa ${d.store === "godown" ? "Godown" : "Dukani"} kutoka ${d.supplier} — bidhaa ${(d.rows || []).length}`, "happy"));
    const delIds = new Set(nDel.map((d) => d.id));
    const nOut = (s.stockMovements || []).filter((m) => m && !seen.mv.has(m.id) && m.type === "out" && m.destination && m.destination !== "Sale");
    if (nOut.length) { const it = typeof itemById === "function" ? itemById(nOut[0].itemId) : null; speak(`🚚 Stock imetoka: ${it ? it.name : "bidhaa"} ${nOut[0].qty} → ${nOut[0].destination}${nOut.length > 1 ? ` (+${nOut.length - 1})` : ""}`); }
    const nIn = (s.stockMovements || []).filter((m) => m && !seen.mv.has(m.id) && m.type === "in" && !delIds.has(m.deliveryId) && !m.restored);
    if (nIn.length && !nDel.length) { const it = typeof itemById === "function" ? itemById(nIn[0].itemId) : null; speak(`➕ Stock imeongezwa: ${it ? it.name : "bidhaa"} ${nIn[0].qty}${nIn.length > 1 ? ` (+${nIn.length - 1})` : ""}`); }
    const nEnt = (s.entries || []).filter((x) => x && !seen.ent.has(x.id));
    if (nEnt.length) speak(`📒 Rekodi mpya ya deni: ${nEnt[0].name || "mteja"}${nEnt.length > 1 ? ` na nyingine ${nEnt.length - 1}` : ""}`);
    seen = { sales: ids(s.sales), pos: ids(s.posSales), del: ids(s.deliveries), mv: ids(s.stockMovements), ent: ids(s.entries) };
    // stock ndogo mpya
    const nowLow = st.low.filter((i) => !lowSeen.has(i.id));
    if (nowLow.length) speak(`⚠️ Stock inakaribia kuisha: ${nowLow.slice(0, 3).map((i) => i.name + " (" + qtyOf(i.id) + ")").join(", ")}${nowLow.length > 3 ? "…" : ""}`, "worry", () => typeof setPage === "function" && setPage("mainstore"));
    lowSeen = new Set(st.low.map((i) => i.id));
    // mtandao
    if (st.net !== lastNet) {
      if (st.net === "offline") speak("🔴 Mtandao umekatika. Usijali — ninashika mabadiliko na nitayatuma ukirudi.", "worry");
      else if (st.net === "live" && lastNet === "offline") speak("🟢 Mtandao umerudi! Ninatuma kila kitu kilichokuwa kinasubiri…", "happy");
      lastNet = st.net;
    }
    if (st.pend && !lastPend && st.net === "offline") speak(`🟡 Mabadiliko ${st.pend} yanasubiri mtandao — yako salama kwenye kifaa hiki.`, "worry");
    if (!st.pend && lastPend) speak("✅ Mabadiliko yote yamefika cloud. Vifaa vyote vinaona sawa.", "happy");
    lastPend = st.pend;
    if (st.health && st.health !== lastHealth) speak(`🩺 Matatizo ${st.health} ya stock — gusa nikupeleke kurekebisha.`, "worry", goFix);
    if (!st.health && lastHealth) speak("🩺 Stock iko sawa sasa 👍", "happy");
    lastHealth = st.health;
    // ujumbe wa utulivu mara kwa mara
    if (++tick % 100 === 0 && !queue.length) {   // ~kila dakika 5
      speak(st.health ? `🩺 Bado kuna matatizo ${st.health} ya stock.` : `✅ Nimekagua: kila kitu kiko sawa. Mauzo ya leo: ${st.salesN}${fin() ? " · " + money(st.salesTot) : ""}`, st.health ? "worry" : null, st.health ? goFix : null);
    }
    // alama
    const n = st.health + (st.net === "offline" ? 1 : 0);
    badge.style.display = n ? "" : "none"; badge.textContent = n;
    dot.style.background = st.net === "live" ? (st.pend ? "#f59e0b" : "#10b981") : st.net === "offline" ? "#dc2636" : "#9ca3af";
    if (card) renderCard();
  }
  function goFix() { if (typeof setPage === "function") { if (typeof UI !== "undefined") UI.page = "mainstore"; setPage("mainstore"); window.scrollTo({ top: 0, behavior: "smooth" }); } }

  /* ---------- kadi ya muhtasari ---------- */
  function toggleCard() { if (card) closeCard(); else { card = document.createElement("div"); card.id = "eeb-card"; card.addEventListener("click", (e) => e.stopPropagation()); document.body.appendChild(card); renderCard(); } }
  function closeCard() { if (card) { card.remove(); card = null; } }
  function renderCard() {
    const st = status();
    const left = Math.max(10, Math.min(x - 20, window.innerWidth - 300));
    card.style.left = left + "px";
    const ch = card.offsetHeight || 340;
    card.style.bottom = "auto";
    card.style.top = Math.max(8, Math.min(y - ch - 10 > 8 ? y - ch - 10 : y + 132, window.innerHeight - ch - 8)) + "px";
    const net = st.net === "live" ? "🟢 Live" : st.net === "offline" ? "🔴 Offline" : "⚪ Inaunganisha";
    card.innerHTML = `<h4>🐰 Msango — hali ya mfumo</h4>
      <div class="r"><span>Mtandao</span><b>${net}</b></div>
      <div class="r"><span>Yanayosubiri kutumwa</span><b>${st.pend ? "🟡 " + st.pend : "✅ 0"}</b></div>
      <div class="r"><span>Ukaguzi wa stock</span><b>${st.health ? "⚠️ " + st.health + " matatizo" : "✅ Sawa"}</b></div>
      <div class="r"><span>Stock ndogo / imeisha</span><b>${st.low.length} / ${st.zero}</b></div>
      <div class="r"><span>Mauzo ya leo</span><b>${st.salesN}${fin() ? " · " + esc2(money(st.salesTot)) : ""}</b></div>
      ${st.err ? `<div class="r"><span style="color:#dc2636">${esc2(st.err)}</span></div>` : ""}
      <div class="log">${log.slice(0, 12).map((l) => `<div>${l.t.toTimeString().slice(0, 5)} · ${esc2(l.text)}</div>`).join("") || "<div>Bado hakuna shughuli mpya.</div>"}</div>
      <div class="btns">
        ${st.health ? `<button class="p" data-a="fix">🩺 Rekebisha stock</button>` : ""}
        ${st.low.length ? `<button data-a="low">⚠️ Stock ndogo</button>` : ""}
        <button data-a="hide">🙈 Mfiche</button><button data-a="close">Funga</button>
      </div>`;
    card.querySelectorAll("button[data-a]").forEach((b) => (b.onclick = () => {
      const a = b.dataset.a;
      if (a === "fix") { closeCard(); goFix(); }
      if (a === "low") { closeCard(); if (typeof setPage === "function") setPage("mainstore"); }
      if (a === "hide") { try { localStorage.setItem(KEY, "1"); } catch (e) {} apply(); }
      if (a === "close") closeCard();
    }));
  }

  function start() {
    build();
    requestAnimationFrame(frame);
    setInterval(() => { try { check(); } catch (e) {} nextSay(); }, 3000);
    window.addEventListener("resize", () => { if (card) renderCard(); });
    window.EEBuddy = { speak, check, status };
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
