"""v64: mzigo kwa mkupuo mmoja, ⏳/✅, 🆕 mzigo wa karibuni, search inajifuta, hakuna mtandao = hakuna kuhifadhi,
majina yanayofanana (stock inahamia, mauzo yanabadilishwa jina), toleo + kujisasisha."""
import sys, json, os, re
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import http.server, threading, functools
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8824), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
FAKE = open("/home/claude/msango-maduka/tests/fakefb.js").read()
C = "wadai_na_wadaiwa/"
store = {C + "data": {"settings": {"appPassword": "1234"}},
  C + "products__0": {"part": 0, "of": 1, "items": [
     {"id": "p1", "name": "Sporket BM 150", "price": 9000, "buyPrice": 7000},
     {"id": "p2", "name": "sporket bm150", "price": 0},
     {"id": "p3", "name": "Sporket BM 125", "price": 8000}]},
  C + "stockItems__0": {"part": 0, "of": 1, "items": [
     {"id": "a", "name": "Sporket BM 150", "store": "dukani", "category": "Normal goods"},
     {"id": "b", "name": "sporket bm150", "store": "dukani", "category": "Normal goods"},
     {"id": "c", "name": "Sporket BM 125", "store": "dukani", "category": "Normal goods"}]},
  C + "stockMovements__0": {"part": 0, "of": 1, "items": [
     {"id": "m1", "itemId": "a", "type": "in", "qty": 12, "date": "2026-11-01"},
     {"id": "m2", "itemId": "b", "type": "in", "qty": 5, "date": "2026-11-01"},
     {"id": "m3", "itemId": "c", "type": "in", "qty": 4, "date": "2026-11-01"}]},
  C + "sales__0": {"part": 0, "of": 1, "items": [{"id": "s1", "itemId": "b", "itemName": "sporket bm150", "qty": 1, "sellPrice": 9000, "total": 9000, "date": "2026-11-02", "store": "dukani", "customer": "Juma"}]},
  C + "possale_x1": {"id": "x1", "store": "dukani", "date": "2026-11-03", "items": [{"itemId": "b", "name": "sporket bm150", "qty": 1, "price": 9000}], "total": 9000},
}
fails = []
def ok(c, m):
    print(("✅ " if c else "❌ ") + m)
    if not c: fails.append(m)
