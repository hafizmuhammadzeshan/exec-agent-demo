#!/usr/bin/env python3
"""
Installs (or updates) the n8n workflows that Claude's actions use:
  "DASH · Intake"   POST dash/signals/add       (described here)
  "DASH · Delegate" POST dash/tasks/delegate    (hand a task to someone on the team; see build_delegate)
  "DASH · Meetings" POST dash/calendar/schedule (book / move / cancel meetings; see build_meetings)
  "DASH · Urgent"   POST dash/urgent/plan + dash/urgent/act (make room for an urgent call; see build_urgent)

DASH · Intake: POST dash/signals/add.

It brings an item from any outside source (Xero, HubSpot, Slack ... usually through one of Claude's
connectors) into the routing engine's signal table, so the owner's system treats it like sorted email:
  - kind "action": a Twenty task is created (OpenClaw ranks it P1-P4 on its next pass) and a signal row
    links to it;
  - kind "info": a signal row with priority "awareness" only, which OpenClaw reads as context.
The signal id is "<source>:<externalId>", so the same item is never brought in twice.

Rows are written with an empty facts_json and never with priority "queued": the engine's hourly
re-score skips rows without extracted facts, and "queued" rows are re-fetched from Gmail.

The table and credential ids differ per server, so they are copied from the live engine workflows
("DASH · util · engine run" and "DASH · Tasks"). Python stdlib only; run it on the server:

    python3 install_intake.py --n8n https://n8n.<client>.example.com --secrets <installer secrets.env>
"""
import argparse, json, re, sys, urllib.error, urllib.request

NAME = "DASH · Intake"
PATH = "dash/signals/add"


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

    def workflow(self, name):
        for w in self.call("GET", "/workflows?limit=250")["data"]:
            if w["name"] == name:
                return self.call("GET", f"/workflows/{w['id']}")
        return None


PLAN = r"""
const ERR={BAD_REQUEST:400,LOCKED:423,INTERNAL:500};
function fail(code,message){return [{json:{go:false,status:ERR[code]||500,body:{ok:false,error:{code:code,message:message,source:'intake'}}}}];}
function ok(data){return [{json:{go:false,status:200,body:{ok:true,data:data,meta:{fetchedAt:DateTime.now().toISO(),source:'intake',nextCursor:null}}}}];}
const body=($('WH signals/add').first().json.body)||{};
const srow=$('Settings · intake').all().map(i=>i.json).find(j=>j&&j.key==='main');
let s=null; try{ s=srow?JSON.parse(srow.value_json):null; }catch(e){}
if(!s) return fail('INTERNAL','Settings row is missing');
if(s.locked) return fail('LOCKED','Dashboard is locked');
const tz=(typeof body.tz==='string'&&DateTime.now().setZone(body.tz).isValid)?body.tz:(s.timezone||'UTC');
const str=(v,n)=>typeof v==='string'?v.trim().slice(0,n):(typeof v==='number'?String(v):'');
const source=str(body.source,24).toLowerCase();
if(!/^[a-z][a-z0-9_-]{1,23}$/.test(source)) return fail('BAD_REQUEST','source must be a short name like xero or hubspot');
if(['gmail','outlook','google_calendar','calendar','twenty','whatsapp'].indexOf(source)!==-1) return fail('BAD_REQUEST',source+' is read by the engine itself');
const externalId=str(body.externalId,120);
if(!externalId||/\s/.test(externalId)) return fail('BAD_REQUEST','externalId is the item\'s own id in '+source+', without spaces');
const title=str(body.title,200); if(!title) return fail('BAD_REQUEST','title is required');
const kind=body.kind==='info'?'info':'action';
const priority=['P1','P2','P3','P4'].indexOf(body.priority)!==-1?body.priority:null;
const due=/^\d{4}-\d{2}-\d{2}$/.test(String(body.due||''))?String(body.due):null;
const url=/^https?:\/\/\S{3,500}$/.test(String(body.url||''))?String(body.url):'';
const detail=str(body.detail,2000), from=str(body.from,120), amount=str(body.amount,40);
const signalId=source+':'+externalId;
const known=$('Known · intake').all().map(i=>i.json).find(r=>r&&r.signal_id===signalId);
if(known) return ok({signalId:signalId,duplicate:true,kind:known.priority==='awareness'?'info':'action',priority:known.priority||null,taskId:known.task_id||null,taskUrl:known.task_url||null});
const label=source.charAt(0).toUpperCase()+source.slice(1);
const tw=String((s.integrations||{}).twentyUrl||'').replace(/\/+$/,'');
const needTask=kind==='action';
if(needTask&&!tw) return fail('INTERNAL','Twenty is not set up (settings.integrations.twentyUrl)');
const NL=String.fromCharCode(10);
const lines=['From '+label+' (added through Claude)'+(from?' · '+from:'')];
if(amount) lines.push('Amount: '+amount);
if(due) lines.push('Due: '+due);
if(detail) lines.push('',detail);
if(url) lines.push('',url);
const payload={title:title,status:'TODO',bodyV2:{markdown:lines.join(NL)}};
if(due){ const d=DateTime.fromISO(due,{zone:tz}).set({hour:17}); if(d.isValid) payload.dueAt=d.toUTC().toISO(); }
const owner=(s.integrations||{}).twentyOwnerMemberId; if(owner) payload.assigneeId=owner;
return [{json:{go:true,needTask:needTask,method:'POST',url:tw+'/rest/tasks',payload:payload,tz:tz,signalId:signalId,source:source,label:label,externalId:externalId,title:title,from:from,link:url,kind:kind,priority:priority,detail:detail,twentyUrl:tw}}];
"""

ROW = r"""
const P=$('Plan · intake').first().json;
function ex(n){ try{ return $(n).isExecuted; }catch(e){ return false; } }
let taskId='', taskUrl='';
if(P.needTask){
  const r=ex('Create Task · intake')?$('Create Task · intake').first().json:null;
  const d=(r&&r.data)||{}; const t=d.createTask||d.task||r;
  taskId=(t&&t.id)?String(t.id):'';
  if(!taskId){ const m=String((r&&r.error&&(r.error.message||r.error.description||r.error))||'no task id').slice(0,200);
    return [{json:{fail:true,status:502,body:{ok:false,error:{code:'UPSTREAM_ERROR',message:'Twenty did not create the task: '+m,source:'twenty'}}}}]; }
  taskUrl=P.twentyUrl+'/object/task/'+taskId;
}
const nowIso=DateTime.now().setZone(P.tz).toISO();
const why=P.kind==='info'?'For awareness, from '+P.label+' through Claude':'From '+P.label+', added through Claude';
return [{json:{fail:false,signal_id:P.signalId,source:P.source,message_id:P.externalId,thread_id:'',from_name:P.from||P.label,from_email:'',to_owner:true,subject:P.title,received_at:nowIso,url:P.link,pregate:'claude',facts_json:'',urgency:0,importance:0,factors_json:'[]',tags_json:'[]',department:'',priority:P.kind==='info'?'awareness':(P.priority||'P2'),owner_held:P.kind!=='info',delegated_to:'',task_id:taskId,task_url:taskUrl,card_id:'',interrupt:false,notify_now:false,reason:why,rules_version:0,processed_at:nowIso,log_json:JSON.stringify([{at:nowIso,step:'intake',note:why+(P.detail?': '+P.detail.slice(0,140):'')}]),done:false}}];
"""

REPLY = r"""
const P=$('Plan · intake').first().json; const R=$('Row · intake').first().json;
return [{json:{status:200,body:{ok:true,data:{signalId:P.signalId,duplicate:false,kind:P.kind,priority:R.priority,taskId:R.task_id||null,taskUrl:R.task_url||null},meta:{fetchedAt:DateTime.now().toISO(),source:'intake',nextCursor:null}}}}];
"""


