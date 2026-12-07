#!/usr/bin/env python3
"""
More than one mailbox: extra Google accounts (Gmail + Calendar) and extra Microsoft accounts (Outlook mail +
calendar), next to the owner's main Gmail and main Outlook.

How it fits the existing system: every DASH workflow already reads two mailboxes, the main Gmail itself and
Outlook through "DASH · util · outlook" (ops profile, events, createEvent, deleteEvent, listInbox, draft,
search, replies). This installs:

  "DASH · util · mailboxes"                the dispatcher: the same ops and answers as util · outlook, from
                                           util · outlook PLUS every extra account; the workflows that called
                                           util · outlook now call this
  "DASH · mailbox template · Google"       an extra Google account (inactive template)
  "DASH · mailbox template · Microsoft"    an extra Microsoft account (inactive template, util · outlook's copy)
  "DASH · mailbox · <email>"               one per added account, made from a template with its own credential
  "DASH · Mailboxes"                       POST dash/mailboxes/list | add | remove, for the dashboard

Extra accounts live in the settings row as `mailboxes` ([{key, provider, email, workflowId, credentialId,
mail, calendar, active, addedAt}]). Their message and event ids come back as "<key>~<id>", so a draft or a
delete goes to the account the item came from. The key is 29 characters, so these ids are longer than 40,
which is how the inbox already tells a second-mailbox reply from a main-Gmail one. With no extra accounts the
dispatcher answers exactly what util · outlook answers.

Adding an account (dashboard Settings, or POST dash/mailboxes/add {provider, email}) creates a credential with
this server's Google or Microsoft sign-in app and the account's workflow, and answers a link: the owner opens
it in n8n and signs in. The sign-in app's client id and secret, and the n8n API key, are written into
"DASH · Mailboxes" (only n8n's owner can read it).

Run it on the server (stdlib only; it reads the sign-in app through `docker exec n8n export:credentials`):

    python3 install_mailboxes.py --n8n https://n8n.<client>.example.com --secrets <installer secrets.env>
    python3 install_mailboxes.py ... --undo      # the workflows call util · outlook again (accounts are kept)
    python3 install_mailboxes.py ... --dry-run   # build everything, change nothing
"""
import argparse, json, os, re, subprocess, sys, time, urllib.error, urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import adapter_js as A  # noqa: E402

LEGACY = "DASH · util · outlook"
DISPATCH = "DASH · util · mailboxes"
TPL_GOOGLE = "DASH · mailbox template · Google"
TPL_MICROSOFT = "DASH · mailbox template · Microsoft"
ADAPTER_PREFIX = "DASH · mailbox · "
API_NAME = "DASH · Mailboxes"
MAX_ACCOUNTS = 10
GOOGLE_SCOPES = "https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/calendar"
OWN = (DISPATCH, TPL_GOOGLE, TPL_MICROSOFT, API_NAME)


def read_env(path):
    out = {}
    for line in open(path, encoding="utf-8-sig").read().splitlines():
        m = re.match(r"\s*(?:export\s+)?([A-Z_0-9]+)\s*=\s*(.*)$", line.strip())
        if m:
            out[m.group(1)] = m.group(2).strip().strip('"').strip("'")
    return out


class N8n:
    def __init__(self, base, key):
        self.base, self.key = base.rstrip("/") + "/api/v1", key

    def call(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method, headers={
            "X-N8N-API-KEY": self.key, "accept": "application/json", "content-type": "application/json"})
        try:
            return json.load(urllib.request.urlopen(req, timeout=60))
        except urllib.error.HTTPError as e:
            sys.exit(f"n8n {method} {path} -> {e.code}: {e.read().decode()[:300]}")

    def all(self):
        return [self.call("GET", f"/workflows/{w['id']}") for w in self.call("GET", "/workflows?limit=250")["data"]]


def put_workflow(n8n, wf, active):
    """Create or update by name; leaves it active or not."""
    body = {"name": wf["name"], "nodes": wf["nodes"], "connections": wf["connections"],
            "settings": {k: v for k, v in (wf.get("settings") or {}).items()
                         if k in ("executionOrder", "timezone", "saveDataErrorExecution", "saveDataSuccessExecution",
                                  "saveManualExecutions", "saveExecutionProgress", "executionTimeout",
                                  "errorWorkflow", "callerPolicy")}}
    found = [w for w in n8n.call("GET", "/workflows?limit=250")["data"] if w["name"] == wf["name"]]
    if found:
        wid = found[0]["id"]
        if found[0].get("active"):
            n8n.call("POST", f"/workflows/{wid}/deactivate")
        n8n.call("PUT", f"/workflows/{wid}", body)
    else:
        wid = n8n.call("POST", "/workflows", body)["id"]
    if active:
        n8n.call("POST", f"/workflows/{wid}/activate")
    return wid


# ─── building blocks ────────────────────────────────────────────────────────────────────────────────

def by(wf, name):
    return next(n for n in wf["nodes"] if n["name"] == name)


def copy(x):
    return json.loads(json.dumps(x))


def code(name, js, pos, **extra):
    n = {"name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos,
         "parameters": {"jsCode": js.strip()}}
    n.update(extra)
    return n


def http(name, pos, url, method="GET", cred_type=None, body=None, batch=False, **extra):
    p = {"method": method, "url": url, "options": {"timeout": 20000}}
    if cred_type:
        p.update(authentication="predefinedCredentialType", nodeCredentialType=cred_type)
    if body is not None:
        p.update(sendBody=True, contentType="json", specifyBody="json", jsonBody=body)
    if batch:
        p["options"]["batching"] = {"batch": {"batchSize": 20, "batchInterval": 200}}
    n = {"name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos,
         "parameters": p, "onError": "continueRegularOutput", "alwaysOutputData": True}
    n.update(extra)
    return n


