"""Msango 🐰: anaonekana baada ya kuingia, anatembea, anatangaza mauzo/mzigo mpya, kadi ya hali inafunguka."""
import sys, json, os, http.server, threading, functools
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8825), functools.partial(type("Q", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a: None}), directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
FAKE = open("/home/claude/msango-maduka/tests/fakefb.js").read()
C = "wadai_na_wadaiwa/"
store = {C + "data": {"settings": {"appPassword": "pw1234"}},
  C + "stockItems__0": {"part": 0, "of": 1, "items": [{"id": "a", "name": "CHAIN", "store": "dukani", "lowStockLimit": "5"}]},
  C + "stockMovements__0": {"part": 0, "of": 1, "items": [{"id": "m1", "itemId": "a", "type": "in", "qty": 8, "date": "2026-12-01"}]},
  C + "products__0": {"part": 0, "of": 1, "items": [{"id": "p1", "name": "CHAIN", "price": 12000}]}}
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(viewport={"width": 1100, "height": 700})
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
    print("unlocked:", p.evaluate("appUnlocked()"))
    p.wait_for_timeout(3500)
    assert p.evaluate("getComputedStyle(document.getElementById('eeb')).opacity") == "0", "anaonekana kabla ya kuingia"
    p.fill("input[type=password]", "pw1234"); p.keyboard.press("Enter"); p.wait_for_timeout(3500)
    assert p.evaluate("getComputedStyle(document.getElementById('eeb')).opacity") == "1"
    x0 = p.evaluate("document.getElementById('eeb').style.transform")
    p.screenshot(path=OUT + "/buddy1.png")
    print("say:", p.inner_text("#eeb-say"))
    # mauzo mapya kutoka kifaa kingine
    p.evaluate("""STATE.sales.push({id:'s1',itemId:'a',itemName:'CHAIN',qty:4,total:48000,date:todayStr(),customer:'Juma'});
                  STATE.stockMovements.push({id:'mS',itemId:'a',type:'out',qty:4,destination:'Sale',date:todayStr()}); invalidateStock();""")
    p.wait_for_timeout(9000)
    log = p.evaluate("(()=>{document.querySelector('#eeb .eeb-body').click(); return document.getElementById('eeb-card').innerText})()")
    print(log)
    assert "Mauzo mapya: CHAIN ×4" in log and "inakaribia kuisha" in log, log
    p.screenshot(path=OUT + "/buddy2.png")
    x1 = p.evaluate("document.getElementById('eeb').style.transform"); print("moved", x0, "->", x1); assert x0 != x1
    # mfiche
    p.click("#eeb-card button[data-a=hide]"); p.wait_for_timeout(300)
    assert p.evaluate("document.getElementById('eeb').style.display") == "none" and p.is_visible("#eeb-show")
    print("ERRS", errs); assert not errs
    b.close()
print("BUDDY OK")
