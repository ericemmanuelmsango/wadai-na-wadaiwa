"""v131: code za ulinzi — code ya kawaida (kazi moja) na full access. Firebase ni ya bandia (hakuna data halisi)."""
import os, threading, functools, http.server
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/index.html"
FAKE = """(()=>{const nop=()=>Promise.resolve();
const doc=(id)=>({id,set:(d)=>{(window.__sets=window.__sets||[]).push([id,JSON.parse(JSON.stringify(d||{}))]);return nop()},update:nop,delete:nop,get:()=>Promise.resolve({exists:false,data:()=>({})}),onSnapshot:()=>()=>{}});
const col={doc,get:()=>Promise.resolve({forEach(){},size:0}),onSnapshot:()=>()=>{},where(){return col}};
const db={collection:()=>col,enablePersistence:nop,disableNetwork:nop,enableNetwork:nop,batch:()=>({set(){},delete(){},update(){},commit:nop}),runTransaction:nop,settings(){},waitForPendingWrites:nop};
const auth={currentUser:null,onAuthStateChanged:()=>()=>{},signInAnonymously:nop};
const fs=()=>db;fs.FieldValue={delete:()=>null,serverTimestamp:()=>0};fs.FieldPath={documentId:()=>'x'};
window.firebase={initializeApp(){},firestore:fs,auth:()=>auth,apps:[]};})();"""
fails = []
def ok(c, m):
    print(("OK   " if c else "FAIL ") + m)
    if not c: fails.append(m)