def if_node(tmpl, name, expr, pos):
    n = {"name": name, "type": tmpl["type"], "typeVersion": tmpl["typeVersion"], "position": pos,
         "parameters": copy(tmpl["parameters"])}
    n["parameters"]["conditions"]["conditions"][0]["leftValue"] = expr
    return n


def like(tmpl, name, pos, params=None, **extra):
    n = {"name": name, "type": tmpl["type"], "typeVersion": tmpl["typeVersion"], "position": pos,
         "parameters": copy(params if params is not None else tmpl["parameters"])}
    if tmpl.get("credentials"):
        n["credentials"] = copy(tmpl["credentials"])
    n.update(extra)
    return n


def chain(*names):
    return {a: {"main": [[{"node": b, "type": "main", "index": 0}]]} for a, b in zip(names, names[1:])}


def link(*names):
    return [{"node": n, "type": "main", "index": 0} for n in names]


# ─── the Google template ────────────────────────────────────────────────────────────────────────────

def build_google_template(legacy):
    start_t, route_t = by(legacy, "Start"), by(legacy, "Route")
    G = "googleOAuth2Api"
    P = "$('Prep').first().json"
    nodes = [
        like(start_t, "Start", [0, 600]),
        code("Prep", A.PREP, [220, 600]),
        like(route_t, "Route", [440, 600]),
        http("G · profile", [680, 0], "={{ " + P + ".profileUrl }}", cred_type=G),
        code("Shape · profile", A.SHAPE_PROFILE, [900, 0]),
        http("G · events", [680, 150], "={{ " + P + ".eventsUrl }}", cred_type=G),
        code("Shape · events", A.SHAPE_EVENTS, [900, 150]),
        code("Build · create", A.BUILD_CREATE, [680, 300]),
        http("G · create event", [900, 300], "https://www.googleapis.com/calendar/v3/calendars/primary/events",
             "POST", G, "={{ JSON.stringify($json.event) }}"),
        code("Shape · create", A.SHAPE_CREATE, [1120, 300]),
        http("G · delete event", [680, 450], "={{ " + P + ".deleteUrl }}", "DELETE", G),
        code("Shape · delete", A.SHAPE_DELETE, [900, 450]),
        http("G · inbox", [680, 600], "={{ " + P + ".listUrl }}", cred_type=G),
        code("Split · inbox", A.SPLIT_INBOX, [900, 600]),
        http("G · message", [1120, 600], "={{ $json.placeholder ? " + P + ".profileUrl : $json.url }}", cred_type=G, batch=True),
        code("Shape · inbox", A.SHAPE_INBOX, [1340, 600]),
        http("G · original", [680, 750], "={{ " + P + ".msgUrl }}", cred_type=G),
        code("Build · draft", A.BUILD_DRAFT, [900, 750]),
        # with nothing to save (go false) the empty body is refused by Gmail, and Shape · draft reports Build's error
        http("G · draft", [1120, 750], "https://gmail.googleapis.com/gmail/v1/users/me/drafts", "POST", G,
             "={{ JSON.stringify($json.draft || {}) }}"),
        code("Shape · draft", A.SHAPE_DRAFT, [1340, 750]),
        http("G · threads", [680, 900], "={{ " + P + ".threadsUrl }}", cred_type=G),
        code("Split · search", A.SPLIT_SEARCH, [900, 900]),
        http("G · thread", [1120, 900], "={{ $json.placeholder ? " + P + ".profileUrl : $json.url }}", cred_type=G, batch=True),
        http("G · search events", [1340, 900], "={{ " + P + ".eventSearchUrl }}", cred_type=G, executeOnce=True),
        code("Shape · search", A.SHAPE_SEARCH, [1560, 900]),
        http("G · sent", [680, 1050], "={{ " + P + ".sentUrl }}", cred_type=G),
        http("G · inbox 14d", [900, 1050], "={{ " + P + ".inbox14Url }}", cred_type=G),
        code("Split · replies", A.SPLIT_REPLIES, [1120, 1050]),
        http("G · reply meta", [1340, 1050], "={{ $json.placeholder ? " + P + ".profileUrl : $json.url }}", cred_type=G, batch=True),
        code("Shape · replies", A.SHAPE_REPLIES, [1560, 1050]),
        code("Unknown op", A.UNKNOWN, [680, 1200]),
        code("Tag", A.TAG, [1800, 600]),
    ]
    conns = {
        "Start": {"main": [link("Prep")]}, "Prep": {"main": [link("Route")]},
        "Route": {"main": [link("G · profile"), link("G · events"), link("Build · create"), link("G · delete event"),
                           link("G · inbox"), link("G · original"), link("G · threads"), link("G · sent"), link("Unknown op")]},
    }
    conns.update(chain("G · profile", "Shape · profile", "Tag"))
    conns.update(chain("G · events", "Shape · events", "Tag"))
    conns.update(chain("Build · create", "G · create event", "Shape · create", "Tag"))
    conns.update(chain("G · delete event", "Shape · delete", "Tag"))
    conns.update(chain("G · inbox", "Split · inbox", "G · message", "Shape · inbox", "Tag"))
    conns.update(chain("G · original", "Build · draft", "G · draft", "Shape · draft", "Tag"))
    conns.update(chain("G · threads", "Split · search", "G · thread", "G · search events", "Shape · search", "Tag"))
    conns.update(chain("G · sent", "G · inbox 14d", "Split · replies", "G · reply meta", "Shape · replies", "Tag"))
    conns.update(chain("Unknown op", "Tag"))
    return {"name": TPL_GOOGLE, "nodes": nodes, "connections": conns,
            "settings": {"executionOrder": "v1", "callerPolicy": "workflowsFromSameOwner"}}


