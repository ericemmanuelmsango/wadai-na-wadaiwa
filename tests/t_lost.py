"""Mauzo yaliyopotea: rekodi ya stock 'Sale' ipo lakini mauzo hayapo -> paneli + kurudisha. Pia mauzo mapya yanaenda pamoja na stock."""
import sys, json, os, datetime
sys.path.insert(0, "/home/claude/msango-maduka/tests")
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
import http.server, threading, functools
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8825), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
FAKE = open("/home/claude/msango-maduka/tests/fakefb.js").read()
C = "wadai_na_wadaiwa/"; D = datetime.date.today().isoformat()
import time
def b36(n):
    a="0123456789abcdefghijklmnopqrstuvwxyz"; o=""
    while n: o=a[n%36]+o; n//=36
    return o
T0=int(time.time()*1000)-3600000
MS1="id-aaa"+b36(T0); MS2="id-bbb"+b36(T0+400)
store = {C + "data": {"settings": {"appPassword": None}},
  C + "stockItems__0": {"part": 0, "of": 1, "items": [{"id": "c1", "name": "CHAIN", "store": "dukani"}]},
  C + "stockMovements__0": {"part": 0, "of": 1, "items": [
     {"id": "m0", "itemId": "c1", "type": "in", "qty": 20, "date": D},
     {"id": MS1, "itemId": "c1", "type": "out", "qty": 2, "destination": "Sale", "date": D},
     {"id": MS2, "itemId": "c1", "type": "out", "qty": 3, "destination": "Sale", "date": D},
     {"id": "ms3", "itemId": "c1", "type": "out", "qty": 1, "destination": "Sale", "date": D, "hidden": True}]},
  C + "products__0": {"part": 0, "of": 1, "items": [{"id": "p1", "name": "CHAIN", "price": 12000}]},
  C + "sales__0": {"part": 0, "of": 1, "items": [{"id": "s1", "itemId": "c1", "itemName": "CHAIN", "sellPrice": 12000, "qty": 2, "total": 24000, "date": D, "movementId": MS1, "store": "dukani", "customer": "MAMA ZUHURA"}]}}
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
    p.goto("http://127.0.0.1:8825/index.html"); p.wait_for_timeout(1500)
    p.wait_for_timeout(2500)
    assert p.evaluate("lostSales().length") == 0
    r = p.evaluate("STATE.sales.find(s=>s.movementId==='"+MS2+"')"); print("auto-restored:", r["id"], r["customer"], r["sellPrice"], r["qty"])
    assert r["customer"] == "MAMA ZUHURA" and r["custGuess"] and abs(r["soldAt"]-(T0+400))<5 and r["id"] == "rs_"+MS2 and r["sellPrice"] == 12000 and r["qty"] == 3 and r["restored"]
    assert p.evaluate("STATE.sales.filter(s=>s.movementId==='ms3').length") == 0   # iliyofutwa makusudi haigusi
    cl = p.evaluate("db.collection('wadai_na_wadaiwa').doc('sales__0').get().then(s=>s.data().items.map(x=>x.id).sort())"); print("cloud sales:", cl)
    assert cl == ["rs_"+MS2, "s1"], cl
    assert "MAMA ZUHURA" in p.evaluate("UI.restOpen=true; restoredSalesPanel()")
    rl = p.evaluate("reportLinesAll().filter(x=>x.restored).length"); assert rl == 1, rl
    p.evaluate("autoRestoreLostSales()"); p.wait_for_timeout(500)
    assert p.evaluate("STATE.sales.length") == 2   # haijirudii
    # mauzo mapya: stock + mauzo pamoja, nakala kwenye rekodi ya stock
    p.evaluate("UI.saleForm={store:'dukani',customer:'Ali',date:todayStr(),_day:todayStr(),rows:[{id:'r1',itemName:'CHAIN',price:'15000',qty:'4'}]}; submitSale()"); p.wait_for_timeout(1200)
    mv = p.evaluate("STATE.stockMovements.find(m=>m.customer==='Ali')"); assert mv and mv["price"] == 15000 and mv["saleId"]
    cl = p.evaluate("Promise.all(['sales__0','stockMovements__0'].map(k=>db.collection('wadai_na_wadaiwa').doc(k).get().then(s=>s.data().items.length)))"); print("cloud sales/moves:", cl)
    assert cl == [3, 5], cl
    assert p.evaluate("qtyOf('c1')") == 20 - 2 - 3 - 1 - 4
    print("ERRS", errs); assert not errs
    b.close()
print("LOST OK")