def build(engine, tasks):
    by = lambda wf, name: next(n for n in wf["nodes"] if n["name"] == name)
    wh_t, settings_t = by(tasks, "WH tasks/create"), by(engine, "Settings · run")
    upsert_t, twenty_t = by(engine, "Upsert Signals"), by(engine, "Twenty Write")
    if_t, respond_t = by(tasks, "Valid? · write"), by(tasks, "Respond · write")
    signals_table = upsert_t["parameters"]["dataTableId"]

    def node(name, tmpl, pos, params=None, **extra):
        n = {"name": name, "type": tmpl["type"], "typeVersion": tmpl["typeVersion"], "position": pos,
             "parameters": json.loads(json.dumps(params if params is not None else tmpl["parameters"]))}
        if tmpl.get("credentials"):
            n["credentials"] = tmpl["credentials"]
        n.update(extra)
        return n

    def code(name, js, pos):
        return {"name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos,
                "parameters": {"jsCode": js.strip()}}

    def if_node(name, expr, pos):
        p = json.loads(json.dumps(if_t["parameters"]))
        p["conditions"]["conditions"][0]["leftValue"] = expr
        return node(name, if_t, pos, p)

    wh_params = dict(wh_t["parameters"], path=PATH)
    known_params = json.loads(json.dumps(settings_t["parameters"]))
    known_params.update(dataTableId=signals_table, limit=1)
    known_params["filters"]["conditions"][0].update(
        keyName="signal_id",
        keyValue="={{ String(($('WH signals/add').first().json.body||{}).source||'').trim().toLowerCase() + ':' + String(($('WH signals/add').first().json.body||{}).externalId||'').trim() }}")
    twenty_params = json.loads(json.dumps(twenty_t["parameters"]))
    twenty_params["jsonBody"] = "={{ JSON.stringify($json.payload) }}"

    nodes = [
        node("WH signals/add", wh_t, [0, 300], wh_params, webhookId="dash-signals-add"),
        node("Settings · intake", settings_t, [220, 300], alwaysOutputData=True, onError="continueRegularOutput"),
        node("Known · intake", settings_t, [440, 300], known_params, alwaysOutputData=True, onError="continueRegularOutput"),
        code("Plan · intake", PLAN, [660, 300]),
        if_node("Valid? · intake", "={{ $json.go }}", [880, 300]),
        if_node("Task? · intake", "={{ $json.needTask }}", [1100, 200]),
        node("Create Task · intake", twenty_t, [1320, 100], twenty_params, onError="continueRegularOutput"),
        code("Row · intake", ROW, [1540, 200]),
        if_node("Saved? · intake", "={{ !$json.fail }}", [1760, 200]),
        node("Upsert Signal · intake", upsert_t, [1980, 100]),
        code("Reply · intake", REPLY, [2200, 100]),
        node("Respond · intake", respond_t, [2420, 300]),
    ]
    link = lambda *names: [{"node": n, "type": "main", "index": 0} for n in names]
    connections = {
        "WH signals/add": {"main": [link("Settings · intake")]},
        "Settings · intake": {"main": [link("Known · intake")]},
        "Known · intake": {"main": [link("Plan · intake")]},
        "Plan · intake": {"main": [link("Valid? · intake")]},
        "Valid? · intake": {"main": [link("Task? · intake"), link("Respond · intake")]},
        "Task? · intake": {"main": [link("Create Task · intake"), link("Row · intake")]},
        "Create Task · intake": {"main": [link("Row · intake")]},
        "Row · intake": {"main": [link("Saved? · intake")]},
        "Saved? · intake": {"main": [link("Upsert Signal · intake"), link("Respond · intake")]},
        "Upsert Signal · intake": {"main": [link("Reply · intake")]},
        "Reply · intake": {"main": [link("Respond · intake")]},
    }
    return {"name": NAME, "nodes": nodes, "connections": connections,
            "settings": {"executionOrder": "v1"}}


# ─── DASH · Delegate: POST dash/tasks/delegate ──────────────────────────────────────────────────
# Hands an existing task to someone on the team list, leaving the same trail as the engine's own
# "delegate" decision: the Twenty assignee (when the person has a twenty_member_id), the signal
# marked P3 and delegated (so OpenClaw takes it off the owner's list), a dash_delegations row (the
# hourly chase follows it up) and a "Task for you" email saved as a draft, never sent.

DELEGATE_NAME = "DASH · Delegate"
DELEGATE_PATH = "dash/tasks/delegate"

DELEGATE_PREP = r"""
const ERR={BAD_REQUEST:400,LOCKED:423,INTERNAL:500};
function fail(code,message){return [{json:{go:false,status:ERR[code]||500,body:{ok:false,error:{code:code,message:message,source:'delegate'}}}}];}
const b=($('WH tasks/delegate').first().json.body)||{};
const srow=$('Settings · deleg').all().map(i=>i.json).find(j=>j&&j.key==='main');
let s=null; try{ s=srow?JSON.parse(srow.value_json):null; }catch(e){}
if(!s) return fail('INTERNAL','Settings row is missing');
if(s.locked) return fail('LOCKED','Dashboard is locked');
const tz=(typeof b.tz==='string'&&DateTime.now().setZone(b.tz).isValid)?b.tz:(s.timezone||'UTC');
const taskId=String(b.taskId||'').trim();
if(!/^[0-9A-Za-z-]{8,64}$/.test(taskId)) return fail('BAD_REQUEST','taskId is the task\'s id from list_tasks');
const to=String(b.to||'').trim();
if(!to||to.length>80) return fail('BAD_REQUEST','to is the name of someone on the team list');
const due=/^\d{4}-\d{2}-\d{2}$/.test(String(b.due||''))?String(b.due):null;
const note=typeof b.note==='string'?b.note.trim().slice(0,1000):'';
const tw=String((s.integrations||{}).twentyUrl||'').replace(/\/+$/,'');
if(!tw) return fail('INTERNAL','Twenty is not set up (settings.integrations.twentyUrl)');
const svr=$('Survey · deleg').all().map(i=>i.json).find(j=>j&&j.key==='main');
let survey={}; try{ survey=svr?JSON.parse(svr.value_json):{}; }catch(e){}
return [{json:{go:true,url:tw+'/rest/tasks/'+taskId,taskId:taskId,to:to,due:due,note:note,tw:tw,tz:tz,survey:survey}}];
"""

DELEGATE_PLAN = r"""
const NL=String.fromCharCode(10);
const ERR={BAD_REQUEST:400,NOT_FOUND:404,INTERNAL:500};
function fail(code,message){return [{json:{go:false,status:ERR[code]||500,body:{ok:false,error:{code:code,message:message,source:'delegate'}}}}];}
function ok(data){return [{json:{go:false,status:200,body:{ok:true,data:data,meta:{fetchedAt:DateTime.now().toISO(),source:'delegate',nextCursor:null}}}}];}
function rawMail(to,subject,body){ const CRLF=String.fromCharCode(13,10); const enc=/[^\x00-\x7F]/.test(subject)?'=?UTF-8?B?'+Buffer.from(subject,'utf8').toString('base64')+'?=':subject; const b=(Buffer.from(body,'utf8').toString('base64').match(/.{1,76}/g)||['']).join(CRLF); const hs=['To: '+to,'Subject: '+enc,'MIME-Version: 1.0','Content-Type: text/plain; charset="UTF-8"','Content-Transfer-Encoding: base64']; return Buffer.from(hs.join(CRLF)+CRLF+CRLF+b,'utf8').toString('base64').replace(/[+]/g,'-').replace(/[/]/g,'_').replace(/=+$/,''); }
const pre=$('Prep · deleg').first().json; const tz=pre.tz; const tw=pre.tw;
const res=$('Get Task · deleg').first().json||{};
const t=(res.data&&(res.data.task||res.data))||null;
if(res.error||!t||!t.id||t.deletedAt) return fail('NOT_FOUND','No open task with that id; list_tasks shows them');
if(String(t.status||'').toUpperCase()==='DONE') return fail('BAD_REQUEST','That task is already done');
const open=$('Delegations · deleg').all().map(i=>i.json).filter(d=>d&&d.task_id===t.id&&d.status!=='done');
if(open.length) return ok({taskId:t.id,title:t.title,duplicate:true,delegatedTo:open[0].delegate_name,status:open[0].status});
const team=$('Team · deleg').all().map(i=>i.json).filter(m=>m&&m.name&&!(m.active===false||m.active==='false'));
const want=pre.to.toLowerCase();
let m=team.find(x=>String(x.name).toLowerCase()===want);
if(!m){ const firsts=team.filter(x=>String(x.name).toLowerCase().split(' ')[0]===want); if(firsts.length===1) m=firsts[0]; }
if(!m) return fail('BAD_REQUEST','"'+pre.to+'" is not on the team list. The team: '+team.map(x=>x.name+(x.role?' ('+x.role+')':'')).join(', '));
const sv=pre.survey||{};
const after=Number((sv.delegation||{}).chase_after_handoff_hours)||48;
const backup=String(((sv.departments||{}).backup||{})[m.department]||'');
const now=DateTime.now().setZone(tz); const nowIso=now.toISO();
const due=pre.due?DateTime.fromISO(pre.due,{zone:tz}).set({hour:17}):(t.dueAt?DateTime.fromISO(String(t.dueAt)).setZone(tz):null);
const dueOk=!!(due&&due.isValid);
const taskUrl=tw+'/object/task/'+t.id;
const line='Delegated to '+m.name+' through Claude on '+now.toFormat('ccc d LLL')+(pre.note?': '+pre.note:'')+'.';
const md=String((t.bodyV2&&t.bodyV2.markdown)||'');
const patch={bodyV2:{markdown:(md?md+NL+NL:'')+line}};
if(m.twenty_member_id) patch.assigneeId=m.twenty_member_id;
if(pre.due&&dueOk) patch.dueAt=due.toUTC().toISO();
const sig=$('Signal · deleg').all().map(i=>i.json).find(r=>r&&r.task_id===t.id)||null;
let log=[]; try{ log=JSON.parse((sig&&sig.log_json)||'[]')||[]; }catch(e){}
log.push({at:nowIso,step:'delegate',note:line});
const COLS=__SIGNAL_COLUMNS__;
const base=sig||{signal_id:'claude:'+t.id,source:'claude',message_id:t.id,thread_id:'',from_name:'You, through Claude',from_email:'',to_owner:true,subject:t.title||'Task',received_at:nowIso,url:taskUrl,pregate:'claude',facts_json:'',urgency:0,importance:0,factors_json:'[]',tags_json:'[]',department:'',priority:'',owner_held:false,delegated_to:'',task_id:t.id,task_url:taskUrl,card_id:'',interrupt:false,notify_now:false,reason:line,rules_version:0,processed_at:nowIso,log_json:'',done:false};
const row={}; COLS.forEach(k=>{ row[k]=base[k]===undefined||base[k]===null?'':base[k]; });
Object.assign(row,{priority:'P3',owner_held:false,delegated_to:m.name,department:m.department||row.department||'',task_id:t.id,task_url:taskUrl,log_json:JSON.stringify(log.slice(-40)),done:false});
const delegation={task_id:t.id,signal_id:row.signal_id,delegate_name:m.name,delegate_email:m.email||'',backup_name:backup,department:m.department||'',handed_off_at:nowIso,due_at:dueOk?due.toISO():null,next_chase_at:now.plus({hours:after}).toISO()};
const L=['Hi '+String(m.name).split(' ')[0]+',','','Please take this on: '+(t.title||'this task')+'.','Due: '+(dueOk?due.toFormat('ccc d LLL'):'no date set')];
if(pre.note) L.push('',pre.note);
L.push('','Task in Twenty: '+taskUrl,'','Please update the task or reply with status.');
const mail=m.email?{raw:rawMail(m.email,'Task for you: '+(t.title||'task'),L.join(NL)),threadId:null}:null;
return [{json:{go:true,taskId:t.id,title:t.title||'',patchUrl:tw+'/rest/tasks/'+t.id,patch:patch,row:row,delegation:delegation,mail:mail,member:{name:m.name,role:m.role||'',department:m.department||'',assigned:!!m.twenty_member_id,hasEmail:!!m.email},backup:backup,chaseAt:delegation.next_chase_at,due:dueOk?due.toISODate():null}}];
"""