with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(service_workers="block", viewport={"width": 1280, "height": 900})
    def route(r):
        u = r.request.url
        if "firebase-app-compat" in u: return r.fulfill(body=FAKE, content_type="application/javascript")
        if u.startswith("http://127.0.0.1"): return r.continue_()
        return r.fulfill(body="", content_type="application/javascript")
    ctx.route("**/*", route)
    p = ctx.new_page(); errs = []
    p.on("pageerror", lambda e: errs.append(str(e))); p.on("dialog", lambda d: d.accept())
    p.goto(URL); p.wait_for_timeout(800)
    J = p.evaluate
    def boot():
        J("""()=>{eeOffline=()=>false; AUTH_READY=true; STATE_LOADED=true; UI.needDeviceLogin=false; SESSION_UNLOCKED=true;
        STATE.settings={appPassword:'1234',reportsPassword:'rep1', ...(window.__keep||{})};
        STATE.products=[{id:'p1',name:'Brake Pad',price:9000,buyPrice:7000},{id:'p2',name:'Chain',price:5000}];
        STATE.stockItems=[{id:'a',name:'Brake Pad',store:'dukani',category:'Normal goods'}];
        STATE.stockMovements=[{id:'m1',itemId:'a',type:'in',qty:10,date:'2026-12-01'}]; STATE.sales=[]; STATE.deliveries=[]; rerender();}""")
    J("codeHash('kaz1').then(h=>{window.__keep={stockCodeHash:h};})")   # code ya majaribio tu, si halisi
    boot()
    asks = lambda: p.locator("#linda-modal").count() == 1
    def code(c): p.fill("#linda-code", c); p.press("#linda-code", "Enter"); p.wait_for_timeout(200)
    def cancel():
        if asks(): p.click("#linda-no")

    # --- code ya kawaida: kuongeza bidhaa
    J("setPage('products')")
    p.fill("#pr-name", "Mpya X"); p.fill("#pr-price", "100"); p.locator("button[onclick='addProduct()']").click()
    ok(asks() and J("STATE.products.length") == 2, "kuongeza bidhaa: inaomba code, haijaongeza")
    code("0000"); ok(asks() and "si sahihi" in p.inner_text("#linda-err"), "code mbaya inakataliwa")
    J("rerender()"); ok(p.input_value("#pr-name") == "Mpya X", "ulichoandika hakipotei wakati wa code")
    code("kaz1"); ok(not asks() and J("STATE.products.some(x=>x.name==='Mpya X')"), "kaz1: bidhaa imeongezwa")
    p.fill("#pr-name", "Mpya Y"); p.locator("button[onclick='addProduct()']").click()
    ok(asks() and not J("STATE.products.some(x=>x.name==='Mpya Y')"), "bidhaa ya pili: inaomba code tena"); cancel()

    # --- jina la bidhaa
    J("UI.openProductLetters={B:true};rerender()")
    ed = p.locator("button[onclick*=\"fungua('editingProductId','p1')\"]"); ed.click()
    ok(asks(), "✏️ jina la bidhaa: inaomba code"); code("kaz1")
    p.fill("#edit-name-p1", "Brake Pad 2"); J("rerender")
    p.fill("#edit-name-p1", "Brake Pad 2"); p.locator("button[onclick=\"saveProductPrice('p1')\"]").click()
    ok(not asks() and J("STATE.products[0].name") == "Brake Pad 2", "Save haiombi tena, jina limebadilika")
    p.locator("button[onclick*=\"fungua('editingProductId','p1')\"]").click(); ok(asks(), "kuhariri tena: inaomba code tena"); code("kaz1")
    p.locator("button:has-text('Cancel')").first.click(); ok(J("LINDA.key") is None, "Cancel inafunga")
    p.locator("button[onclick=\"trashProduct('p1')\"]").click(); ok(asks() and not J("!!STATE.products[0].deleted"), "kufuta bidhaa: inaomba code"); cancel()

    # --- kupokea mzigo
    J("setPage('mainstore')"); p.locator("button[onclick=\"startReceiveStock('dukani')\"]").click()
    ok(asks() and J("UI.stockForm==null"), "Pokea Mzigo: inaomba code"); code("kaz1"); ok(J("!!UI.stockForm"), "fomu imefunguka")
    J("submitDelivery(false)"); ok(not asks() and J("!!UI.stockForm"), "fomu haijakamilika: haiulizi code, fomu inabaki")
    J("UI.stockForm.supplier='S';UI.stockForm.rows[0].name='Chain';UI.stockForm.rows[0].qty='3';submitDelivery(false)")
    ok(J("STATE.deliveries.length") == 1 and not asks(), "mzigo umehifadhiwa bila kuulizwa tena")
    J("startReceiveStock('dukani')"); ok(asks(), "mzigo wa pili: inaomba code tena"); code("kaz1")
    J("setPage('products');setPage('mainstore')"); J("UI.stockForm.supplier='S';UI.stockForm.rows[0].name='Chain';UI.stockForm.rows[0].qty='3';submitDelivery(false)")
    ok(asks() and J("STATE.deliveries.length") == 1, "ukihama ukurasa: Save inaomba code"); code("kaz1"); ok(J("STATE.deliveries.length") == 2, "...na inahifadhi baada ya code")
    J("openQuickReceive('a')"); code("kaz1"); J("Object.assign(UI.quickRcv,{supplier:'S',qty:'4'});saveQuickReceive()")
    ok(J("qtyOf('a')") == 14 and not asks(), "Pokea hapa inafanya kazi (10+4)")
    J("openEditQty('a')"); ok(asks(), "kubadilisha idadi: inaomba code"); code("kaz1"); J("UI.editQtyVal='20';saveEditQty()"); ok(J("qtyOf('a')") == 20, "idadi 20")
    J("deleteStockItemFull('a')"); ok(asks() and J("STATE.stockItems.some(x=>x.id==='a')"), "kufuta stock: inaomba code"); cancel()

    # --- kuuza hakuzuiliwi
    J("""()=>{setPage('sales');startNewSale();const r=UI.saleForm.rows[0];Object.assign(r,{name:'Brake Pad 2',itemName:'Brake Pad 2',qty:'2',price:'9000',sellPrice:'9000'});UI.saleForm.customer='Juma';submitSale();}""")
    ok(not asks() and J("STATE.sales.length") == 1 and J("qtyOf('a')") == 18, "kuuza bila code (stock 18)")

    # --- full access
    J("setPage('settings')"); p.fill("#cd-pw", "wrong"); p.fill("#cd-full", "boss99"); p.click("button[onclick='saveCodes()']"); p.wait_for_timeout(200)
    ok(not J("!!STATE.settings.fullCodeHash"), "kuweka full code kunahitaji reports password")
    p.fill("#cd-pw", "rep1"); p.fill("#cd-full", "kaz1"); p.click("button[onclick='saveCodes()']"); p.wait_for_timeout(200); ok("tofauti" in p.content() and not J("!!STATE.settings.fullCodeHash"), "code mbili haziwezi kufanana")
    p.fill("#cd-pw", "rep1"); p.fill("#cd-full", "boss99"); p.click("button[onclick='saveCodes()']"); p.wait_for_timeout(200)
    ok(J("!!STATE.settings.fullCodeHash") and J("!!(window.__sets||[]).find(x=>x[1].settings&&x[1].settings.fullCodeHash)"), "full code imehifadhiwa cloud")
    J("setPage('mainstore');openEditQty('a')"); code("boss99"); ok(J("LINDA.full") and p.locator("text=🔓 Full").count() == 1, "full access imewaka, alama ipo juu")
    J("UI.editQtyVal='5';saveEditQty();setPage('products');trashProduct('p2')"); ok(not asks() and J("qtyOf('a')") == 5 and J("STATE.products.find(x=>x.id==='p2').deleted"), "full: haiulizi tena popote")
    J("setPage('mainstore')"); p.screenshot(path="/tmp/full.png")
    J("handleLogout()"); J("SESSION_UNLOCKED=true;setPage('mainstore');startReceiveStock('dukani')"); ok(asks(), "baada ya Lock: inaomba code tena")
    p.screenshot(path="/tmp/ask.png"); cancel()
    J("openEditQty('a')"); code("boss99"); p.reload(); p.wait_for_timeout(800); boot(); J("openEditQty('a')"); ok(asks(), "mfumo ukifungwa/refresh: inaomba code tena")
    ok(not errs, "hakuna error za JS " + str(errs[:3]))
print("FAILS:", fails); raise SystemExit(1 if fails else 0)