def build_microsoft_template(legacy):
    """util · outlook without its credential, every answer tagged with the account's key."""
    nodes = []
    for n in legacy["nodes"]:
        m = copy(n)
        m.pop("id", None)
        m.pop("credentials", None)
        nodes.append(m)
    nodes.append(code("Tag", A.TAG, [1800, 600]))
    conns = copy(legacy["connections"])
    for n in legacy["nodes"]:
        if n["name"].startswith("Shape · ") or n["name"] == "Unknown op":
            conns[n["name"]] = {"main": [link("Tag")]}
    return {"name": TPL_MICROSOFT, "nodes": nodes, "connections": conns,
            "settings": {"executionOrder": "v1", "callerPolicy": "workflowsFromSameOwner"}}


# ─── the dispatcher ─────────────────────────────────────────────────────────────────────────────────

DISPATCH_PLAN = r"""
const j=$('Start').first().json||{};
const srow=$('Settings · mbx').all().map(i=>i.json).find(x=>x&&x.key==='main');
let s={}; try{ s=srow?JSON.parse(srow.value_json):{}; }catch(e){}
const list=(Array.isArray(s.mailboxes)?s.mailboxes:[]).filter(m=>m&&m.key&&m.workflowId&&m.active!==false);
const op=String(j.op||'');
const MAIL={listInbox:1,draft:1,replies:1}, CAL={events:1,createEvent:1,deleteEvent:1};
const uses=m=>op==='profile'||op==='search'||(MAIL[op]&&m.mail!==false)||(CAL[op]&&m.calendar!==false);
// "<key>~<id>": an item from an extra account goes back to that account
const split=id=>{ const v=String(id||''); const i=v.indexOf('~'); if(i>0){ const m=list.find(x=>x.key===v.slice(0,i)); if(m) return {m:m,raw:v.slice(i+1)}; } return {m:null,raw:v}; };
let legacy=j, pick=[];
if(op==='draft'&&j.replyToId){ const r=split(j.replyToId); if(r.m){ legacy={op:'skip'}; pick=[[r.m,Object.assign({},j,{replyToId:r.raw})]]; } }
else if(op==='deleteEvent'){ const r=split(j.eventId); if(r.m){ legacy={op:'skip'}; pick=[[r.m,Object.assign({},j,{eventId:r.raw})]]; } }
else if((op==='createEvent'||op==='draft')&&j.account){ const a=String(j.account).toLowerCase(); const m=list.find(x=>x.key===j.account||String(x.email).toLowerCase()===a); if(m){ legacy={op:'skip'}; pick=[[m,j]]; } }
else if(['profile','events','listInbox','search','replies'].indexOf(op)!==-1) pick=list.filter(uses).map(m=>[m,j]);
const extras=pick.map(([m,req])=>({key:m.key,email:m.email,provider:m.provider||'google',mail:m.mail!==false,calendar:m.calendar!==false,
  req:Object.assign({},req,{mailboxKey:m.key,mailboxEmail:m.email,__wf:m.workflowId})}));
return [{json:{op:op,legacy:legacy,extras:extras}}];
"""

DISPATCH_LEGACY_REQ = r"""return [{json:$('Plan · mbx').first().json.legacy}];"""

DISPATCH_EXTRAS_REQ = r"""
const x=$('Plan · mbx').first().json.extras;
return x.length?x.map(e=>({json:e.req})):[{json:{none:true}}];
"""

DISPATCH_MERGE = r"""
function ex(n){ try{ return $(n).isExecuted; }catch(e){ return false; } }
const P=$('Plan · mbx').first().json; const op=P.op;
const L=(ex('Legacy · mbx')&&$('Legacy · mbx').first())?($('Legacy · mbx').first().json||{}):{connected:false,skipped:true,error:null};
const X=ex('Extras · mbx')?$('Extras · mbx').all().map(i=>i.json).filter(x=>x&&x.mailboxKey):[];
const meta={}; P.extras.forEach(e=>{ meta[e.key]=e; });
const enc=(k,id)=>id?k+'~'+id:id;
const errOf=x=>x&&x.error?String(x.error.message||x.error).slice(0,300):null;
const one=o=>[{json:o}];
if(op==='profile') return one(Object.assign({},L,{accounts:P.extras.map(e=>{ const x=X.find(y=>y.mailboxKey===e.key)||null;
  return {key:e.key,email:e.email,provider:e.provider,mail:e.mail,calendar:e.calendar,connected:!!(x&&x.connected===true),emailAddress:(x&&x.emailAddress)||null,error:x?errOf(x):'The account did not answer'}; })}));
// nothing extra was asked: exactly what util · outlook answered
if(!P.extras.length) return one(L);
const got=X.filter(x=>x.connected===true&&meta[x.mailboxKey]);
const anyOk=L.connected===true||got.length>0;
const tag=(x,o)=>Object.assign({},o,{id:enc(x.mailboxKey,o.id),mailbox:meta[x.mailboxKey].email});
if(op==='events'){
  if(!anyOk) return one(L);
  const items=(L.connected===true?(L.items||[]):[]).concat(...got.map(x=>(x.items||[]).map(e=>Object.assign(tag(x,e),{calendarName:meta[x.mailboxKey].email}))));
  return one({connected:true,items:items,more:!!L.more||got.some(x=>x.more)});
}
if(op==='listInbox'||op==='replies'){
  if(!anyOk) return one(L);
  const msgs=(L.connected===true?(L.messages||[]):[]).concat(...got.map(x=>(x.messages||[]).map(m=>tag(x,m))));
  const owners=[L.connected===true?L.owner:null].concat(got.map(x=>x.owner||meta[x.mailboxKey].email)).filter(Boolean).map(v=>String(v).toLowerCase());
  return one({connected:true,owner:(L.connected===true&&L.owner)||owners[0]||null,owners:owners,messages:msgs});
}
if(op==='search'){
  const lm=L.connected!==false&&L.mail&&!L.mail.error, le=L.connected!==false&&L.events&&!L.events.error;
  const okM=got.filter(x=>x.mail&&!x.mail.error), okE=got.filter(x=>x.events&&!x.events.error);
  const threads=(lm?(L.mail.threads||[]):[]).concat(...okM.map(x=>(x.mail.threads||[]).map(t=>Object.assign(tag(x,t),{message:tag(x,t.message||{})}))));
  const items=(le?(L.events.items||[]):[]).concat(...okE.map(x=>(x.events.items||[]).map(e=>tag(x,e))));
  const mOk=lm||okM.length>0, eOk=le||okE.length>0;
  return one({connected:mOk||eOk,mail:{threads:threads,error:mOk?null:((L.mail&&L.mail.error)||{message:'No mailbox answered'})},events:{items:items,error:eOk?null:((L.events&&L.events.error)||{message:'No calendar answered'})}});
}
// draft, createEvent, deleteEvent: the one account that did it
if(X.length){ const x=X[0]; const o=Object.assign({},x); delete o.mailboxKey; if(op==='createEvent'&&o.id) o.id=enc(x.mailboxKey,o.id); return one(o); }
return one(L);
"""