DELEGATE_CHECK = r"""
const r=$('Patch Task · deleg').first().json||{};
if(r.error){ const m=String(r.error.message||r.error.description||r.error).slice(0,200); return [{json:{go:false,status:502,body:{ok:false,error:{code:'UPSTREAM_ERROR',message:'Twenty did not update the task: '+m,source:'twenty'}}}}]; }
return [{json:Object.assign({go:true},$('Plan · deleg').first().json.row)}];
"""

DELEGATE_ROW = r"""return [{json:$('Plan · deleg').first().json.delegation}];"""

DELEGATE_MAIL = r"""
const P=$('Plan · deleg').first().json;
return [{json:P.mail?{send:true,raw:P.mail.raw,threadId:null}:{send:false}}];
"""

DELEGATE_REPLY = r"""
function ex(n){ try{ return $(n).isExecuted; }catch(e){ return false; } }
const P=$('Plan · deleg').first().json;
const d=ex('Draft · deleg')?($('Draft · deleg').first().json||{}):null;
const draft=!!(d&&!d.error&&d.id);
return [{json:{status:200,body:{ok:true,data:{taskId:P.taskId,title:P.title,duplicate:false,delegatedTo:P.member.name,role:P.member.role,department:P.member.department,backup:P.backup||null,due:P.due,assignedInTwenty:P.member.assigned,noticeDraft:draft?'saved':(P.member.hasEmail?'failed':'no email on the team list'),firstChase:P.chaseAt},meta:{fetchedAt:DateTime.now().toISO(),source:'delegate',nextCursor:null}}}}];
"""


def build_delegate(engine, tasks, api):
    by = lambda wf, name: next(n for n in wf["nodes"] if n["name"] == name)
    wh_t, settings_t = by(tasks, "WH tasks/create"), by(engine, "Settings · run")
    survey_t, team_t = by(engine, "Survey · run"), by(engine, "Team · run")
    upsert_t, twenty_t = by(engine, "Upsert Signals"), by(engine, "Twenty Write")
    insdeleg_t, gmail_t = by(engine, "Insert Delegations"), by(api, "Gmail Op")
    if_t, respond_t = by(tasks, "Valid? · write"), by(tasks, "Respond · write")
    signals_table = upsert_t["parameters"]["dataTableId"]
    deleg_table = insdeleg_t["parameters"]["dataTableId"]
    signal_cols = list(upsert_t["parameters"]["columns"]["value"].keys())

    def node(name, tmpl, pos, params=None, **extra):
        n = {"name": name, "type": tmpl["type"], "typeVersion": tmpl["typeVersion"], "position": pos,
             "parameters": json.loads(json.dumps(params if params is not None else tmpl["parameters"]))}
        if tmpl.get("credentials"):
            n["credentials"] = tmpl["credentials"]
        n.update(extra)
        return n

    def code(name, js, pos):
        return {"name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos,
                "parameters": {"jsCode": js.strip()}}

    def if_node(name, expr, pos):
        p = json.loads(json.dumps(if_t["parameters"]))
        p["conditions"]["conditions"][0]["leftValue"] = expr
        return node(name, if_t, pos, p)

    def lookup(table, key, expr):
        p = json.loads(json.dumps(settings_t["parameters"]))
        p.update(dataTableId=table, returnAll=True)
        p.pop("limit", None)
        p["filters"]["conditions"][0].update(keyName=key, keyValue=expr)
        return p

    task_expr = "={{ String(($('WH tasks/delegate').first().json.body||{}).taskId||'').trim() }}"
    get_params = json.loads(json.dumps(twenty_t["parameters"]))
    get_params.update(method="GET", url="={{ $json.url }}", sendBody=False)
    for k in ("contentType", "specifyBody", "jsonBody"):
        get_params.pop(k, None)
    patch_params = json.loads(json.dumps(twenty_t["parameters"]))
    patch_params.update(method="PATCH", url="={{ $json.patchUrl }}", jsonBody="={{ JSON.stringify($json.patch) }}")
    quiet = {"alwaysOutputData": True, "onError": "continueRegularOutput"}

    nodes = [
        node("WH tasks/delegate", wh_t, [0, 300], dict(wh_t["parameters"], path=DELEGATE_PATH), webhookId="dash-tasks-delegate"),
        node("Settings · deleg", settings_t, [200, 300], **quiet),
        node("Survey · deleg", survey_t, [400, 300], **quiet),
        node("Team · deleg", team_t, [600, 300], **quiet),
        node("Delegations · deleg", settings_t, [800, 300], lookup(deleg_table, "task_id", task_expr), **quiet),
        node("Signal · deleg", settings_t, [1000, 300], lookup(signals_table, "task_id", task_expr), **quiet),
        code("Prep · deleg", DELEGATE_PREP, [1200, 300]),
        if_node("Valid? · deleg", "={{ $json.go }}", [1400, 300]),
        node("Get Task · deleg", twenty_t, [1600, 200], get_params, onError="continueRegularOutput"),
        code("Plan · deleg", DELEGATE_PLAN.replace("__SIGNAL_COLUMNS__", json.dumps(signal_cols)), [1800, 200]),
        if_node("Go? · deleg", "={{ $json.go }}", [2000, 200]),
        node("Patch Task · deleg", twenty_t, [2200, 100], patch_params, onError="continueRegularOutput"),
        code("Check · deleg", DELEGATE_CHECK, [2400, 100]),
        if_node("Patched? · deleg", "={{ $json.go }}", [2600, 100]),
        node("Upsert Signal · deleg", upsert_t, [2800, 0]),
        code("Deleg Row · deleg", DELEGATE_ROW, [3000, 0]),
        node("Insert Delegation · deleg", insdeleg_t, [3200, 0]),
        code("Mail · deleg", DELEGATE_MAIL, [3400, 0]),
        if_node("Send? · deleg", "={{ $json.send }}", [3600, 0]),
        node("Draft · deleg", gmail_t, [3800, -100], onError="continueRegularOutput"),
        code("Reply · deleg", DELEGATE_REPLY, [4000, 0]),
        node("Respond · deleg", respond_t, [4200, 300]),
    ]
    link = lambda *names: [{"node": n, "type": "main", "index": 0} for n in names]
    chain = ["WH tasks/delegate", "Settings · deleg", "Survey · deleg", "Team · deleg", "Delegations · deleg",
             "Signal · deleg", "Prep · deleg", "Valid? · deleg"]
    connections = {a: {"main": [link(b)]} for a, b in zip(chain, chain[1:])}
    connections.update({
        "Valid? · deleg": {"main": [link("Get Task · deleg"), link("Respond · deleg")]},
        "Get Task · deleg": {"main": [link("Plan · deleg")]},
        "Plan · deleg": {"main": [link("Go? · deleg")]},
        "Go? · deleg": {"main": [link("Patch Task · deleg"), link("Respond · deleg")]},
        "Patch Task · deleg": {"main": [link("Check · deleg")]},
        "Check · deleg": {"main": [link("Patched? · deleg")]},
        "Patched? · deleg": {"main": [link("Upsert Signal · deleg"), link("Respond · deleg")]},
        "Upsert Signal · deleg": {"main": [link("Deleg Row · deleg")]},
        "Deleg Row · deleg": {"main": [link("Insert Delegation · deleg")]},
        "Insert Delegation · deleg": {"main": [link("Mail · deleg")]},
        "Mail · deleg": {"main": [link("Send? · deleg")]},
        "Send? · deleg": {"main": [link("Draft · deleg"), link("Reply · deleg")]},
        "Draft · deleg": {"main": [link("Reply · deleg")]},
        "Reply · deleg": {"main": [link("Respond · deleg")]},
    })
    return {"name": DELEGATE_NAME, "nodes": nodes, "connections": connections,
            "settings": {"executionOrder": "v1"}}