with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(service_workers="block")
    ctx.add_init_script("if(!localStorage.getItem('SCEN'))localStorage.setItem('SCEN', %s);" % json.dumps(json.dumps({"store": store, "user": {"email": "biz@test.com"}, "rules": "open"})))
    NEWVER = {"v": None}
    def route(r):
        u = r.request.url
        if "firebase-app-compat" in u: return r.fulfill(body=FAKE, content_type="application/javascript")
        if "gstatic" in u or "googleapis" in u: return r.fulfill(body="", content_type="application/javascript")
        if "fonts.g" in u or "jsdelivr" in u: return r.fulfill(body="", content_type="text/css")
        if NEWVER["v"] and "nocache=" in u:
            html = open(os.path.join(ROOT, "index.html")).read().replace("app.js?v=103", "app.js?v=" + NEWVER["v"])
            return r.fulfill(body=html, content_type="text/html")
        return r.continue_()
    ctx.route("**/*", route)
    p = ctx.new_page(); errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.goto("http://127.0.0.1:8824/index.html"); p.wait_for_timeout(1500)
    J = lambda s: p.evaluate(s)
    def unlock():
        J("SESSION_UNLOCKED = true; db.disableNetwork=async()=>{}; db.enableNetwork=async()=>{}; rerender(); 0")
    unlock()
    cloud = lambda doc: J(f"db.collection('wadai_na_wadaiwa').doc('{doc}').get().then(s=>s.exists?s.data():null)")

    J("STATE.stockItems.push({id:'np1',name:'Kiatu cha breki X',store:'godown',category:'Normal goods'}); setPage('mainstore'); 0"); p.wait_for_timeout(200)
    ok("Ziangalie hapa" in p.content() and "Kiatu cha breki X" in p.content(), "ukaguzi unaonyesha majina ya bidhaa zisizo Products")
    J("STATE.stockItems=STATE.stockItems.filter(i=>i.id!=='np1'); setPage('dashboard'); 0")
    # --- toleo chini
    ok("Toleo v71" in (p.inner_text("#ee-ver") or ""), "toleo linaonekana chini: " + p.inner_text("#ee-ver"))

    # --- majina yanayofanana kwenye fomu ya mzigo
    J("setPage('mainstore'); startReceiveStock('dukani')"); p.wait_for_timeout(200)
    rid = J("UI.stockForm.rows[0].id")
    J(f"UI.stockForm.supplier='Kinglion'; UI.stockForm.rows[0].name='SPORKET BM-150'; UI.stockForm.rows[0].qty='10'; UI.stockForm.rows[0].price='7500'; onDeliveryItemChange('{rid}')"); p.wait_for_timeout(200)
    html = p.content()
    ok("Bidhaa hizi zinafanana" in html and "sporket bm150" in html and "Sporket BM 125" not in html.split("Bidhaa hizi zinafanana")[1].split("Hii ni bidhaa MPYA")[0], "inauliza jina sahihi (na BM 125 haichanganywi)")
    J("submitDelivery(false)"); p.wait_for_timeout(200)
    ok("Chagua jina sahihi kwanza" in p.content(), "haikubali kuhifadhi kabla ya kuchagua")
    J(f"pickSimilarName('{rid}', 'Sporket BM 150')"); p.wait_for_timeout(200)
    ok("Futa yaliyobaki" in p.content(), "baada ya kuchagua: kitufe cha kufuta yaliyobaki")
    J("mergeSimilarNames('Sporket BM 150', ['sporket bm150'])"); p.wait_for_timeout(800)
    ok(J("qtyOf('a')") == 12 + 5 - 1, "stock ya jina baya imehamia (12+5-1 POS = %s)" % J("qtyOf('a')"))
    ok(J("STATE.stockItems.some(i=>i.id==='b')") is False, "jina baya limeondoka stock")
    ok(J("STATE.products.filter(p=>p.name.toLowerCase().replace(/\\s/g,'')==='sporketbm150').length") == 1, "Products: moja tu imebaki")
    ok(J("STATE.sales[0].itemName") == "Sporket BM 150" and J("STATE.sales[0].itemId") == "a", "mauzo ya zamani yamebadilishwa jina (2b)")
    ok(cloud("possale_x1")["items"][0]["name"] == "Sporket BM 150", "mauzo ya POS yamebadilishwa jina")
    ok([i["id"] for i in cloud("stockItems__0")["items"]] == ["a", "c"], "cloud: stock items a,c")

    # --- mzigo: transaction moja, ⏳ kisha ✅
    J("""window.__tx=0; window.__rt=db.runTransaction; db.runTransaction=(fn)=>{window.__tx++; return window.__rt(fn)}; 0""")
    J("submitDelivery(false)"); p.wait_for_timeout(800)
    ok(J("__tx") == 1, "mzigo umetumwa kwa transaction MOJA (tx=%s)" % J("__tx"))
    mv = cloud("stockMovements__0")["items"]; dl = cloud("deliveries__0")
    ok(any(m["qty"] == 10 and m["itemId"] == "a" for m in mv) and dl and len(dl["items"]) == 1, "cloud ina idadi + mzigo")
    ok(J("qtyOf('a')") == 26, "stock sasa 26")
    ok("✅ Umefika cloud" in p.content(), "mzigo una ✅ Umefika cloud")
    html = p.content()
    ok("Mzigo wa karibuni" in html and "🆕 MPYA" in html, "🆕 Mzigo wa karibuni + bidhaa imewekwa alama")

    # --- transaction ikishindwa: hakuna kinachofika, ⏳ inaonekana
    J("""db.runTransaction=()=>Promise.reject(new Error('net')); 0""")
    J("startReceiveStock('dukani')"); rid = J("UI.stockForm.rows[0].id")
    J(f"UI.stockForm.supplier='Sali'; UI.stockForm.rows[0].name='Chain kit X'; UI.stockForm.rows[0].qty='3'; onDeliveryItemChange('{rid}'); submitDelivery(false)"); p.wait_for_timeout(500)
    ok(len(cloud("deliveries__0")["items"]) == 1 and not any(i["name"] == "Chain kit X" for i in cloud("stockItems__0")["items"]), "imeshindwa: hakuna kilichofika nusu")
    ok("⏳ Bado haujafika cloud" in p.content(), "⏳ inaonekana kwenye mzigo usiofika")
    J("db.runTransaction = window.__rt; mergeFlush(); 0"); p.wait_for_timeout(600)
    ok(len(cloud("deliveries__0")["items"]) == 2 and any(i["name"] == "Chain kit X" for i in cloud("stockItems__0")["items"]), "ikijaribu tena: yote yamefika pamoja")
    p.wait_for_timeout(200)
    ok("⏳ Bado haujafika cloud" not in p.content(), "⏳ imegeuka ✅")

    # --- search inajifuta ukihama ukurasa
    J("UI.stockSearch='chain'; rerender(); setPage('godown'); setPage('mainstore')")
    ok(J("UI.stockSearch") == "", "search imejifuta")

    # --- hakuna mtandao: haihifadhi, fomu inabaki
    ctx.set_offline(True); p.wait_for_timeout(300)
    J("startReceiveStock('dukani')"); rid = J("UI.stockForm.rows[0].id")
    J(f"UI.stockForm.supplier='Off'; UI.stockForm.rows[0].name='Bolt Z9'; UI.stockForm.rows[0].qty='2'; onDeliveryItemChange('{rid}'); submitDelivery(false)"); p.wait_for_timeout(300)
    ok(J("!!UI.stockForm && UI.stockForm.supplier==='Off'") and not J("STATE.stockItems.some(i=>i.name==='Bolt Z9')"), "bila mtandao: haijahifadhiwa, fomu bado ipo")
    ok("HAIJAHIFADHIWA" in (J("(document.getElementById('ee-toast')||{}).textContent") or ""), "taarifa ya hakuna mtandao imeonekana")
    p.wait_for_timeout(5600)
    ok(J("document.body.classList.contains('ee-offline')"), "vitufe vya kuhifadhi vimezimwa")
    ctx.set_offline(False); p.wait_for_timeout(5600)
    ok("Mtandao umerudi" in (J("(document.getElementById('ee-toast')||{}).textContent") or ""), "taarifa: mtandao umerudi")
    J("submitDelivery(false)"); p.wait_for_timeout(600)
    ok(J("STATE.stockItems.some(i=>i.name==='Bolt Z9')"), "mtandao ukirudi: imehifadhiwa")

    # --- Products: makundi ya majina
    J("STATE.products.push({id:'p9',name:'Brake Pad Boxr'},{id:'p8',name:'Brake pad boxer'}); setPage('products'); UI.simGroups=allSimilarGroups(); rerender()")
    ok(any("Brake" in g[0]["name"] for g in J("UI.simGroups")), "Products: makundi ya majina yanayojirudia yanapatikana")
    gi = [i for i, g in enumerate(J("UI.simGroups")) if "Brake" in g[0]["name"]][0]
    J(f"simToggle({gi}, 'Brake Pad Boxr', true)"); p.wait_for_timeout(200)
    ok("Futa 1 niliyochagua" in p.content() and "⭐ linabaki" in p.content() and "Futa YOTE niliyochagua (1)" in p.content(), "✓ inaonyesha kitufe cha kufuta + ⭐ linalobaki")
    J(f"simToggle({gi}, 'Brake pad boxer', true); simDeleteGroup({gi})"); p.wait_for_timeout(300)
    ok("Acha angalau jina MOJA" in (J("(document.getElementById('ee-toast')||{}).textContent") or ""), "haikubali kufuta majina yote ya kundi")
    J(f"simToggle({gi}, 'Brake pad boxer', false); simDeleteAll()"); p.wait_for_timeout(600)
    ok(J("STATE.products.filter(p=>/brake pad box/i.test(p.name)).map(p=>p.name)") == ["Brake pad boxer"], "imefuta niliyochagua tu: %s" % J("STATE.products.filter(p=>/brake/i.test(p.name)).map(p=>p.name)"))

    # --- bidhaa zenye stock 0
    J("STATE.products.push({id:'z1',name:'Taa ya nyuma Z'},{id:'z2',name:'Mirror ZX'}); STATE.stockItems.push({id:'zi2',name:'Mirror ZX',store:'godown',category:'Normal goods'}); STATE.stockMovements.push({id:'zm1',itemId:'zi2',type:'in',qty:2,date:'2026-11-01'},{id:'zm2',itemId:'zi2',type:'out',qty:2,date:'2026-11-02'}); invalidateStock(); setPage('products'); UI.zeroList=zeroStockList(); rerender(); 0")
    zl = J("UI.zeroList.map(x=>x.name)")
    ok("Taa ya nyuma Z" in zl and "Mirror ZX" in zl and "Sporket BM 150" not in zl, "inaonyesha bidhaa zenye 0 tu: %s" % zl)
    ok("haijawahi kuwa stock" in p.content() and "Godown 0" in p.content(), "inaonyesha kama zilikuwa na stock au la")
    p.emulate_media(media="print"); J("window.print=()=>{}; printZeroList()");
    ok("BIDHAA ZENYE STOCK 0" in J("document.getElementById('ee-print-sheet').textContent") and "Taa ya nyuma Z" in J("document.getElementById('ee-print-sheet').textContent") and J("getComputedStyle(document.getElementById('app')||document.body.firstElementChild).display")=="none", "print: karatasi ina orodha, mengine yamefichwa")
    p.emulate_media(media="screen")
    J("zeroToggle('taayanyumaz',true); zeroToggle('mirrorzx',true)"); p.wait_for_timeout(200)
    ok("Futa niliyochagua (2)" in p.content(), "kitufe cha kufuta kinaonekana")
    J("deleteZeroSelected()"); p.wait_for_timeout(600)
    ok(not J("STATE.products.some(p=>p.id==='z1'||p.id==='z2')") and not J("STATE.stockItems.some(i=>i.id==='zi2')") and not J("STATE.stockMovements.some(m=>m.itemId==='zi2')"), "zimefutwa Products + stock")
    ok(J("stockHealth().total") == 0 or "zi2" not in str(J("stockHealth().missingItems")), "ukaguzi hauzirudishi")
    # stock-only (haipo Products) + Dukani 0 tu
    J("STATE.stockItems.push({id:'so1',name:'Kioo cha taa Q',store:'dukani',category:'Normal goods'},{id:'sd1',name:'Sporket BM 125',store:'godown',category:'Normal goods'}); STATE.stockMovements.push({id:'sdm',itemId:'sd1',type:'in',qty:3,date:'2026-11-01'}); STATE.stockMovements.push({id:'cout',itemId:'c',type:'out',qty:4,date:'2026-11-05'}); invalidateStock(); zeroScope('both'); 0"); p.wait_for_timeout(200)
    zl = J("UI.zeroList.map(x=>x.name)")
    ok("Kioo cha taa Q" in zl and "haipo Products" in p.content(), "inaonyesha bidhaa za stock zisizo Products: %s" % zl)
    ok("Sporket BM 125" not in zl, "BM 125 (Dukani 0, Godown 3) haiko kwenye 'Zote 0'")
    J("zeroScope('dukani')"); zl = J("UI.zeroList.map(x=>x.name)")
    ok("Sporket BM 125" in zl, "Dukani 0: BM 125 inaonekana")
    J("zeroToggle('sporketbm125',true); deleteZeroSelected()"); p.wait_for_timeout(500)
    ok(not J("STATE.stockItems.some(i=>i.id==='c')") and J("STATE.stockItems.some(i=>i.id==='sd1')") and J("STATE.products.some(p=>p.name==='Sporket BM 125')"), "Dukani 0: imefutwa Dukani tu, Godown + Products zinabaki")
    # jina la Products linalotofautiana kidogo na la stock (lina stock) -> si 0
    J("STATE.products.push({id:'tw1',name:'Sprocket BM 150'}); zeroScope('both'); 0")
    ok("Sprocket BM 150" not in J("UI.zeroList.map(x=>x.name)") and "HAZIJAISHA" in p.content(), "jina linalofanana lenye stock halionekani kama 0 (linaonyeshwa kwenye onyo)")
    # --- 🩺 ukaguzi kamili: mzigo upo, idadi haipo
    J("""STATE.stockItems.push({id:'li1',name:'Clutch plate K',store:'dukani',category:'Normal goods'});
       STATE.deliveries.push({id:'dl1',store:'dukani',supplier:'Kinglion',date:'2026-11-20',rows:[{name:'Clutch plate K',qty:7,price:5000,itemId:'li1',movementId:'mvLost'},{name:'Cable Q',qty:4,itemId:'li2',movementId:'mvLost2'}],total:35000,createdAt:Date.parse('2026-11-20')});
       STATE.deliveries.push({id:'dl0',store:'godown',supplier:'Old',date:'2026-10-01',rows:[{name:'Old part',qty:3,itemId:'old1',movementId:'mvOld'}],createdAt:Date.parse('2026-10-01')});
       invalidateStock(); setPage('mainstore'); UI.auditOpen=true; UI.audit=fullAudit(); rerender(); 0""")
    a = J("({now: UI.audit.lostNow.map(x=>x.r.name), pre: UI.audit.lostPre.map(x=>x.r.name)})")
    ok(sorted(a["now"]) == ["Cable Q", "Clutch plate K"] and a["pre"] == ["Old part"], "ukaguzi: mzigo usioingia umegunduliwa %s" % a)
    ok("HAUKUINGIA stock" in p.content() and "bidhaa haipo kabisa" in p.content(), "ukaguzi unaonekana kwenye ukurasa")
    J("auditSelectAll('lostNow', true)"); p.wait_for_timeout(200)
    ok("Rejesha niliyochagua (2)" in p.content(), "kitufe cha kurejesha")
    J("auditRestore()"); p.wait_for_timeout(600)
    ok(J("qtyOf('li1')") == 7 and J("qtyOf('li2')") == 4 and J("STATE.stockItems.some(i=>i.id==='li2'&&i.name==='Cable Q')"), "imerejeshwa: Clutch 7, Cable 4 (bidhaa imerudishwa)")
    ok(J("fullAudit().lostNow.length") == 0, "baada ya kurejesha: hakuna kilichopotea")
    mv = cloud("stockMovements__0")["items"]
    ok(any(m["id"] == "mvLost" and m["qty"] == 7 for m in mv), "cloud ina idadi iliyorejeshwa")
    # --- kujisasisha: toleo jipya + fomu wazi (rasimu) -> inareload na kurudisha fomu
    J("startReceiveStock('godown'); UI.stockForm.supplier='Rasimu Test'; rerender()")
    NEWVER["v"] = "104"
    p.keyboard.press("Shift")                       # mtumiaji "anaandika" sasa hivi
    J("window.__notReloaded = 1; __eeUpdate.check(); 0"); p.wait_for_timeout(6000)
    ok(J("window.__notReloaded === 1") and "Toleo jipya" in p.inner_text("#ee-ver"), "toleo jipya limegunduliwa, lakini inasubiri (unaandika)")
    with p.expect_navigation(timeout=40000):
        pass
    p.wait_for_timeout(2000); unlock()
    ok(J("window.__notReloaded") is None, "imejireload yenyewe baada ya kuacha kuandika")
    ok(J("UI.stockForm && UI.stockForm.supplier") == "Rasimu Test", "fomu ambayo haikusave imerudi baada ya reload")
    print("ERRS", errs)
    ok(not errs, "hakuna JS errors")
print("FAILS:", fails)
sys.exit(1 if fails else 0)