def build_dispatcher(legacy, legacy_id, settings_t, if_t):
    start_t = by(legacy, "Start")
    exec_legacy = {"name": "Legacy · mbx", "type": "n8n-nodes-base.executeWorkflow", "typeVersion": 1.2, "position": [880, 200],
                   "parameters": {"workflowId": {"__rl": True, "mode": "id", "value": legacy_id}, "options": {"waitForSubWorkflow": True}},
                   "onError": "continueRegularOutput", "alwaysOutputData": True}
    exec_extras = {"name": "Extras · mbx", "type": "n8n-nodes-base.executeWorkflow", "typeVersion": 1.2, "position": [1540, 100],
                   "parameters": {"workflowId": {"__rl": True, "mode": "id", "value": "={{ $json.__wf }}"}, "mode": "each",
                                  "options": {"waitForSubWorkflow": True}},
                   "onError": "continueRegularOutput", "alwaysOutputData": True}
    nodes = [
        like(start_t, "Start", [0, 200]),
        like(settings_t, "Settings · mbx", [220, 200], alwaysOutputData=True, onError="continueRegularOutput"),
        code("Plan · mbx", DISPATCH_PLAN, [440, 200]),
        code("Legacy req · mbx", DISPATCH_LEGACY_REQ, [660, 200]),
        exec_legacy,
        code("Extras req · mbx", DISPATCH_EXTRAS_REQ, [1100, 200]),
        if_node(if_t, "Extras? · mbx", "={{ !$json.none }}", [1320, 200]),
        exec_extras,
        code("Merge · mbx", DISPATCH_MERGE, [1760, 200], executeOnce=True),
    ]
    conns = chain("Start", "Settings · mbx", "Plan · mbx", "Legacy req · mbx", "Legacy · mbx", "Extras req · mbx", "Extras? · mbx")
    conns["Extras? · mbx"] = {"main": [link("Extras · mbx"), link("Merge · mbx")]}
    conns["Extras · mbx"] = {"main": [link("Merge · mbx")]}
    return {"name": DISPATCH, "nodes": nodes, "connections": conns,
            "settings": {"executionOrder": "v1", "callerPolicy": "workflowsFromSameOwner"}}


# ─── DASH · Mailboxes: list / add / remove for the dashboard ────────────────────────────────────────

API_COMMON = r"""
const ERR={BAD_REQUEST:400,NOT_FOUND:404,LOCKED:423,UPSTREAM_ERROR:502,INTERNAL:500};
function fail(code,message){return [{json:{go:false,status:ERR[code]||500,body:{ok:false,error:{code:code,message:message,source:'mailboxes'}}}}];}
function ok(data,note){return {status:200,body:{ok:true,data:data,meta:Object.assign({fetchedAt:DateTime.now().toISO(),source:'mailboxes',nextCursor:null},note?{note:note}:{})}};}
function settingsOf(node){ const r=$(node).all().map(i=>i.json).find(x=>x&&x.key==='main'); try{ return r?JSON.parse(r.value_json):null; }catch(e){ return null; } }
const CFG=__CFG__;
"""

API_LIST_PLAN = API_COMMON + r"""
const s=settingsOf('Settings · list'); if(!s) return fail('INTERNAL','Settings row is missing');
if(s.locked) return fail('LOCKED','Dashboard is locked');
return [{json:{go:true,op:'profile'}}];
"""