# ─── DASH · Meetings: POST dash/calendar/schedule ───────────────────────────────────────────────
# Book, move and cancel meetings in the owner's Google Calendar (primary), and send their invites.
#   - It only ever changes meetings it booked itself (extendedProperties.private.claudeMeeting = "1").
#   - A clash with a timed event, or a time inside the owner's quiet hours, returns
#     needsConfirmation (with the clashes) until the call repeats with confirm: true.
#   - Guests (team names or email addresses) are kept on the event as pendingGuests; nobody is
#     emailed until op "send_invites", the calendar version of draft-only email.

MEETINGS_NAME = "DASH · Meetings"
MEETINGS_PATH = "dash/calendar/schedule"

MEETINGS_PREP = r"""
const ERR={BAD_REQUEST:400,LOCKED:423,INTERNAL:500};
function fail(code,message){return [{json:{go:false,status:ERR[code]||500,body:{ok:false,error:{code:code,message:message,source:'meetings'}}}}];}
const b=($('WH calendar/schedule').first().json.body)||{};
const srow=$('Settings · mtg').all().map(i=>i.json).find(j=>j&&j.key==='main');
let s=null; try{ s=srow?JSON.parse(srow.value_json):null; }catch(e){}
if(!s) return fail('INTERNAL','Settings row is missing');
if(s.locked) return fail('LOCKED','Dashboard is locked');
const tz=(typeof b.tz==='string'&&DateTime.now().setZone(b.tz).isValid)?b.tz:(s.timezone||'UTC');
const op=['create','move','cancel','send_invites'].indexOf(b.op)!==-1?b.op:null;
if(!op) return fail('BAD_REQUEST','op must be create, move, cancel or send_invites');
const CAL='https://www.googleapis.com/calendar/v3/calendars/primary';
const eventId=String(b.eventId||'').trim();
if(op!=='create'&&!/^[A-Za-z0-9_-]{5,1024}$/.test(eventId)) return fail('BAD_REQUEST','eventId is the meeting\'s id from schedule_meeting or get_calendar');
let start=null,end=null,minutes=null;
if(op==='create'||op==='move'){
  const raw=String(b.start||'').trim();
  start=/([zZ]|[+-]\d{2}:\d{2})$/.test(raw)?DateTime.fromISO(raw).setZone(tz):DateTime.fromISO(raw,{zone:tz});
  if(!start.isValid) return fail('BAD_REQUEST','start must be a date and time, like 2026-10-27T06:00 (owner\'s time zone)');
  if(start<DateTime.now().minus({minutes:5})) return fail('BAD_REQUEST','That time has already passed');
  if(start>DateTime.now().plus({days:370})) return fail('BAD_REQUEST','That is more than a year ahead');
  minutes=Math.round(Number(b.minutes)||30);
  if(minutes<5||minutes>480) return fail('BAD_REQUEST','minutes must be between 5 and 480');
  end=start.plus({minutes:minutes});
}
const str=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const title=str(b.title,200);
if(op==='create'&&!title) return fail('BAD_REQUEST','title is required');
const guests=[];
if(op==='create'&&Array.isArray(b.guests)){
  if(b.guests.length>10) return fail('BAD_REQUEST','Up to 10 guests');
  const team=$('Team · mtg').all().map(i=>i.json).filter(m=>m&&m.name&&!(m.active===false||m.active==='false'));
  for(const g of b.guests){
    const v=String(g||'').trim(); if(!v) continue;
    if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)){ guests.push({name:'',email:v.toLowerCase()}); continue; }
    const w=v.toLowerCase();
    let m=team.find(x=>String(x.name).toLowerCase()===w);
    if(!m){ const f=team.filter(x=>String(x.name).toLowerCase().split(' ')[0]===w); if(f.length===1) m=f[0]; }
    if(!m) return fail('BAD_REQUEST','"'+v+'" is not on the team list; give their email address instead. The team: '+team.map(x=>x.name).join(', '));
    if(!m.email) return fail('BAD_REQUEST',m.name+' has no email on the team list');
    guests.push({name:m.name,email:String(m.email).toLowerCase()});
  }
}
const q=s.quietHours||{};
const windowUrl=start?CAL+'/events?singleEvents=true&orderBy=startTime&maxResults=50&timeMin='+encodeURIComponent(start.toUTC().toISO())+'&timeMax='+encodeURIComponent(end.toUTC().toISO()):CAL;
return [{json:{go:true,op:op,tz:tz,CAL:CAL,eventId:eventId,eventUrl:op==='create'?CAL:CAL+'/events/'+encodeURIComponent(eventId),windowUrl:windowUrl,start:start?start.toISO():null,end:end?end.toISO():null,minutes:minutes,title:title,location:str(b.location,200),notes:str(b.notes,2000),meet:b.meet===true,guests:guests,confirm:b.confirm===true,notify:b.notify===true,quiet:{start:String(q.start||''),end:String(q.end||'')}}}];
"""

MEETINGS_PLAN = r"""
const ERR={BAD_REQUEST:400,NOT_FOUND:404,UPSTREAM_ERROR:502,NOT_CONNECTED:502};
function fail(code,message){return [{json:{go:false,status:ERR[code]||500,body:{ok:false,error:{code:code,message:message,source:code==='NOT_CONNECTED'?'google_calendar':'meetings'}}}}];}
function ok(data){return [{json:{go:false,status:200,body:{ok:true,data:data,meta:{fetchedAt:DateTime.now().toISO(),source:'meetings',nextCursor:null}}}}];}
function errMsg(j){ return String((j&&j.error&&(j.error.message||j.error.description))||(j&&j.error)||''); }
const P=$('Prep · mtg').first().json; const tz=P.tz;
const fmt=(iso)=>DateTime.fromISO(String(iso)).setZone(tz).toFormat('ccc d LLL HH:mm');
const ev=$('Get Event · mtg').first().json||{};
if(ev.error&&/401|403|invalid_grant|not connected|access token/i.test(errMsg(ev))) return fail('NOT_CONNECTED','Google Calendar is not connected');
const priv=((ev.extendedProperties||{}).private)||{};
if(P.op!=='create'){
  if(ev.error||!ev.id) return fail('NOT_FOUND','No meeting with that id in the calendar');
  if(ev.status==='cancelled') return fail('BAD_REQUEST','That meeting is already cancelled');
  if(priv.claudeMeeting!=='1') return fail('BAD_REQUEST','Only meetings booked through Claude can be changed here; change this one in Google Calendar');
}
let clashes=[]; let quiet=false;
if(P.op==='create'||P.op==='move'){
  const win=$('List Window · mtg').first().json||{};
  if(win.error) return fail('UPSTREAM_ERROR','Google Calendar: '+errMsg(win).slice(0,200));
  clashes=(win.items||[]).filter(e=>e&&e.id!==ev.id&&e.status!=='cancelled'&&e.transparency!=='transparent'&&e.start&&e.start.dateTime&&!(e.attendees||[]).some(a=>a.self&&a.responseStatus==='declined'))
    .map(e=>({title:e.summary||'(busy)',start:fmt(e.start.dateTime),end:fmt(e.end.dateTime)}));
  const hm=v=>{ const m=String(v||'').match(/^(\d{1,2}):(\d{2})$/); return m?Number(m[1])*60+Number(m[2]):null; };
  const qs=hm(P.quiet.start), qe=hm(P.quiet.end);
  if(qs!==null&&qe!==null&&qs!==qe){
    const inQ=dt=>{ const m=dt.hour*60+dt.minute; return qs>qe?(m>=qs||m<qe):(m>=qs&&m<qe); };
    const st=DateTime.fromISO(P.start).setZone(tz), en=DateTime.fromISO(P.end).setZone(tz).minus({minutes:1});
    quiet=inQ(st)||inQ(en);
  }
  if((clashes.length||quiet)&&!P.confirm){
    const why=[]; if(clashes.length) why.push('it clashes with '+clashes.map(c=>c.title+' ('+c.start+'–'+c.end.split(' ').pop()+')').join(', ')); if(quiet) why.push('it is inside quiet hours ('+P.quiet.start+'–'+P.quiet.end+')');
    return ok({needsConfirmation:true,when:fmt(P.start)+'–'+DateTime.fromISO(P.end).setZone(tz).toFormat('HH:mm'),clashes:clashes,quietHours:quiet?P.quiet.start+'–'+P.quiet.end:null,message:'Not booked yet: '+why.join(' and ')+'. Ask the owner; if they still want it, call again with confirm: true.'});
  }
}
const now=DateTime.now().toUTC().toISO();
let req=null;
if(P.op==='create'){
  const names=P.guests.map(g=>g.name||g.email);
  const desc=[P.notes,'Booked through Claude.'+(names.length?' Guests to invite: '+names.join(', ')+'.':'')].filter(Boolean).join(String.fromCharCode(10,10));
  const body={summary:P.title,description:desc,start:{dateTime:P.start,timeZone:tz},end:{dateTime:P.end,timeZone:tz},extendedProperties:{private:{claudeMeeting:'1',pendingGuests:JSON.stringify(P.guests),bookedAt:now}}};
  if(P.location) body.location=P.location;
  if(P.meet) body.conferenceData={createRequest:{requestId:'claude-'+Date.now().toString(36),conferenceSolutionKey:{type:'hangoutsMeet'}}};
  req={method:'POST',url:P.CAL+'/events?sendUpdates=none'+(P.meet?'&conferenceDataVersion=1':''),body:body};
} else if(P.op==='move'){
  req={method:'PATCH',url:P.CAL+'/events/'+encodeURIComponent(ev.id)+'?sendUpdates='+(P.notify?'all':'none'),body:{start:{dateTime:P.start,timeZone:tz},end:{dateTime:P.end,timeZone:tz}}};
} else if(P.op==='cancel'){
  req={method:'DELETE',url:P.CAL+'/events/'+encodeURIComponent(ev.id)+'?sendUpdates='+(P.notify?'all':'none'),body:null};
} else {
  let pending=[]; try{ pending=JSON.parse(priv.pendingGuests||'[]')||[]; }catch(e){}
  const have=new Set((ev.attendees||[]).map(a=>String(a.email||'').toLowerCase()));
  const add=pending.filter(g=>g&&g.email&&!have.has(g.email));
  if(!add.length) return fail('BAD_REQUEST','This meeting has no guests waiting for an invitation');
  const attendees=(ev.attendees||[]).concat(add.map(g=>Object.assign({email:g.email},g.name?{displayName:g.name}:{})));
  req={method:'PATCH',url:P.CAL+'/events/'+encodeURIComponent(ev.id)+'?sendUpdates=all',body:{attendees:attendees,extendedProperties:{private:Object.assign({},priv,{pendingGuests:'[]',invitedAt:now})}},invited:add.map(g=>g.name||g.email)};
}
return [{json:Object.assign({go:true,op:P.op,title:P.title||ev.summary||'',clashes:clashes,quiet:quiet},req)}];
"""

