"""Vifaa viwili: kifaa chenye nakala ya zamani kikihifadhi, HAKIFUTI mzigo ulioingizwa na kifaa kingine.
Inaendeshwa kwa fake Firebase ya repo msango-maduka (tests/fakefb.js)."""
import sys, json, os
sys.path.insert(0, "/home/claude/msango-maduka/tests")
import h
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import http.server, threading, functools
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8823), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
FAKE = open("/home/claude/msango-maduka/tests/fakefb.js").read()
C = "wadai_na_wadaiwa/"
store = {C + "data": {"settings": {"appPassword": None}},
         C + "stockItems__0": {"part": 0, "of": 1, "items": [{"id": "a", "name": "CHAIN", "store": "dukani"}]},
         C + "stockMovements__0": {"part": 0, "of": 1, "items": [{"id": "m1", "itemId": "a", "type": "in", "qty": 10, "date": "2026-12-01"}]}}
with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context()
    ctx.add_init_script("localStorage.setItem('SCEN', %s);" % json.dumps(json.dumps({"store": store, "user": {"email": "biz@test.com"}, "rules": "open"})))
    def route(r):
        u = r.request.url
        if "firebase-app-compat" in u: return r.fulfill(body=FAKE, content_type="application/javascript")
        if "gstatic" in u or "googleapis" in u: return r.fulfill(body="", content_type="application/javascript")
        if "fonts.g" in u or "jsdelivr" in u: return r.fulfill(body="", content_type="text/css")
        return r.continue_()
    ctx.route("**/*", route)
    p = ctx.new_page(); errs = []
    p.on("pageerror", lambda e: errs.append(str(e)))
    p.goto("http://127.0.0.1:8823/index.html"); p.wait_for_timeout(1500)
    cloud = lambda f: p.evaluate(f"(()=>{{const s=JSON.parse(localStorage.getItem('SCEN')).store; return null}})()")
    print("loaded items:", p.evaluate("STATE.stockItems.map(i=>i.name)"), "qty", p.evaluate("qtyOf('a')"))
    # KIFAA KINGINE kinaingiza mzigo moja kwa moja cloud (kifaa hiki bado hakijaona)
    p.evaluate("""(()=>{ const d=window.__fbstore||null; })()""")
    other = p.evaluate("""db.collection('wadai_na_wadaiwa').doc('stockMovements__0').get().then(s=>s.data())""")
    # andika bila kumjulisha listener: tumia store ya ndani kupitia set kisha rudisha STATE ya zamani
    p.evaluate("""(async()=>{ const old=JSON.parse(JSON.stringify(STATE.stockMovements)); const oldItems=JSON.parse(JSON.stringify(STATE.stockItems));
       const d=(await db.collection('wadai_na_wadaiwa').doc('stockMovements__0').get()).data();
       d.items.push({id:'mX',itemId:'b',type:'in',qty:25,date:'2026-12-01'});
       const di=(await db.collection('wadai_na_wadaiwa').doc('stockItems__0').get()).data(); di.items.push({id:'b',name:'BRAKE PAD',store:'dukani'});
       window.__stale = {old, oldItems, base: MERGE_BASE.stockMovements, baseI: MERGE_BASE.stockItems};
       await db.collection('wadai_na_wadaiwa').doc('stockMovements__0').set(d);
       await db.collection('wadai_na_wadaiwa').doc('stockItems__0').set(di);
       // kifaa hiki kinabaki na nakala ya ZAMANI (kama internet dhaifu)
       STATE.stockMovements=__stale.old; STATE.stockItems=__stale.oldItems; MERGE_BASE.stockMovements=__stale.base; MERGE_BASE.stockItems=__stale.baseI; invalidateStock();
    })()""")
    p.wait_for_timeout(300)
    # kifaa hiki (nakala ya zamani) kinauza CHAIN 2 na kuhifadhi
    p.evaluate("""STATE.stockMovements.push({id:'mS',itemId:'a',type:'out',qty:2,date:'2026-12-01'}); saveStockMovements();
                 STATE.stockItems=STATE.stockItems.map(i=>i.id==='a'?{...i,lowStockLimit:'3'}:i); saveStockItems();""")
    p.wait_for_timeout(800)
    mv = p.evaluate("db.collection('wadai_na_wadaiwa').doc('stockMovements__0').get().then(s=>s.data().items.map(x=>x.id))")
    it = p.evaluate("db.collection('wadai_na_wadaiwa').doc('stockItems__0').get().then(s=>s.data().items.map(x=>x.name+':'+(x.lowStockLimit||'')))")
    print("cloud movements:", mv); print("cloud items:", it)
    assert set(mv) == {"m1", "mX", "mS"}, mv
    assert "BRAKE PAD:" in it and "CHAIN:3" in it, it
    # kufuta kunafanya kazi
    p.evaluate("STATE.stockMovements=STATE.stockMovements.filter(m=>m.id!=='mS'); saveStockMovements()"); p.wait_for_timeout(600)
    mv = p.evaluate("db.collection('wadai_na_wadaiwa').doc('stockMovements__0').get().then(s=>s.data().items.map(x=>x.id))")
    print("after delete:", mv); assert set(mv) == {"m1", "mX"}, mv
    print("screen qty:", p.evaluate("[qtyOf('a'), qtyOf('b')]"))
    assert p.evaluate("[qtyOf('a'), qtyOf('b')]") == [10, 25]
    print("ERRS", errs); assert not errs
    b.close()
print("MERGE OK")