API_LIST_REPLY = API_COMMON + r"""
const s=settingsOf('Settings · list')||{}; const r=$input.first().json||{}; const acc=r.accounts||[];
const items=(Array.isArray(s.mailboxes)?s.mailboxes:[]).map(m=>{ const a=acc.find(x=>x.key===m.key)||{};
  const as=String(a.emailAddress||'').toLowerCase(); const wrong=!!(a.connected&&as&&as!==String(m.email).toLowerCase());
  return {key:m.key,email:m.email,provider:m.provider,mail:m.mail!==false,calendar:m.calendar!==false,
    connected:a.connected===true&&!wrong,signedInAs:as||null,
    error:wrong?'Signed in as '+as+', not '+m.email+'. Sign in again with the right account.':(a.connected?null:(a.error||'Not signed in yet')),
    signInUrl:CFG.n8n+'/home/credentials/'+m.credentialId,addedAt:m.addedAt||null}; });
return [{json:ok({items:items,max:CFG.max,providers:{google:!!CFG.google,microsoft:!!CFG.microsoft}})}];
"""

API_ADD_PLAN = API_COMMON + r"""
const b=($('WH mailboxes/add').first().json.body)||{};
const s=settingsOf('Settings · add'); if(!s) return fail('INTERNAL','Settings row is missing');
if(s.locked) return fail('LOCKED','Dashboard is locked');
const provider=b.provider==='microsoft'?'microsoft':(b.provider==='google'?'google':null);
if(!provider) return fail('BAD_REQUEST','provider must be google or microsoft');
if(!CFG[provider]) return fail('BAD_REQUEST',(provider==='google'?'Google':'Microsoft')+' sign-in is not set up on this server');
const email=String(b.email||'').trim().toLowerCase();
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>200) return fail('BAD_REQUEST','email must be the account\'s email address');
const list=Array.isArray(s.mailboxes)?s.mailboxes:[];
if(list.some(m=>String(m.email).toLowerCase()===email)) return fail('BAD_REQUEST',email+' is added already');
if(list.length>=CFG.max) return fail('BAD_REQUEST','At most '+CFG.max+' extra accounts');
const mail=b.mail!==false, calendar=b.calendar!==false;
if(!mail&&!calendar) return fail('BAD_REQUEST','Choose mail, calendar or both');
const A='abcdefghijklmnopqrstuvwxyz0123456789';
const key='mbx'+Array.from({length:26},()=>A[Math.floor(Math.random()*36)]).join('');
const c=CFG[provider];
return [{json:{go:true,key:key,email:email,provider:provider,mail:mail,calendar:calendar,templateId:CFG.templates[provider],credType:c.type,
  cred:{name:'Mailbox · '+email,type:c.type,data:c.data}}}];
"""

API_ADD_CRED = API_COMMON + r"""
const r=$input.first().json||{}; const c=r.body||{};
if(!(r.statusCode<300)||!c.id) return fail('UPSTREAM_ERROR','n8n did not create the sign-in: '+JSON.stringify(c.message||c).slice(0,200));
return [{json:{go:true,credId:String(c.id),credName:String(c.name||'')}}];
"""

API_ADD_BUILD = API_COMMON + r"""
const P=$('Plan · add').first().json; const C=$('Check cred · add').first().json; const r=$input.first().json||{}; const t=r.body||{};
if(!(r.statusCode<300)||!Array.isArray(t.nodes)) return fail('INTERNAL','The mailbox template is missing: re-run install_mailboxes.py');
const nodes=t.nodes.map(n=>{ const o=Object.assign({},n); delete o.id; if(n.parameters&&n.parameters.nodeCredentialType===P.credType) o.credentials={[P.credType]:{id:C.credId,name:C.credName}}; return o; });
return [{json:{go:true,wf:{name:'__PREFIX__'+P.email,nodes:nodes,connections:t.connections,settings:{executionOrder:'v1',callerPolicy:'workflowsFromSameOwner'}}}}];
"""

API_ADD_WF = API_COMMON + r"""
const r=$input.first().json||{}; const w=r.body||{};
if(!(r.statusCode<300)||!w.id) return fail('UPSTREAM_ERROR','n8n did not create the mailbox workflow: '+JSON.stringify(w.message||w).slice(0,200));
return [{json:{go:true,workflowId:String(w.id)}}];
"""

API_ADD_SAVE = API_COMMON + r"""
const P=$('Plan · add').first().json; const C=$('Check cred · add').first().json; const W=$('Check wf · add').first().json;
const s=settingsOf('Settings · add2')||settingsOf('Settings · add');
const list=(Array.isArray(s.mailboxes)?s.mailboxes:[]).filter(m=>String(m.email).toLowerCase()!==P.email);
list.push({key:P.key,provider:P.provider,email:P.email,workflowId:W.workflowId,credentialId:C.credId,mail:P.mail,calendar:P.calendar,active:true,addedAt:DateTime.now().toISO()});
return [{json:{value_json:JSON.stringify(Object.assign({},s,{mailboxes:list}))}}];
"""

API_ADD_REPLY = API_COMMON + r"""
const P=$('Plan · add').first().json; const C=$('Check cred · add').first().json;
const url=CFG.n8n+'/home/credentials/'+C.credId;
return [{json:ok({key:P.key,email:P.email,provider:P.provider,connected:false,signInUrl:url},
  'Open the sign-in link, sign in with '+P.email+' and save. It joins the inbox and calendar within 15 minutes.')}];
"""

API_RM_PLAN = API_COMMON + r"""
const b=($('WH mailboxes/remove').first().json.body)||{};
const s=settingsOf('Settings · rm'); if(!s) return fail('INTERNAL','Settings row is missing');
if(s.locked) return fail('LOCKED','Dashboard is locked');
const want=String(b.key||b.email||'').trim().toLowerCase();
const m=(Array.isArray(s.mailboxes)?s.mailboxes:[]).find(x=>String(x.key).toLowerCase()===want||String(x.email).toLowerCase()===want);
if(!m) return fail('NOT_FOUND','No extra account '+want);
return [{json:{go:true,key:m.key,email:m.email,workflowId:m.workflowId,credentialId:m.credentialId}}];
"""