MEETINGS_REPLY = r"""
function errMsg(j){ return String((j&&j.error&&(j.error.message||j.error.description))||(j&&j.error)||''); }
const P=$('Prep · mtg').first().json; const W=$('Plan · mtg').first().json; const tz=P.tz;
const r=$('Write · mtg').first().json||{};
if(r.error) return [{json:{status:502,body:{ok:false,error:{code:'UPSTREAM_ERROR',message:'Google Calendar: '+errMsg(r).slice(0,200),source:'google_calendar'}}}}];
const fmt=(iso)=>iso?DateTime.fromISO(String(iso)).setZone(tz).toFormat('ccc d LLL HH:mm'):null;
let data;
if(P.op==='create'){
  const names=P.guests.map(g=>g.name||g.email);
  data={eventId:r.id,title:r.summary,start:fmt(P.start),end:fmt(P.end),link:r.htmlLink||null,meetLink:r.hangoutLink||null,guestsWaiting:names,invitesSent:false,bookedDespite:{clashes:W.clashes.length?W.clashes:undefined,quietHours:W.quiet||undefined},next:names.length?'Guests are not invited yet. When the owner says so, call send_invites with this eventId.':null};
} else if(P.op==='move'){
  data={eventId:r.id||P.eventId,title:W.title,start:fmt(P.start),end:fmt(P.end),guestsNotified:P.notify};
} else if(P.op==='cancel'){
  data={eventId:P.eventId,title:W.title,cancelled:true,guestsNotified:P.notify};
} else {
  data={eventId:P.eventId,title:W.title,invited:W.invited||[]};
}
return [{json:{status:200,body:{ok:true,data:data,meta:{fetchedAt:DateTime.now().toISO(),source:'meetings',nextCursor:null}}}}];
"""


def build_meetings(engine, tasks, blocks):
    by = lambda wf, name: next(n for n in wf["nodes"] if n["name"] == name)
    wh_t, settings_t, team_t = by(tasks, "WH tasks/create"), by(engine, "Settings · run"), by(engine, "Team · run")
    list_t, write_t = by(blocks, "List day"), by(blocks, "Create block")
    if_t, respond_t = by(tasks, "Valid? · write"), by(tasks, "Respond · write")

    def node(name, tmpl, pos, params=None, **extra):
        n = {"name": name, "type": tmpl["type"], "typeVersion": tmpl["typeVersion"], "position": pos,
             "parameters": json.loads(json.dumps(params if params is not None else tmpl["parameters"]))}
        if tmpl.get("credentials"):
            n["credentials"] = tmpl["credentials"]
        n.update(extra)
        return n

    def code(name, js, pos):
        return {"name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos,
                "parameters": {"jsCode": js.strip()}}

    def if_node(name, expr, pos):
        p = json.loads(json.dumps(if_t["parameters"]))
        p["conditions"]["conditions"][0]["leftValue"] = expr
        return node(name, if_t, pos, p)

    def get(url_expr):
        p = json.loads(json.dumps(list_t["parameters"]))
        p["url"] = url_expr
        p["sendQuery"] = False
        p.pop("queryParameters", None)
        return p

    write_params = json.loads(json.dumps(write_t["parameters"]))
    write_params.update(method="={{ $json.method }}", url="={{ $json.url }}",
                        jsonBody="={{ JSON.stringify($json.body || {}) }}")
    quiet = {"alwaysOutputData": True, "onError": "continueRegularOutput"}
    nodes = [
        node("WH calendar/schedule", wh_t, [0, 300], dict(wh_t["parameters"], path=MEETINGS_PATH), webhookId="dash-calendar-schedule"),
        node("Settings · mtg", settings_t, [200, 300], **quiet),
        node("Team · mtg", team_t, [400, 300], **quiet),
        code("Prep · mtg", MEETINGS_PREP, [600, 300]),
        if_node("Valid? · mtg", "={{ $json.go }}", [800, 300]),
        node("Get Event · mtg", list_t, [1000, 200], get("={{ $json.eventUrl }}"), onError="continueRegularOutput"),
        node("List Window · mtg", list_t, [1200, 200], get("={{ $('Prep · mtg').first().json.windowUrl }}"), onError="continueRegularOutput"),
        code("Plan · mtg", MEETINGS_PLAN, [1400, 200]),
        if_node("Go? · mtg", "={{ $json.go }}", [1600, 200]),
        node("Write · mtg", write_t, [1800, 100], write_params, onError="continueRegularOutput"),
        code("Reply · mtg", MEETINGS_REPLY, [2000, 100]),
        node("Respond · mtg", respond_t, [2200, 300]),
    ]
    link = lambda *names: [{"node": n, "type": "main", "index": 0} for n in names]
    connections = {
        "WH calendar/schedule": {"main": [link("Settings · mtg")]},
        "Settings · mtg": {"main": [link("Team · mtg")]},
        "Team · mtg": {"main": [link("Prep · mtg")]},
        "Prep · mtg": {"main": [link("Valid? · mtg")]},
        "Valid? · mtg": {"main": [link("Get Event · mtg"), link("Respond · mtg")]},
        "Get Event · mtg": {"main": [link("List Window · mtg")]},
        "List Window · mtg": {"main": [link("Plan · mtg")]},
        "Plan · mtg": {"main": [link("Go? · mtg")]},
        "Go? · mtg": {"main": [link("Write · mtg"), link("Respond · mtg")]},
        "Write · mtg": {"main": [link("Reply · mtg")]},
        "Reply · mtg": {"main": [link("Respond · mtg")]},
    }
    return {"name": MEETINGS_NAME, "nodes": nodes, "connections": connections,
            "settings": {"executionOrder": "v1"}}


# ─── DASH · Urgent: make room for an urgent call when a Priority 1 comes in ─────────────────────
#   POST dash/urgent/plan  {signalId?, force?}  finds the newest open Priority 1 without an urgent card,
#        looks at the next 60 minutes (Google and Outlook, through dash/calendar/events), and raises
#        ONE card (kind urgent_reschedule, answers do | dismiss): move the next meeting to the first
#        free slot of the same length and hold its time for the call. Every 2 minutes it runs by
#        itself, for P1s the engine marked as interrupting or that read like "call me" / "urgent".
#   POST dash/urgent/act   {id, decision}  carries out a "do" (move + book the call, then re-plan) or
#        a "dismiss". A card of another kind answers {passThrough: true}; the dashboard's proxy then
#        sends it to the engine's cards/act as usual.
#   Never moves a protected (locked) or all-day event. Google moves are made without emailing guests;
#   Outlook tells a meeting's attendees itself, and the card says so.

URGENT_NAME = "DASH · Urgent"
URGENT_PLAN_PATH = "dash/urgent/plan"
URGENT_ACT_PATH = "dash/urgent/act"

