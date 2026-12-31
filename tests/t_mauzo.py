"""v134: mauzo yasipotee — vifaa/tab kadhaa na cloud moja. Firebase ni ya bandia (hakuna data halisi)."""
import json, os, threading, functools, http.server
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CLOUD, SEQ, LOCK = {}, [0], threading.Lock()
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        q = json.loads(self.rfile.read(int(self.headers["Content-Length"]))); ok_ = True
        with LOCK:
            if any(CLOUD.get(k) != v for k, v in (q.get("seen") or {}).items()): ok_ = False
            else:
                for o in q.get("ops") or []:
                    d = o.get("d")
                    if d is None: CLOUD.pop(o["id"], None); continue
                    if isinstance(d.get("ts"), dict) and d["ts"].get("__sv"): SEQ[0] += 1; d["ts"] = {"seconds": 1798600000 + SEQ[0], "nanoseconds": 0}
                    CLOUD[o["id"]] = {**CLOUD.get(o["id"], {}), **d} if o.get("m") else d
            out = json.dumps({"ok": ok_, "s": CLOUD}).encode()
        self.send_response(200); self.send_header("Content-Length", str(len(out))); self.end_headers(); self.wfile.write(out)
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Q, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f"http://127.0.0.1:{srv.server_port}/index.html"
FAKE = r'''(()=>{
/* cloud ya bandia: seva ya Python (/cloud) inapokea ombi moja moja. Kila tab inaona seva kama ilivyokuwa __fire() ya mwisho (kuchelewa),
   pamoja na maandishi yake yasiyothibitishwa — kama Firestore halisi. __txfail = mtandao umekatika. */
const rpc=(o)=>{const x=new XMLHttpRequest();x.open('POST','/cloud',false);x.send(JSON.stringify(o));return JSON.parse(x.responseText)};window.__cloud=()=>rpc({}).s;
const S=()=>window.__cloud(),C=(x)=>JSON.parse(JSON.stringify(x));
let known=S(),subs=[],waiting=[];const pend=new Map();window.__up=0;window.__down=0;
const view=()=>{const v={...known};pend.forEach((d,id)=>{if(d===null)delete v[id];else v[id]=d});return v};
const mk=(prev,v)=>{const docs=Object.keys(v).map(id=>({id,data:()=>C(v[id])}));const ch=[];for(const d of docs){if(!(d.id in prev))ch.push({type:'added',doc:d});else if(JSON.stringify(prev[d.id])!==JSON.stringify(v[d.id]))ch.push({type:'modified',doc:d})}
 for(const id in prev)if(!(id in v))ch.push({type:'removed',doc:{id,data:()=>prev[id]}});return{size:docs.length,metadata:{fromCache:false,hasPendingWrites:pend.size>0},forEach:f=>docs.forEach(f),docChanges:()=>ch}};
const emit=()=>subs.forEach(o=>{const v=C(view()),p=o.prev;o.prev=v;o.f(mk(p,v))});
window.__fire=()=>{const n=S();Object.keys(n).forEach(k=>{if(JSON.stringify(n[k])!==JSON.stringify(known[k]))window.__down+=JSON.stringify(n[k]).length});known=n;emit()};
const local=(d)=>{const o=C(d);if(d.ts&&d.ts.__sv)o.ts=null;return o};
const commit=(ops)=>{ops.forEach(o=>pend.set(o.id,o.d===null?null:local(o.m?{...(view()[o.id]||{}),...o.d}:o.d)));setTimeout(emit,0);
 return new Promise(r=>{const go=()=>{const s=rpc({ops}).s;ops.forEach(o=>{if(o.d)window.__up+=JSON.stringify(o.d).length});ops.forEach(o=>{if(s[o.id])known[o.id]=s[o.id];else delete known[o.id];pend.delete(o.id)});emit();r()};if(window.__txfail)waiting.push(go);else setTimeout(go,5)})};
setInterval(()=>{if(!window.__txfail&&waiting.length){const w=waiting;waiting=[];w.forEach(g=>g())}},20);
const nop=()=>Promise.resolve();
const doc=(id)=>({id,get:async()=>{const d=S()[id];if(d)window.__down+=JSON.stringify(d).length;return{exists:!!d,data:()=>d}},set:(d,o)=>commit([{id,d,m:o&&o.merge}]),update:nop,delete:()=>commit([{id,d:null}]),onSnapshot:()=>()=>{}});
const col={doc,get:async()=>mk({},S()),onSnapshot:(o,n)=>{const e={f:n,prev:{}};subs.push(e);setTimeout(()=>{const v=C(view());const p=e.prev;e.prev=v;n(mk(p,v))},0);return()=>{}}};
const db={collection:()=>col,enablePersistence:nop,disableNetwork:nop,enableNetwork:nop,settings(){},waitForPendingWrites:nop,batch:()=>{const o=[];return{set:(r,d,p)=>o.push({id:r.id,d,m:p&&p.merge}),delete:r=>o.push({id:r.id,d:null}),commit:()=>commit(o)}},
runTransaction:async(fn)=>{if(window.__txfail)throw new Error('net');for(let t=0;t<5;t++){const o=[],seen={};await fn({get:async r=>{const g=await r.get();seen[r.id]=g.exists?g.data():null;return g},set:(r,d)=>o.push({id:r.id,d}),delete:r=>o.push({id:r.id,d:null})});
 if(!rpc({ops:o,seen}).ok)continue;o.forEach(x=>{if(x.d)window.__up+=JSON.stringify(x.d).length});return}throw new Error('contention')}};
const user={uid:'a',isAnonymous:true};const auth={currentUser:user,onAuthStateChanged:cb=>{setTimeout(()=>cb(user),0);return()=>{}},signInAnonymously:nop};
const fs=()=>db;fs.FieldValue={delete:()=>null,serverTimestamp:()=>({__sv:1})};window.firebase={initializeApp(){},firestore:fs,auth:()=>auth,apps:[]};})();'''
fails = []
UIM = lambda q: q.evaluate("(UI.saleMsg||{}).text||''")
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
        CLOUD.clear(); CLOUD.update(json.loads(json.dumps(d)))
        q=ctx.new_page(); q.goto(URL.replace("index.html","manifest.json")); q.evaluate("localStorage.clear()"); q.close()
    def sell(q,cust,qty=1): q.evaluate("""([c,n])=>{setPage('sales');startNewSale();Object.assign(UI.saleForm.rows[0],{itemName:'Chain',price:'100',qty:String(n)});UI.saleForm.customer=c;submitSale();if(UI.saleMsg&&!UI.saleMsg.ok)throw new Error(UI.saleMsg.text)}""",[cust,qty]); q.wait_for_timeout(150)
    cloud=lambda q,f:q.evaluate("""(f)=>{const s=__cloud();let l=Object.keys(s).filter(k=>k.startsWith(f+'__')).sort((a,b)=>s[a].part-s[b].part).flatMap(k=>s[k].items);
      Object.keys(s).filter(k=>k.startsWith('chg_')).sort((a,b)=>(s[a].ts.seconds*1e6+s[a].ts.nanoseconds/1000)-(s[b].ts.seconds*1e6+s[b].ts.nanoseconds/1000)).forEach(k=>{const d=JSON.parse(s[k].j)[f];if(!d)return;l=l.filter(x=>!d.dels[x.id]&&!d.ups[x.id]).concat(Object.values(d.ups))});return l}""",f)
    nchg=lambda q:q.evaluate("Object.keys(__cloud()).filter(k=>k.startsWith('chg_')).length")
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
    import random; random.seed(int(os.environ.get('MBEGU','7')))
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
    # 4b) kukusanya: vifaa 3 vinakusanya kwa pamoja huku kingine kinauza
    before=nchg(T[0]); T[0].evaluate("void chgFold()"); T[1].evaluate("void chgFold()"); sell(T[2],"Wakati wa kukusanya"); [q.wait_for_timeout(300) for q in T]
    ids=[x["customer"] for x in cloud(T[0],"sales")]; ok(len(ids)==61 and len(set(ids))==61 and nchg(T[0])<=2 and before>=60,"kukusanya hakupotezi wala kurudia: %d, ujumbe %d -> %d"%(len(ids),before,nchg(T[0])))
    [q.evaluate("__fire()") for q in T]; [q.wait_for_timeout(300) for q in T]
    ok([q.evaluate("[STATE.sales.length,qtyOf('a')]") for q in T]==[[61,439]]*3,"baada ya kukusanya vifaa vyote vinaona 61 / 439")
    # 4c) kuhariri na kufuta kwa kifaa kingine
    T[1].evaluate("const s=STATE.sales.find(x=>x.customer==='M5');startEditSale(s.id);UI.editSaleForm.qty='4';saveEditedSale(s.id)"); T[1].wait_for_timeout(150)
    T[2].evaluate("__fire()"); T[2].wait_for_timeout(200); T[2].evaluate("purgeSalesForever(STATE.sales.filter(s=>s.customer==='M6'));0"); T[2].wait_for_timeout(150)
    T[0].evaluate("__fire()"); T[0].wait_for_timeout(250)
    ok(T[0].evaluate("[STATE.sales.length,qtyOf('a'),STATE.sales.find(x=>x.customer==='M5').qty]")==[60,436,4],"kuhariri na kufuta kunafika kifaa kingine")
    z=pg(); ok(z.evaluate("[STATE.sales.length,qtyOf('a')]")==[60,436],"kifaa kinachofunguka upya kinaona hivyohivyo"); z.close()
    # 4d) uzito wa mauzo moja
    T[0].evaluate("window.__up=0;window.__down=0"); sell(T[0],"Uzito"); w=T[0].evaluate("[__up,__down]"); print("     data ya mauzo moja (herufi): kupakia %d, kupakua %d"%tuple(w)); ok(w[0]<3000 and w[1]==0,"mauzo moja ni ujumbe mdogo")
    T[0].evaluate("purgeSalesForever(STATE.sales.filter(s=>s.customer==='Uzito'));0"); T[0].wait_for_timeout(200)
    # 6) muuzaji anaona kama yamefika
    q=T[1]; q.evaluate("window.__txfail=true;0"); sell(q,"Z"); ok("bado hayajafika cloud" in q.inner_text(".content") and "yanatumwa cloud" in q.inner_text(".content"),"onyo: mauzo hayajafika")
    q.evaluate("window.__txfail=false;mergeFlush()"); q.wait_for_timeout(500); t=q.inner_text(".content"); ok("yamefika cloud" in t and "bado hayajafika" not in t,"inageuka ✅ yakifika")
    # 7) kifaa kilichokwama na toleo la zamani: foleni yake "ee_pending" inachukuliwa na kutumwa
    [x.close() for x in T]; seed(base); q=ctx.new_page(); q.goto(URL.replace("index.html","manifest.json"))
    q.evaluate("""(D)=>localStorage.setItem('ee_pending',JSON.stringify({sales:{ups:{z1:{id:'z1',itemId:'a',itemName:'Chain',qty:2,sellPrice:1,total:2,date:D,store:'dukani',customer:'Limekwama',movementId:'zm'}},dels:{}},stockMovements:{ups:{zm:{id:'zm',itemId:'a',type:'out',qty:2,date:D,destination:'Sale'}},dels:{}}}))""",D); q.close()
    A=pg(); A.wait_for_timeout(500); ok(A.evaluate("[STATE.sales.length,qtyOf('a'),anyPending(),!!localStorage.getItem('ee_pending')]")==[1,48,False,False] and len(cloud(A,"sales"))==1,"mauzo yaliyokwama kwenye toleo la zamani yanatumwa baada ya kusasisha")
    # 8) rules zikikataa hati mpya -> njia ya transaction
    A.evaluate("""()=>{const b=db.batch;db.batch=()=>{const x=b();return{set:x.set,delete:x.delete,commit:()=>Promise.reject(Object.assign(new Error('no'),{code:'permission-denied'}))}}}"""); sell(A,"Njia ya akiba"); A.wait_for_timeout(700)
    ok(len(cloud(A,"sales"))==2 and not A.evaluate("CHG_ON||anyPending()"),"rules zikikataa: njia ya akiba inahifadhi")
    # 9) v138: usiuze minus
    q=A; q.evaluate("window.__al=[];window.alert=m=>{__al.push(m)};0")
    q.evaluate("window.__n=[STATE.sales.length,qtyOf('a')];UI.page='sales';0")
    F="(rows)=>{const nm=STATE.stockItems.find(i=>i.id==='a').name;UI.saleForm={store:'dukani',customer:'x',date:todayStr(),_day:todayStr(),rows:rows.map((q,i)=>({id:'r'+i,itemName:nm,price:'10',qty:String(q)}))};submitSale();return [STATE.sales.length-__n[0],qtyOf('a')-__n[1]]}"
    have=q.evaluate("qtyOf('a')")
    ok(q.evaluate(F,[have+1])==[0,0] and "minus" in UIM(q),"zaidi ya stock: inakataliwa")
    ok(q.evaluate(F,[have-1,2])==[0,0],"mistari miwili ya bidhaa moja ikizidi: inakataliwa")
    ok("Stock haitoshi" in q.evaluate("saleRowHint(UI.saleForm,UI.saleForm.rows[0])"),"onyo papo hapo chini ya idadi")
    n0=q.evaluate("__al.length"); q.evaluate("(h)=>{UI.saleForm.rows=[{id:'r0',itemName:STATE.stockItems.find(i=>i.id==='a').name,price:'10',qty:String(h)}];pickSaleItem('a')}",have); q.wait_for_timeout(100)
    ok(q.evaluate("UI.saleForm.rows[0].qty")==str(have) and q.evaluate("__al.length")>n0,"kibox hakizidishi stock")
    ME="""([t,v])=>{const m=STATE.stockMovements.find(m=>m.itemId==='a'&&m.type===t);const mk=(k,val)=>{const e=document.createElement('input');e.id='em-'+k+'-'+m.id;e.value=val;document.body.appendChild(e)};document.querySelectorAll('[id^=em-]').forEach(e=>e.remove());mk('qty',v);mk('date',m.date||'');mk('supplier','');mk('price','');mk('dest',m.destination||'');mk('oprice','10');saveMovementEdit(m.id);return qtyOf('a')}"""
    ok(q.evaluate(ME,["in","1"])==have and q.evaluate(ME,["out","9999"])==have,"kuhariri rekodi ya stock hakuleti minus")
    ok(q.evaluate(F,[have])==[1,-have] and q.evaluate("qtyOf('a')")==0,"kuuza yote mpaka 0 kunaruhusiwa")
    ok(q.evaluate("const s=STATE.sales[STATE.sales.length-1];startEditSale(s.id);UI.editSaleForm.qty=String(s.qty+1);saveEditedSale(s.id);qtyOf('a')")==0,"kuhariri mauzo hakuleti minus")
print("FAILS",fails); raise SystemExit(1 if fails else 0)