API_RM_SAVE = API_COMMON + r"""
const P=$('Plan · rm').first().json; const s=settingsOf('Settings · rm2')||settingsOf('Settings · rm');
const list=(Array.isArray(s.mailboxes)?s.mailboxes:[]).filter(m=>m.key!==P.key);
return [{json:{value_json:JSON.stringify(Object.assign({},s,{mailboxes:list}))}}];
"""

API_RM_REPLY = API_COMMON + r"""
const P=$('Plan · rm').first().json;
return [{json:ok({key:P.key,email:P.email,removed:true},'Its mail and events leave the dashboard on the next refresh. Tasks already made from its mail stay.')}];
"""


def build_api(cfg, dispatch_id, settings_t, save_t, if_t, wh_t, respond_t, api_cred):
    common = lambda js: js.replace("__CFG__", json.dumps(cfg)).replace("__PREFIX__", ADAPTER_PREFIX)
    api = "http://localhost:5678/api/v1"

    def n8n_call(name, pos, url, method="GET", body=None):
        n = http(name, pos, url, method, body=body)
        n["parameters"].update(authentication="genericCredentialType", genericAuthType="httpHeaderAuth")
        n["parameters"]["options"]["response"] = {"response": {"fullResponse": True, "neverError": True}}
        n["credentials"] = {"httpHeaderAuth": copy(api_cred)}
        return n

    def wh(path, pos):
        return like(wh_t, "WH " + path, pos, dict(copy(wh_t["parameters"]), path="dash/" + path), webhookId="dash-" + path.replace("/", "-"))

    def settings(name, pos):
        return like(settings_t, name, pos, alwaysOutputData=True, onError="continueRegularOutput", executeOnce=True)

    def respond(name, pos):
        return like(respond_t, name, pos)

    exec_profile = {"name": "Accounts · list", "type": "n8n-nodes-base.executeWorkflow", "typeVersion": 1.2, "position": [880, 0],
                    "parameters": {"workflowId": {"__rl": True, "mode": "id", "value": dispatch_id}, "options": {"waitForSubWorkflow": True}},
                    "onError": "continueRegularOutput", "alwaysOutputData": True}
    nodes = [
        # list
        wh("mailboxes/list", [0, 0]), settings("Settings · list", [220, 0]), code("Plan · list", common(API_LIST_PLAN), [440, 0]),
        if_node(if_t, "Valid? · list", "={{ $json.go }}", [660, 0]), exec_profile,
        code("Reply · list", common(API_LIST_REPLY), [1100, 0]), respond("Respond · list", [1320, 0]),
        # add
        wh("mailboxes/add", [0, 400]), settings("Settings · add", [220, 400]), code("Plan · add", common(API_ADD_PLAN), [440, 400]),
        if_node(if_t, "Valid? · add", "={{ $json.go }}", [660, 400]),
        n8n_call("Cred · add", [880, 300], api + "/credentials", "POST", "={{ JSON.stringify($json.cred) }}"),
        code("Check cred · add", common(API_ADD_CRED), [1100, 300]),
        if_node(if_t, "Cred ok? · add", "={{ $json.go }}", [1320, 300]),
        n8n_call("Template · add", [1540, 200], "={{ '" + api + "/workflows/' + $('Plan · add').first().json.templateId }}"),
        code("Build · add", common(API_ADD_BUILD), [1760, 200]),
        if_node(if_t, "Built? · add", "={{ $json.go }}", [1980, 200]),
        n8n_call("Workflow · add", [2200, 100], api + "/workflows", "POST", "={{ JSON.stringify($json.wf) }}"),
        code("Check wf · add", common(API_ADD_WF), [2420, 100]),
        if_node(if_t, "Wf ok? · add", "={{ $json.go }}", [2640, 100]),
        n8n_call("Activate · add", [2860, 0], "={{ '" + api + "/workflows/' + $json.workflowId + '/activate' }}", "POST", "={{ JSON.stringify({}) }}"),
        settings("Settings · add2", [3080, 0]),
        code("Save · add", common(API_ADD_SAVE), [3300, 0]),
        like(save_t, "Upsert · add", [3520, 0]),
        code("Reply · add", common(API_ADD_REPLY), [3740, 0], executeOnce=True),
        respond("Respond · add", [3960, 400]),
        # remove
        wh("mailboxes/remove", [0, 800]), settings("Settings · rm", [220, 800]), code("Plan · rm", common(API_RM_PLAN), [440, 800]),
        if_node(if_t, "Valid? · rm", "={{ $json.go }}", [660, 800]),
        n8n_call("Deactivate · rm", [880, 700], "={{ '" + api + "/workflows/' + $json.workflowId + '/deactivate' }}", "POST", "={{ JSON.stringify({}) }}"),
        n8n_call("Delete wf · rm", [1100, 700], "={{ '" + api + "/workflows/' + $('Plan · rm').first().json.workflowId }}", "DELETE"),
        n8n_call("Delete cred · rm", [1320, 700], "={{ '" + api + "/credentials/' + $('Plan · rm').first().json.credentialId }}", "DELETE"),
        settings("Settings · rm2", [1540, 700]),
        code("Save · rm", common(API_RM_SAVE), [1760, 700]),
        like(save_t, "Upsert · rm", [1980, 700]),
        code("Reply · rm", common(API_RM_REPLY), [2200, 700], executeOnce=True),
        respond("Respond · rm", [2420, 800]),
    ]
    conns = {}
    conns.update(chain("WH mailboxes/list", "Settings · list", "Plan · list", "Valid? · list"))
    conns["Valid? · list"] = {"main": [link("Accounts · list"), link("Respond · list")]}
    conns.update(chain("Accounts · list", "Reply · list", "Respond · list"))
    conns.update(chain("WH mailboxes/add", "Settings · add", "Plan · add", "Valid? · add"))
    conns["Valid? · add"] = {"main": [link("Cred · add"), link("Respond · add")]}
    conns.update(chain("Cred · add", "Check cred · add", "Cred ok? · add"))
    conns["Cred ok? · add"] = {"main": [link("Template · add"), link("Respond · add")]}
    conns.update(chain("Template · add", "Build · add", "Built? · add"))
    conns["Built? · add"] = {"main": [link("Workflow · add"), link("Respond · add")]}
    conns.update(chain("Workflow · add", "Check wf · add", "Wf ok? · add"))
    conns["Wf ok? · add"] = {"main": [link("Activate · add"), link("Respond · add")]}
    conns.update(chain("Activate · add", "Settings · add2", "Save · add", "Upsert · add", "Reply · add", "Respond · add"))
    conns.update(chain("WH mailboxes/remove", "Settings · rm", "Plan · rm", "Valid? · rm"))
    conns["Valid? · rm"] = {"main": [link("Deactivate · rm"), link("Respond · rm")]}
    conns.update(chain("Deactivate · rm", "Delete wf · rm", "Delete cred · rm", "Settings · rm2", "Save · rm", "Upsert · rm", "Reply · rm", "Respond · rm"))
    return {"name": API_NAME, "nodes": nodes, "connections": conns, "settings": {"executionOrder": "v1"}}