URGENT_PREP = r"""
const ok=(data)=>[{json:{go:false,status:200,body:{ok:true,data:data,meta:{fetchedAt:DateTime.now().toISO(),source:'urgent',nextCursor:null}}}}];
const fail=(status,code,message)=>[{json:{go:false,status:status,body:{ok:false,error:{code:code,message:message,source:'urgent'}}}}];
function rows(n){ try{ return $(n).all().map(i=>i.json).filter(r=>r&&r.id!==undefined&&r.id!==null); }catch(e){ return []; } }
const b=($('WH urgent/plan').first().json.body)||{};
const srow=$('Settings · urgent').all().map(i=>i.json).find(j=>j&&j.key==='main');
let s=null; try{ s=srow?JSON.parse(srow.value_json):null; }catch(e){}
if(!s) return fail(500,'INTERNAL','Settings row is missing');
if(s.locked) return fail(423,'LOCKED','Dashboard is locked');
const tz=s.timezone||'UTC'; const now=DateTime.now().setZone(tz);
const handled=new Set(rows('Cards · urgent').filter(c=>c.kind==='urgent_reschedule').map(c=>c.signal_id));
const tb=v=>v===true||v==='true';
const wantId=typeof b.signalId==='string'?b.signalId:'';
const callish=r=>tb(r.interrupt)||/\b(call|phone|ring me|urgent|asap|emergency|right away|immediately)\b/i.test(String(r.subject||'')+' '+String(r.reason||''));
const cands=rows('Signals · urgent').filter(r=>r.priority==='P1'&&!tb(r.done)&&!(r.owner_held===false||r.owner_held==='false')&&!handled.has(r.signal_id))
  .filter(r=>wantId?r.signal_id===wantId:true)
  .filter(r=>{ const d=DateTime.fromISO(String(r.received_at||r.processed_at||'')); return wantId||(d.isValid&&now.diff(d,'hours').hours<=6); })
  .filter(r=>b.force===true||wantId?true:callish(r))
  .sort((a,b2)=>String(b2.received_at||'').localeCompare(String(a.received_at||'')));
if(!cands.length) return ok({planned:0,reason:wantId?'That signal is not an open Priority 1, or already has an urgent card':'No new Priority 1 that needs a call slot'});
return [{json:{go:true,sig:cands[0],tz:tz,quiet:s.quietHours||{}}}];
"""

URGENT_CARD = r"""
const fail=(status,code,message)=>[{json:{go:false,status:status,body:{ok:false,error:{code:code,message:message,source:'urgent'}}}}];
const P=$('Plan · urgent').first().json; const tz=P.tz; const now=DateTime.now().setZone(tz); const sig=P.sig;
const cal=$('Calendar · urgent').first().json||{};
if(!cal.ok) return fail(502,(cal.error&&cal.error.code)||'UPSTREAM_ERROR','Calendar: '+String((cal.error&&cal.error.message)||'not readable'));
const OUTLOOK=__OUTLOOK__;
// every timed event is busy time; only the main Google Calendar's and the main Outlook's can be moved
// from here (an extra account's event id is "<key>~<id>", see ops/mailboxes)
const all=(cal.data.events||[]).filter(e=>e&&!e.allDay&&e.start&&e.end)
  .map(e=>Object.assign({},e,{S:DateTime.fromISO(e.start).setZone(tz),E:DateTime.fromISO(e.end).setZone(tz)}));
const movable=e=>String(e.id).indexOf('~')===-1&&(e.source==='google_calendar'||(OUTLOOK&&e.source==='outlook_calendar'));
const evs=all.filter(movable);
const hm=v=>{ const m=String(v||'').match(/^(\d{1,2}):(\d{2})$/); return m?Number(m[1])*60+Number(m[2]):null; };
let dayStart=hm(P.quiet.end), dayEnd=hm(P.quiet.start);
if(dayStart===null||dayEnd===null||dayStart>=dayEnd){ dayStart=540; dayEnd=1080; }
const up15=t=>{ const x=t.set({second:0,millisecond:0}); return x.minute%15?x.plus({minutes:15-x.minute%15}):x; };
const hh=t=>t.toFormat('HH:mm'); const day=t=>t.hasSame(now,'day')?'today':t.toFormat('ccc d LLL');
const target=evs.filter(e=>e.S>=now.minus({minutes:2})&&e.S<=now.plus({minutes:60})&&!e.protected&&!/urgent call/i.test(e.title||'')).sort((a,b)=>a.S-b.S)[0]||null;
const callStart=target?target.S:up15(now.plus({minutes:5}));
const callMin=target?Math.min(30,Math.max(15,Math.round(target.E.diff(target.S,'minutes').minutes))):30;
const callEnd=callStart.plus({minutes:callMin});
let moveTo=null;
if(target){
  const dur=Math.round(target.E.diff(target.S,'minutes').minutes);
  const busy=all.filter(e=>e.id!==target.id).map(e=>[e.S,e.E]).concat([[callStart,callEnd]]);
  let t=up15(DateTime.max(callEnd,now));
  for(let i=0;i<96*3&&!moveTo;i++){
    const end=t.plus({minutes:dur}); const m=t.hour*60+t.minute; const em=end.hour*60+end.minute;
    if(m>=dayStart&&end.hasSame(t,'day')&&em<=dayEnd&&!busy.some(([a,c])=>t<c&&end>a)) moveTo={S:t,E:end};
    t=t.plus({minutes:15});
  }
}
const who=sig.from_name||sig.from_email||'someone'; const subj=String(sig.subject||'').slice(0,90);
const src=target?target.source:(evs.some(e=>e.source==='outlook_calendar')&&OUTLOOK?'outlook_calendar':'google_calendar');
const calId=target&&target.source==='google_calendar'?(target.calendarId||'primary'):'primary';
const notice=target&&target.attendees>0?(target.source==='outlook_calendar'?' Outlook will tell its attendees the new time.':' Its guests are not emailed.'):'';
let preview;
if(target&&moveTo) preview='Priority 1 from '+who+': "'+subj+'". Move "'+target.title+'" ('+hh(target.S)+'–'+hh(target.E)+') to '+day(moveTo.S)+' '+hh(moveTo.S)+'–'+hh(moveTo.E)+', and hold '+hh(callStart)+'–'+hh(callEnd)+' for the urgent call?'+notice;
else if(target) preview='Priority 1 from '+who+': "'+subj+'". There is no free slot for "'+target.title+'" before the end of the working day after tomorrow; hold '+hh(callStart)+'–'+hh(callEnd)+' for the call over it anyway?';
else preview='Priority 1 from '+who+': "'+subj+'". Nothing is booked in the next hour; hold '+hh(callStart)+'–'+hh(callEnd)+' for the urgent call?';
const fixed=all.filter(e=>!movable(e)&&e.S<callEnd&&e.E>callStart)[0];
if(fixed) preview+=' "'+fixed.title+'" ('+(fixed.calendarName||'another calendar')+') overlaps the call and stays where it is; move it yourself if needed.';
const callTitle='Urgent call: '+who+(subj?' · '+subj:'');
const payload={options:['do','dismiss'],urgent:true,tz:tz,signalId:sig.signal_id,from:who,subject:subj,
  call:{title:callTitle.slice(0,180),start:callStart.toISO(),end:callEnd.toISO(),source:src,calendarId:calId},
  move:(target&&moveTo)?{source:target.source,eventId:target.id,calendarId:target.calendarId||'primary',title:target.title,attendees:target.attendees||0,fromStart:target.S.toISO(),fromEnd:target.E.toISO(),toStart:moveTo.S.toISO(),toEnd:moveTo.E.toISO()}:null,
  reason:sig.reason||''};
const row={kind:'urgent_reschedule',signal_id:sig.signal_id,title:('Urgent: make room for '+who).slice(0,160),preview:preview.slice(0,600),payload_json:JSON.stringify(payload),status:'pending',created_at:now.toISO()};
return [{json:{go:true,row:row,payload:payload,preview:preview}}];
"""

URGENT_PLAN_REPLY = r"""
const C=$('Card · urgent').first().json; const ins=$input.first().json||{};
return [{json:{status:200,body:{ok:true,data:{planned:1,cardId:ins.id||null,title:C.row.title,question:C.preview,answers:['do','dismiss'],signalId:C.payload.signalId},meta:{fetchedAt:DateTime.now().toISO(),source:'urgent',nextCursor:null}}}}];
"""

