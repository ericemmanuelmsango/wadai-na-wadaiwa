"""v134: mauzo yasipotee — vifaa/tab kadhaa na cloud moja. Firebase ni ya bandia (hakuna data halisi)."""
import json, os, threading, functools, http.server
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/index.html"
FAKE = r'''(()=>{
const S=()=>JSON.parse(localStorage.getItem('CLOUD')||'{}'),W=(s)=>localStorage.setItem('CLOUD',JSON.stringify(s));let subs=[];window.__held=false;
const snap=()=>{const s=S();const docs=Object.keys(s).map(id=>({id,data:()=>JSON.parse(JSON.stringify(s[id]))}));return{size:docs.length,metadata:{fromCache:false,hasPendingWrites:false},forEach:f=>docs.forEach(f)}};
window.__fire=()=>subs.forEach(f=>f(snap()));
const nop=()=>Promise.resolve();
const doc=(id)=>({id,get:async()=>{const d=S()[id];return{exists:!!d,data:()=>d}},set:async(d,o)=>{const s=S();s[id]=o&&o.merge?{...(s[id]||{}),...JSON.parse(JSON.stringify(d))}:JSON.parse(JSON.stringify(d));W(s)},update:nop,delete:async()=>{const s=S();delete s[id];W(s)},onSnapshot:()=>()=>{}});
const col={doc,get:async()=>snap(),onSnapshot:(o,n)=>{subs.push(n);setTimeout(()=>n(snap()),0);return()=>{}}};
const db={collection:()=>col,enablePersistence:nop,disableNetwork:nop,enableNetwork:nop,settings(){},waitForPendingWrites:nop,batch:()=>{const o=[];return{set:(r,d,p)=>o.push(()=>r.set(d,p)),delete:r=>o.push(()=>r.delete()),commit:async()=>{for(const f of o)await f()}}},
runTransaction:async(fn)=>{if(window.__txfail)throw new Error('net');const o=[];await fn({get:r=>r.get(),set:(r,d)=>o.push(()=>r.set(d)),delete:r=>o.push(()=>r.delete())});for(const f of o)await f()}};
const user={uid:'a',isAnonymous:true};const auth={currentUser:user,onAuthStateChanged:cb=>{setTimeout(()=>cb(user),0);return()=>{}},signInAnonymously:nop};
const fs=()=>db;fs.FieldValue={delete:()=>null};window.firebase={initializeApp(){},firestore:fs,auth:()=>auth,apps:[]};})();'''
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

    def pg(seed=None):
        q=ctx.new_page(); q.on("dialog",lambda d:d.accept()); q.add_init_script("window.BroadcastChannel=undefined"); q.goto(URL); q.wait_for_timeout(700)
        q.evaluate("eeOffline=()=>false;SESSION_UNLOCKED=true;rerender();0"); return q
    def seed(d,extra=""):
        q=ctx.new_page(); q.goto(URL.replace("index.html","manifest.json")); q.evaluate("(d)=>{localStorage.clear();localStorage.setItem('CLOUD',JSON.stringify(d))}",d); q.close()
    def sell(q,cust,qty=1): q.evaluate("""([c,n])=>{setPage('sales');startNewSale();Object.assign(UI.saleForm.rows[0],{itemName:'Chain',price:'100',qty:String(n)});UI.saleForm.customer=c;submitSale();if(UI.saleMsg&&!UI.saleMsg.ok)throw new Error(UI.saleMsg.text)}""",[cust,qty]); q.wait_for_timeout(150)
    cloud=lambda q,f:q.evaluate("(f)=>{const s=JSON.parse(localStorage.getItem('CLOUD'));return Object.keys(s).filter(k=>k.startsWith(f+'__')).sort((a,b)=>s[a].part-s[b].part).flatMap(k=>s[k].items)}",f)
    P=lambda items:{"part":0,"of":1,"items":items}
    D=str(__import__('datetime').date.today())
    base={"data":{"settings":{"appPassword":"1"}},"products__0":P([{"id":"p","name":"Chain","price":100}]),"stockItems__0":P([{"id":"a","name":"Chain","store":"dukani","category":"x"}]),"stockMovements__0":P([{"id":"m","itemId":"a","type":"in","qty":50,"date":D}]),"sales__0":P([]),"deliveries__0":P([]),"entries__0":P([])}
    # 1) MBIO: B anauza; A anauza mara mbili kabla ya kupokea habari za B
    seed(base); A=pg(); B=pg()
    sell(B,"Mteja wa B"); sell(A,"A1"); sell(A,"A2")
    c=[x["customer"] for x in cloud(A,"sales")]; ok(sorted(c)==["A1","A2","Mteja wa B"],"vifaa 2 kwa pamoja: mauzo yote 3 yapo cloud -> %s"%c)
    ok(len(cloud(A,"stockMovements"))==4,"rekodi za stock zote zipo -> %d/4"%len(cloud(A,"stockMovements")))
    A.evaluate("__fire()"); A.wait_for_timeout(300); ok(A.evaluate("STATE.sales.length")==3,"A inaona yote 3 baada ya habari kufika")
    # kufuta kwa makusudi bado kunafanya kazi
    A.evaluate("purgeSalesForever(STATE.sales.filter(s=>s.customer==='A1'));0"); A.wait_for_timeout(200); ok(sorted(x["customer"] for x in cloud(A,"sales"))==["A2","Mteja wa B"],"kufuta kwa makusudi: linafutwa hilo moja tu")
    A.close();B.close()
    # 2) mauzo mengi (sehemu 5) + kutuma foleni kabla data hazijafika
    d=dict(base); [d.pop(k) for k in ["sales__0"]]
    for i in range(5): d["sales__%d"%i]={"part":i,"of":5,"items":[{"id":"o%d"%i,"itemId":"a","itemName":"Chain","qty":1,"sellPrice":1,"total":1,"date":D,"store":"dukani","customer":"old%d"%i}]}
    seed(d); A=pg(); A.evaluate("KNOWN_PARTS={};MERGE_PENDING.sales={ups:{n1:{id:'n1',itemId:'a',itemName:'Chain',qty:1,sellPrice:1,total:1,date:'%s',store:'dukani',customer:'mpya'}},dels:{}};mergeFlush()"%D); A.wait_for_timeout(300)
    A.evaluate("__fire()"); A.wait_for_timeout(300); n=A.evaluate("STATE.sales.length"); ok(n==6,"mauzo ya zamani (sehemu 5) yanabaki -> %d/6"%n); A.close()
    # 3) tab mbili: ya kwanza ina mauzo yasiyofika, ya pili inahifadhi kitu kingine, ya kwanza inafungwa
    seed(base); A=pg(); B=pg(); A.evaluate("window.__txfail=true;0"); sell(A,"Hayajafika"); sell(B,"B"); A.close()
    C=pg(); C.wait_for_timeout(1200); c=[x["customer"] for x in cloud(C,"sales")]; ok("Hayajafika" in c and "B" in c,"tab iliyofungwa na mauzo yasiyofika: yanatumwa ukifungua tena -> %s"%c)
    C.close(); B.close()
    # 4) vifaa 3, mauzo 60, mtandao unakatika na habari zinachelewa ovyo
    import random; random.seed(7)
    b2=json.loads(json.dumps(base)); b2["stockMovements__0"]["items"][0]["qty"]=500; seed(b2); T=[pg() for _ in range(3)]
    for k in range(60):
        q=T[k%3]; q.evaluate("(x)=>{window.__txfail=x}",random.random()<.35); sell(q,"M%d"%k)
        if random.random()<.3: random.choice(T).evaluate("__fire()")
        if random.random()<.3: q.evaluate("window.__txfail=false;mergeFlush()")
    for q in T: q.evaluate("window.__txfail=false;mergeFlush()"); q.wait_for_timeout(200)
    for q in T: q.evaluate("__fire()"); q.wait_for_timeout(300)
    ids=[x["customer"] for x in cloud(T[0],"sales")]
    ok(len(ids)==60 and len(set(ids))==60,"mauzo 60 kutoka vifaa 3 yote yapo, hakuna nakala mbili -> %d"%len(ids))
    ok([q.evaluate("[STATE.sales.length,qtyOf('a')]") for q in T]==[[60,440]]*3,"vifaa vyote vinaona mauzo 60 na stock 440")
    # 5) kufuta mauzo kunaomba code
    T[0].evaluate("deleteSale(STATE.sales[0].id)"); ok(T[0].locator("#linda-modal").count()==1 and T[0].evaluate("STATE.sales.length")==60,"kufuta mauzo kunaomba code")
    T[0].click("#linda-no")
    # 6) muuzaji anaona kama yamefika
    q=T[1]; q.evaluate("window.__txfail=true;0"); sell(q,"Z"); ok("bado hayajafika cloud" in q.inner_text(".content") and "yanatumwa cloud" in q.inner_text(".content"),"onyo: mauzo hayajafika")
    q.evaluate("window.__txfail=false;mergeFlush()"); q.wait_for_timeout(500); t=q.inner_text(".content"); ok("yamefika cloud" in t and "bado hayajafika" not in t,"inageuka ✅ yakifika")
print("FAILS",fails); raise SystemExit(1 if fails else 0)