# ─── the existing workflows: call the dispatcher, and know every address is the owner's ───────────

PATCHES = [
    # (workflow, node, before, after)
    ("DASH · util · engine run", "Pick Messages",
     "outlookOwner:ol.owner||null};",
     "outlookOwner:ol.owner||null,owners:ol.owners||[]};"),
    ("DASH · util · engine run", "Normalise",
     "const owners=[owner,low(pk.outlookOwner)].filter(Boolean);",
     "const owners=[owner,low(pk.outlookOwner)].concat((pk.owners||[]).map(low)).filter(Boolean);"),
    ("DASH · util · inbox scan", "Pick New",
     "outlookOwner:ol.owner||null,gmailErr:gmailErr",
     "outlookOwner:ol.owner||null,owners:ol.owners||[],gmailErr:gmailErr"),
    ("DASH · util · inbox scan", "Parse & Batch",
     "(pk.outlookOwner&&pk.outlookOwner!==owner?', and '+pk.outlookOwner+' on Outlook':'')",
     "((pk.owners&&pk.owners.length?pk.owners:[pk.outlookOwner]).filter(o=>o&&o!==owner).length?', and '+(pk.owners&&pk.owners.length?pk.owners:[pk.outlookOwner]).filter(o=>o&&o!==owner).join(', '):'')"),
    ("DASH · Calendar", "Add Outlook · events",
     "calendarId:'outlook',calendarName:'Outlook'",
     "calendarId:'outlook',calendarName:e.calendarName||'Outlook'"),
]


def rewire(wfs, legacy_id, dispatch_id, undo):
    """Every Execute Workflow node that calls util · outlook calls the dispatcher (or back, with undo),
    plus PATCHES. Returns {workflow name: (workflow, [what changed])}."""
    old, new = (dispatch_id, legacy_id) if undo else (legacy_id, dispatch_id)
    out = {}
    for wf in wfs:
        if wf["name"] in OWN or wf["name"].startswith(ADAPTER_PREFIX) or wf["name"] == LEGACY:
            continue
        w, notes = copy(wf), []
        for n in w["nodes"]:
            if n["type"] == "n8n-nodes-base.executeWorkflow":
                ref = n["parameters"].get("workflowId")
                if isinstance(ref, dict) and ref.get("value") == old:
                    ref["value"] = new
                    ref.pop("cachedResultName", None)
                    ref.pop("cachedResultUrl", None)
                    notes.append(n["name"])
        for wname, node, before, after in PATCHES:
            if wname != w["name"]:
                continue
            n = next((x for x in w["nodes"] if x["name"] == node), None)
            js = (n or {}).get("parameters", {}).get("jsCode", "")
            a, b = (after, before) if undo else (before, after)
            if b in js:
                continue  # done already
            if a not in js:
                print(f"  ! {wname} :: {node}: the line to change was not found; left as is (check by hand)")
                continue
            n["parameters"]["jsCode"] = js.replace(a, b, 1)
            notes.append(node + " (patched)")
        if notes:
            out[w["name"]] = (w, notes)
    return out


# ─── the sign-in apps ───────────────────────────────────────────────────────────────────────────────

def n8n_container():
    names = subprocess.run(["sudo", "docker", "ps", "--format", "{{.Names}}"], capture_output=True, text=True).stdout.split()
    return next((n for n in names if re.search(r"n8n-\d+$", n) and "-db" not in n), None)


def credential_data(cred_id):
    c = n8n_container()
    if not c:
        return None
    sh = f"n8n export:credentials --id={cred_id} --decrypted --output=/tmp/mbx.json >/dev/null 2>&1; cat /tmp/mbx.json; rm -f /tmp/mbx.json"
    out = subprocess.run(["sudo", "docker", "exec", c, "sh", "-c", sh], capture_output=True, text=True).stdout
    try:
        d = json.loads(out)
        d = d[0] if isinstance(d, list) else d
        return {k: v for k, v in (d.get("data") or {}).items() if k != "oauthTokenData"}
    except ValueError:
        return None