URGENT_ACT_PREP = r"""
const fail=(status,code,message)=>[{json:{go:false,status:status,body:{ok:false,error:{code:code,message:message,source:'urgent'}}}}];
const b=($('WH urgent/act').first().json.body)||{};
const card=$('Card · uact').all().map(i=>i.json).find(r=>r&&String(r.id)===String(b.id));
if(!card||card.kind!=='urgent_reschedule') return [{json:{go:false,status:200,body:{ok:true,data:{passThrough:true}}}}];
const d=String(b.decision||'');
if(['do','dismiss','undo'].indexOf(d)===-1) return fail(400,'BAD_REQUEST','decision must be one of: do, dismiss');
if(d==='undo'&&!(card.status==='decided'&&card.decision==='do')) return fail(400,'BAD_REQUEST','Only an urgent card that was carried out can be undone');
if(d!=='undo'&&card.status!=='pending') return fail(400,'BAD_REQUEST','This card was already decided ('+(card.decision||card.status)+')');
let pl={}; try{ pl=JSON.parse(card.payload_json||'{}'); }catch(e){}
const upd={cardId:card.id,status:'decided',decision:d,reason:String(b.reason||'').slice(0,200),body:'',decided_at:DateTime.now().toISO()};
const utc=v=>DateTime.fromISO(v).toUTC().toFormat("yyyy-LL-dd'T'HH:mm:ss");
const G='https://www.googleapis.com/calendar/v3/calendars/';
const GR='https://graph.microsoft.com/v1.0/me/events/';
let move=null, call=null;
if(d==='undo'){
  let done={}; try{ done=JSON.parse(card.body||'{}'); }catch(e){}
  const m=pl.move;
  if(m) move=m.source==='outlook_calendar'
    ?{google:false,method:'PATCH',url:GR+encodeURIComponent(m.eventId),body:{start:{dateTime:utc(m.fromStart),timeZone:'UTC'},end:{dateTime:utc(m.fromEnd),timeZone:'UTC'}}}
    :{google:true,method:'PATCH',url:G+encodeURIComponent(m.calendarId||'primary')+'/events/'+encodeURIComponent(m.eventId)+'?sendUpdates=none',body:{start:{dateTime:m.fromStart},end:{dateTime:m.fromEnd}}};
  const c=pl.call||{};
  if(done.callId) call=c.source==='outlook_calendar'
    ?{google:false,method:'DELETE',url:GR+encodeURIComponent(done.callId),body:{}}
    :{google:true,method:'DELETE',url:G+encodeURIComponent(c.calendarId||'primary')+'/events/'+encodeURIComponent(done.callId)+'?sendUpdates=none',body:{}};
  upd.decision='undone'; upd.body=card.body||'';
}
if(d==='do'){
  const m=pl.move;
  if(m) move=m.source==='outlook_calendar'
    ?{google:false,method:'PATCH',url:'https://graph.microsoft.com/v1.0/me/events/'+encodeURIComponent(m.eventId),body:{start:{dateTime:utc(m.toStart),timeZone:'UTC'},end:{dateTime:utc(m.toEnd),timeZone:'UTC'}}}
    :{google:true,method:'PATCH',url:G+encodeURIComponent(m.calendarId||'primary')+'/events/'+encodeURIComponent(m.eventId)+'?sendUpdates=none',body:{start:{dateTime:m.toStart},end:{dateTime:m.toEnd}}};
  const c=pl.call||{}; const desc='Held for an urgent Priority 1 from '+(pl.from||'')+(pl.subject?' ("'+pl.subject+'")':'')+'. Booked through Claude.';
  call=c.source==='outlook_calendar'
    ?{google:false,method:'POST',url:'https://graph.microsoft.com/v1.0/me/events',body:{subject:c.title,body:{contentType:'text',content:desc},start:{dateTime:utc(c.start),timeZone:'UTC'},end:{dateTime:utc(c.end),timeZone:'UTC'},showAs:'busy'}}
    :{google:true,method:'POST',url:G+encodeURIComponent(c.calendarId||'primary')+'/events?sendUpdates=none',body:{summary:c.title,description:desc,start:{dateTime:c.start},end:{dateTime:c.end},extendedProperties:{private:{claudeMeeting:'1',urgentCall:'1'}}}};
}
return [{json:{go:true,decision:d,dismiss:d==='dismiss',hasMove:!!move,hasCall:!!call,move:move,call:call,upd:upd,pl:pl}}];
"""

URGENT_RESULT = r"""
function ex(n){ try{ return $(n).isExecuted; }catch(e){ return false; } }
const P=$('Prep · uact').first().json; const upd=Object.assign({},P.upd);
if(P.decision==='do'){
  const r=ex('Google Call · uact')?$('Google Call · uact').first().json:(ex('Outlook Call · uact')?$('Outlook Call · uact').first().json:{});
  upd.body=JSON.stringify({callId:(r&&r.id)||null});
}
return [{json:{upd:upd}}];
"""

URGENT_CHECK = r"""
const r=$input.first().json||{};
if(r.error){ const m=String(r.error.message||r.error.description||r.error).slice(0,200); return [{json:{go:false,status:502,body:{ok:false,error:{code:'UPSTREAM_ERROR',message:'__WHAT__: '+m,source:'calendar'}}}}]; }
return [{json:{go:true}}];
"""

URGENT_ACT_REPLY = r"""
const P=$('Prep · uact').first().json; const pl=P.pl||{}; const tz=pl.tz||'UTC';
const f=v=>v?DateTime.fromISO(v).setZone(tz).toFormat('ccc d LLL HH:mm'):null;
if(P.decision==='undo') return [{json:{status:200,body:{ok:true,data:{cardId:P.upd.cardId,decision:'undo',movedBack:pl.move?{title:pl.move.title,to:f(pl.move.fromStart)}:null,callRemoved:P.hasCall,replanned:true},meta:{fetchedAt:DateTime.now().toISO(),source:'urgent',nextCursor:null}}}}];
const data=P.dismiss?{cardId:P.upd.cardId,decision:'dismiss'}:{cardId:P.upd.cardId,decision:'do',
  moved:pl.move?{title:pl.move.title,from:f(pl.move.fromStart),to:f(pl.move.toStart)}:null,
  call:{title:(pl.call||{}).title,start:f((pl.call||{}).start),end:f((pl.call||{}).end)},
  replanned:true};
return [{json:{status:200,body:{ok:true,data:data,meta:{fetchedAt:DateTime.now().toISO(),source:'urgent',nextCursor:null}}}}];
"""


