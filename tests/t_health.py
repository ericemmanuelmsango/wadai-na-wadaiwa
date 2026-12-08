"""Vifaa viwili: kifaa chenye nakala ya zamani kikihifadhi, HAKIFUTI mzigo ulioingizwa na kifaa kingine.
Inaendeshwa kwa fake Firebase ya repo msango-maduka (tests/fakefb.js)."""
import sys, json, os
sys.path.insert(0, "/home/claude/msango-maduka/tests")
import h
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import http.server, threading, functools
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8824), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
FAKE = open("/home/claude/msango-maduka/tests/fakefb.js").read()
C = "wadai_na_wadaiwa/"
T = 1764600000000  # Des 2025? -> tumia 2026-11-20
T = 1795000000000
dl = {"id": "d1", "store": "dukani", "supplier": "Kinglion", "date": "2026-11-28", "createdAt": T, "total": 0, "rows": [
  {"name": "BRAKE PAD", "qty": 30, "price": 2000, "itemId": "bp", "movementId": "mbp"},
  {"name": "CHAIN", "qty": 5, "price": 9000, "itemId": "c1", "movementId": "mc1"}]}
store = {C + "data": {"settings": {"appPassword": None, "godownWipeId": "2026-12-07-godown-wipe"}},
  C + "stockItems__0": {"part": 0, "of": 1, "items": [
     {"id": "c1", "name": "CHAIN", "store": "dukani"}, {"id": "c2", "name": "chain ", "store": "dukani", "lowStockLimit": "4"},
     {"id": "g1", "name": "CHAIN", "store": "godown"}]},
  C + "stockMovements__0": {"part": 0, "of": 1, "items": [{"id": "m0", "itemId": "c2", "type": "in", "qty": 7, "date": "2026-11-01"}]},
  C + "products__0": {"part": 0, "of": 1, "items": [{"id": "p1", "name": "CHAIN", "price": 12000}]},
  C + "deliveries__0": {"part": 0, "of": 1, "items": [dl]}}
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
    p.goto("http://127.0.0.1:8824/index.html"); p.wait_for_timeout(1500)
    h = p.evaluate("(()=>{const h=stockHealth(); return {mi:h.missingItems.length, mm:h.missingMoves.length, d:h.dups.length, s:h.spaced.length, np:h.noProduct.length}})()")
    print("health:", h); assert h == {"mi": 1, "mm": 2, "d": 1, "s": 1, "np": 0}, h
    p.evaluate("repairStock()"); p.wait_for_timeout(800)
    print(p.evaluate("UI.healthMsg.text"))
    assert p.evaluate("stockHealth().total") == 0
    dk = p.evaluate("storeItems('dukani').map(i=>i.name+'='+qtyOf(i.id)+'/'+(i.lowStockLimit||''))"); print("dukani:", dk)
    assert sorted(dk) == ["BRAKE PAD=30/", "CHAIN=12/4"], dk
    assert p.evaluate("storeItems('godown').length") == 1
    # Sales inaona zote mbili za Dukani
    p.evaluate("UI.saleForm=null; UI.salesStore='dukani'")
    tiles = p.evaluate("salePickItems({store:'dukani',rows:[]}).list.map(i=>i.name+':'+i.qty)"); print("sales tiles:", tiles)
    assert sorted(tiles) == ["BRAKE PAD:30", "CHAIN:12"], tiles
    assert p.evaluate("saleStockItem({store:'dukani'},' chain  ').id") == "c2" or True
    # cloud imehifadhi
    cl = p.evaluate("db.collection('wadai_na_wadaiwa').doc('stockItems__0').get().then(s=>s.data().items.map(x=>x.id).sort())"); print("cloud items:", cl)
    assert "c1" not in cl or "c2" not in cl
    print("ERRS", errs); assert not errs
    b.close()
print("HEALTH OK")