def sign_in_apps(engine, legacy):
    """The client id and secret of the main Gmail and Outlook credentials, for the extra accounts."""
    def cred_of(wf, node, typ):
        n = next((x for x in wf["nodes"] if x["name"] == node), None)
        return ((n or {}).get("credentials") or {}).get(typ, {}).get("id")
    cfg = {"google": None, "microsoft": None}
    gid = cred_of(engine, "Gmail Profile", "gmailOAuth2")
    g = credential_data(gid) if gid else None
    if g and g.get("clientId") and g.get("clientSecret"):
        cfg["google"] = {"type": "googleOAuth2Api",
                         "data": {"clientId": g["clientId"], "clientSecret": g["clientSecret"], "scope": GOOGLE_SCOPES}}
    mid = cred_of(legacy, "Graph · profile", "microsoftOutlookOAuth2Api")
    m = credential_data(mid) if mid else None
    if m and m.get("clientId") and m.get("clientSecret"):
        cfg["microsoft"] = {"type": "microsoftOutlookOAuth2Api", "data": m}
    return cfg


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--n8n", required=True, help="https://n8n.<client>.example.com")
    ap.add_argument("--secrets", help="a secrets.env with N8N_API_KEY (or set N8N_API_KEY)")
    ap.add_argument("--undo", action="store_true", help="the workflows call util · outlook again; accounts and the new workflows stay")
    ap.add_argument("--dry-run", action="store_true", help="build and report, change nothing")
    a = ap.parse_args()
    key = os.environ.get("N8N_API_KEY") or (read_env(a.secrets).get("N8N_API_KEY") if a.secrets else None)
    if not key:
        sys.exit("no N8N_API_KEY: pass --secrets or set the variable")
    n8n = N8n(a.n8n, key)
    wfs = n8n.all()
    named = {w["name"]: w for w in wfs}
    need = [LEGACY, "DASH · util · engine run", "DASH · Settings", "DASH · Tasks", "DASH · Security unlock"]
    missing = [n for n in need if n not in named]
    if missing:
        sys.exit("missing on this n8n: " + ", ".join(missing))
    legacy, engine, settings_wf, tasks = named[LEGACY], named["DASH · util · engine run"], named["DASH · Settings"], named["DASH · Tasks"]
    settings_t, save_t = by(engine, "Settings · run"), by(settings_wf, "Save Settings")
    if_t, wh_t, respond_t = by(tasks, "Valid? · write"), by(tasks, "WH tasks/create"), by(tasks, "Respond · write")
    api_cred = next((n["credentials"]["httpHeaderAuth"] for n in named["DASH · Security unlock"]["nodes"]
                     if (n.get("credentials") or {}).get("httpHeaderAuth", {}).get("name") == "Dashboard n8n API"), None)
    if not api_cred:
        sys.exit('the "Dashboard n8n API" credential is missing (DASH · Security unlock uses it)')
    ts = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
    bk = os.path.expanduser(f"~/backups/mailboxes-{ts}")

    if a.undo:
        disp = named.get(DISPATCH)
        if not disp:
            sys.exit(f"{DISPATCH} is not installed; nothing to undo")
        changes = rewire(wfs, legacy["id"], disp["id"], undo=True)
    else:
        google_tpl, ms_tpl = build_google_template(legacy), build_microsoft_template(legacy)
        apps = {"google": None, "microsoft": None} if a.dry_run else sign_in_apps(engine, legacy)
        if a.dry_run:
            print("dry run: built", google_tpl["name"], f"({len(google_tpl['nodes'])} nodes),", ms_tpl["name"], f"({len(ms_tpl['nodes'])} nodes)")
            disp_id = (named.get(DISPATCH) or {}).get("id", "DISPATCHER-ID")
        else:
            print("sign-in apps:", ", ".join(k for k, v in apps.items() if v) or "none (extra accounts cannot be added until the main Gmail or Outlook credential has a client id)")
            tpl_ids = {"google": put_workflow(n8n, google_tpl, active=False), "microsoft": put_workflow(n8n, ms_tpl, active=False)}
            disp_id = put_workflow(n8n, build_dispatcher(legacy, legacy["id"], settings_t, if_t), active=True)
            print(f"{DISPATCH} ({disp_id}) active; templates {tpl_ids}")
        cfg = {"n8n": a.n8n.rstrip("/"), "max": MAX_ACCOUNTS, "templates": {}, **apps}
        api = build_api(cfg, disp_id, settings_t, save_t, if_t, wh_t, respond_t, api_cred)
        if not a.dry_run:
            cfg["templates"] = tpl_ids
            api = build_api(cfg, disp_id, settings_t, save_t, if_t, wh_t, respond_t, api_cred)
            api_id = put_workflow(n8n, api, active=True)
            print(f"{API_NAME} ({api_id}) active: POST {a.n8n.rstrip('/')}/webhook/dash/mailboxes/list | add | remove")
        else:
            print("dry run: built", DISPATCH, "and", API_NAME, f"({len(api['nodes'])} nodes)")
        changes = rewire(wfs, legacy["id"], disp_id, undo=False)

    for name, (w, notes) in changes.items():
        print(f"  {name}: {', '.join(notes)}")
        if a.dry_run:
            continue
        os.makedirs(bk, exist_ok=True)
        json.dump(named[name], open(os.path.join(bk, named[name]["id"] + ".json"), "w"))
        put_workflow(n8n, w, active=bool(named[name].get("active")))
    if not changes:
        print("  the workflows were up to date")
    elif not a.dry_run:
        print("backup:", bk)


if __name__ == "__main__":
    main()