def build_urgent(engine, tasks, api, blocks, outlook):
    by = lambda wf, name: next(n for n in wf["nodes"] if n["name"] == name)
    wh_t, settings_t, team_t = by(tasks, "WH tasks/create"), by(engine, "Settings · run"), by(engine, "Team · run")
    ins_card_t, save_card_t = by(engine, "Insert Cards"), by(api, "Save Card")
    gcal_t, if_t, respond_t = by(blocks, "Create block"), by(tasks, "Valid? · write"), by(tasks, "Respond · write")
    upsert_t = by(engine, "Upsert Signals")
    graph_t = by(outlook, "Graph · profile") if outlook else None
    signals_table = upsert_t["parameters"]["dataTableId"]
    cards_table = ins_card_t["parameters"]["dataTableId"]
    dash_key = wh_t["credentials"]

    def node(name, tmpl, pos, params=None, **extra):
        n = {"name": name, "type": tmpl["type"], "typeVersion": tmpl["typeVersion"], "position": pos,
             "parameters": json.loads(json.dumps(params if params is not None else tmpl["parameters"]))}
        if tmpl.get("credentials"):
            n["credentials"] = tmpl["credentials"]
        n.update(extra)
        return n

    def code(name, js, pos):
        return {"name": name, "type": "n8n-nodes-base.code", "typeVersion": 2, "position": pos,
                "parameters": {"jsCode": js.strip()}}

    def if_node(name, expr, pos):
        p = json.loads(json.dumps(if_t["parameters"]))
        p["conditions"]["conditions"][0]["leftValue"] = expr
        return node(name, if_t, pos, p)

    def table_all(table):
        p = json.loads(json.dumps(team_t["parameters"]))
        p["dataTableId"] = table
        return p

    def local_call(name, path, body_expr, pos):
        return {"name": name, "type": "n8n-nodes-base.httpRequest", "typeVersion": 4.2, "position": pos,
                "parameters": {"method": "POST", "url": f"http://localhost:5678/webhook/{path}",
                               "authentication": "genericCredentialType", "genericAuthType": "httpHeaderAuth",
                               "sendBody": True, "specifyBody": "json", "jsonBody": body_expr,
                               "options": {"timeout": 60000, "response": {"response": {"neverError": True}}}},
                "credentials": dash_key, "onError": "continueRegularOutput"}

    def cal_write(name, tmpl, which, pos):
        p = json.loads(json.dumps(tmpl["parameters"]))
        ref = f"$('Prep · uact').first().json.{which}"
        p.update(method="={{ " + ref + ".method }}", url="={{ " + ref + ".url }}", sendBody=True,
                 specifyBody="json", jsonBody="={{ JSON.stringify(" + ref + ".body) }}")
        p.pop("sendQuery", None); p.pop("queryParameters", None)
        p.setdefault("options", {})
        return node(name, tmpl, pos, p, onError="continueRegularOutput")

    quiet = {"alwaysOutputData": True, "onError": "continueRegularOutput"}
    save_params = json.loads(json.dumps(save_card_t["parameters"]))
    save_params["filters"]["conditions"][0]["keyValue"] = "={{ $('Prep · uact').first().json.upd.cardId }}"
    save_params["columns"]["value"] = {k: "={{ $('Result · uact').first().json.upd." + k + " }}"
                                       for k in ("status", "decision", "reason", "body", "decided_at")}
    ins_params = json.loads(json.dumps(ins_card_t["parameters"]))
    ins_params["columns"]["value"] = {k: "={{ $('Card · urgent').first().json.row." + k + " }}"
                                      for k in ins_params["columns"]["value"].keys()}
    card_lookup = json.loads(json.dumps(settings_t["parameters"]))
    card_lookup.update(dataTableId=cards_table, returnAll=True)
    card_lookup.pop("limit", None)
    card_lookup["filters"]["conditions"][0].update(keyName="id", keyValue="={{ ($('WH urgent/act').first().json.body||{}).id }}")

    nodes = [
        # plan
        node("WH urgent/plan", wh_t, [0, 0], dict(wh_t["parameters"], path=URGENT_PLAN_PATH), webhookId="dash-urgent-plan"),
        {"name": "Every 2 min · urgent", "type": "n8n-nodes-base.scheduleTrigger", "typeVersion": 1.2, "position": [0, -200],
         "parameters": {"rule": {"interval": [{"field": "minutes", "minutesInterval": 2}]}}},
        local_call("Self · urgent", URGENT_PLAN_PATH, "={{ JSON.stringify({}) }}", [200, -200]),
        node("Settings · urgent", settings_t, [200, 0], **quiet),
        node("Signals · urgent", team_t, [400, 0], table_all(signals_table), **quiet),
        node("Cards · urgent", team_t, [600, 0], table_all(cards_table), **quiet),
        code("Plan · urgent", URGENT_PREP, [800, 0]),
        if_node("Found? · urgent", "={{ $json.go }}", [1000, 0]),
        local_call("Calendar · urgent", "dash/calendar/events",
                   "={{ JSON.stringify({ range: '3days', tz: $json.tz, focus: 'everything' }) }}", [1200, -100]),
        code("Card · urgent", URGENT_CARD.replace("__OUTLOOK__", "true" if graph_t else "false"), [1400, -100]),
        if_node("Card? · urgent", "={{ $json.go }}", [1600, -100]),
        node("Insert Card · urgent", ins_card_t, [1800, -200], ins_params),
        code("Reply · urgent", URGENT_PLAN_REPLY, [2000, -200]),
        node("Respond · urgent", respond_t, [2200, 0]),
        # act
        node("WH urgent/act", wh_t, [0, 500], dict(wh_t["parameters"], path=URGENT_ACT_PATH), webhookId="dash-urgent-act"),
        node("Card · uact", settings_t, [200, 500], card_lookup, **quiet),
        code("Prep · uact", URGENT_ACT_PREP, [400, 500]),
        if_node("Go? · uact", "={{ $json.go }}", [600, 500]),
        if_node("Dismiss? · uact", "={{ $json.dismiss }}", [800, 500]),
        if_node("Move? · uact", "={{ $('Prep · uact').first().json.hasMove }}", [1000, 600]),
        if_node("Google move? · uact", "={{ $('Prep · uact').first().json.move.google }}", [1200, 500]),
        cal_write("Google Move · uact", gcal_t, "move", [1400, 400]),
        code("Moved? · uact", URGENT_CHECK.replace("__WHAT__", "The meeting was not moved"), [1600, 500]),
        if_node("Move ok? · uact", "={{ $json.go }}", [1800, 500]),
        if_node("Google call? · uact", "={{ $('Prep · uact').first().json.call.google }}", [2000, 600]),
        cal_write("Google Call · uact", gcal_t, "call", [2200, 500]),
        code("Called? · uact", URGENT_CHECK.replace("__WHAT__", "The call was not booked"), [2400, 600]),
        if_node("Call ok? · uact", "={{ $json.go }}", [2600, 600]),
        if_node("Call? · uact", "={{ $('Prep · uact').first().json.hasCall }}", [1900, 700]),
        code("Result · uact", URGENT_RESULT, [2700, 500]),
        node("Save Card · uact", save_card_t, [2800, 500], save_params),
        local_call("Replan · uact", "dash/priorities/replan", "={{ JSON.stringify({}) }}", [3000, 500]),
        code("Reply · uact", URGENT_ACT_REPLY, [3200, 500]),
        node("Respond · uact", respond_t, [3400, 500]),
    ]
    link = lambda *names: [{"node": n, "type": "main", "index": 0} for n in names]
    connections = {
        "Every 2 min · urgent": {"main": [link("Self · urgent")]},
        "WH urgent/plan": {"main": [link("Settings · urgent")]},
        "Settings · urgent": {"main": [link("Signals · urgent")]},
        "Signals · urgent": {"main": [link("Cards · urgent")]},
        "Cards · urgent": {"main": [link("Plan · urgent")]},
        "Plan · urgent": {"main": [link("Found? · urgent")]},
        "Found? · urgent": {"main": [link("Calendar · urgent"), link("Respond · urgent")]},
        "Calendar · urgent": {"main": [link("Card · urgent")]},
        "Card · urgent": {"main": [link("Card? · urgent")]},
        "Card? · urgent": {"main": [link("Insert Card · urgent"), link("Respond · urgent")]},
        "Insert Card · urgent": {"main": [link("Reply · urgent")]},
        "Reply · urgent": {"main": [link("Respond · urgent")]},
        "WH urgent/act": {"main": [link("Card · uact")]},
        "Card · uact": {"main": [link("Prep · uact")]},
        "Prep · uact": {"main": [link("Go? · uact")]},
        "Go? · uact": {"main": [link("Dismiss? · uact"), link("Respond · uact")]},
        "Dismiss? · uact": {"main": [link("Result · uact"), link("Move? · uact")]},
        "Move? · uact": {"main": [link("Google move? · uact"), link("Call? · uact")]},
        "Google Move · uact": {"main": [link("Moved? · uact")]},
        "Moved? · uact": {"main": [link("Move ok? · uact")]},
        "Move ok? · uact": {"main": [link("Call? · uact"), link("Respond · uact")]},
        "Call? · uact": {"main": [link("Google call? · uact"), link("Result · uact")]},
        "Google Call · uact": {"main": [link("Called? · uact")]},
        "Called? · uact": {"main": [link("Call ok? · uact")]},
        "Call ok? · uact": {"main": [link("Result · uact"), link("Respond · uact")]},
        "Result · uact": {"main": [link("Save Card · uact")]},
        "Save Card · uact": {"main": [link("Replan · uact")]},
        "Replan · uact": {"main": [link("Reply · uact")]},
        "Reply · uact": {"main": [link("Respond · uact")]},
    }
    if graph_t:
        nodes += [cal_write("Outlook Move · uact", graph_t, "move", [1400, 600]),
                  cal_write("Outlook Call · uact", graph_t, "call", [2200, 700])]
        connections["Google move? · uact"] = {"main": [link("Google Move · uact"), link("Outlook Move · uact")]}
        connections["Outlook Move · uact"] = {"main": [link("Moved? · uact")]}
        connections["Google call? · uact"] = {"main": [link("Google Call · uact"), link("Outlook Call · uact")]}
        connections["Outlook Call · uact"] = {"main": [link("Called? · uact")]}
    else:
        connections["Google move? · uact"] = {"main": [link("Google Move · uact"), link("Google Move · uact")]}
        connections["Google call? · uact"] = {"main": [link("Google Call · uact"), link("Google Call · uact")]}
    return {"name": URGENT_NAME, "nodes": nodes, "connections": connections,
            "settings": {"executionOrder": "v1"}}


def install(n8n, wf):
    existing = n8n.workflow(wf["name"])
    if existing:
        if existing.get("active"):
            n8n.call("POST", f"/workflows/{existing['id']}/deactivate")
        n8n.call("PUT", f"/workflows/{existing['id']}", wf)
        wid = existing["id"]
    else:
        wid = n8n.call("POST", "/workflows", wf)["id"]
    n8n.call("POST", f"/workflows/{wid}/activate")
    return wid


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--n8n", required=True, help="https://n8n.<client>.example.com")
    ap.add_argument("--secrets", help="a secrets.env with N8N_API_KEY (or set N8N_API_KEY)")
    ap.add_argument("--dry-run", action="store_true", help="print the workflow instead of installing it")
    a = ap.parse_args()
    import os
    key = os.environ.get("N8N_API_KEY") or (read_env(a.secrets).get("N8N_API_KEY") if a.secrets else None)
    if not key:
        sys.exit("no N8N_API_KEY: pass --secrets or set the variable")
    n8n = N8n(a.n8n, key)
    engine, tasks = n8n.workflow("DASH · util · engine run"), n8n.workflow("DASH · Tasks")
    api, blocks = n8n.workflow("DASH · Engine API"), n8n.workflow("DASH · Agent blocks")
    if not engine or not tasks or not api:
        sys.exit("the engine workflows are missing on this n8n; install the dashboard workflows first")
    workflows = [(build(engine, tasks), PATH), (build_delegate(engine, tasks, api), DELEGATE_PATH)]
    if blocks:
        workflows.append((build_meetings(engine, tasks, blocks), MEETINGS_PATH))
        outlook = n8n.workflow("DASH · util · outlook")
        workflows.append((build_urgent(engine, tasks, api, blocks, outlook), URGENT_PLAN_PATH + " + " + URGENT_ACT_PATH))
    else:
        print("DASH · Agent blocks is missing (the OpenClaw priorities install adds it), so DASH · Meetings and DASH · Urgent are skipped")
    if a.dry_run:
        print(json.dumps([wf for wf, _ in workflows], indent=2)); return
    for wf, path in workflows:
        wid = install(n8n, wf)
        print(f"{wf['name']} ({wid}) installed and active: POST {a.n8n.rstrip('/')}/webhook/{path}")


if __name__ == "__main__":
    main()
