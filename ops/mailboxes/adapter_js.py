"""
JavaScript for the Google mailbox adapter ("DASH · mailbox template · Google"): one Google account's Gmail
and Calendar, answering the same ops, in the same shapes, as "DASH · util · outlook" (see install_mailboxes.py).

Mail comes back in Gmail's own format with provider "outlook" (the workflows that read it treat anything
from the mailboxes dispatcher as the second mailbox) and mailboxProvider "gmail"; webLink opens the
message in that account.
"""

HELPERS = r"""
function err(j){const e=j&&j.error;if(!e)return null;return String(e.message||e.description||e).slice(0,300);}
function link(me,thread){return 'https://mail.google.com/mail/u/?authuser='+encodeURIComponent(me||'')+'#all/'+encodeURIComponent(thread||'');}
function asMail(m,me){return Object.assign({},m,{provider:'outlook',mailboxProvider:'gmail',webLink:link(me,m.threadId||m.id)});}
"""

PREP = r"""
const j=$input.first().json||{}; const ops=["profile","events","createEvent","deleteEvent","listInbox","draft","search","replies"];
const tz=typeof j.tz==='string'&&DateTime.now().setZone(j.tz).isValid?j.tz:'UTC';
const days=Math.max(1,Math.min(90,Number(j.sinceDays)||1));
const top=Math.max(1,Math.min(100,Number(j.max)||50));
const qs=o=>Object.keys(o).filter(k=>o[k]!==undefined&&o[k]!==null&&o[k]!=='').map(k=>encodeURIComponent(k)+'='+encodeURIComponent(String(o[k]))).join('&');
const G='https://gmail.googleapis.com/gmail/v1/users/me/', C='https://www.googleapis.com/calendar/v3/calendars/primary/events';
// like the Outlook adapter: the owner's own mail and the promotions/social tabs are left out
const inboxQ='in:inbox newer_than:'+days+'d -from:me'+(j.includeOther?'':' -category:promotions -category:social');
const words=String(j.q||'').replace(/["\\]/g,' ').trim();
return [{json:Object.assign({},j,{tz:tz,opIndex:ops.indexOf(j.op),me:String(j.mailboxEmail||'').toLowerCase(),
  profileUrl:G+'profile',
  listUrl:G+'messages?'+qs({q:inboxQ,maxResults:top}),
  eventsUrl:C+'?'+qs({timeMin:j.timeMin,timeMax:j.timeMax,singleEvents:'true',orderBy:'startTime',maxResults:500}),
  threadsUrl:G+'threads?'+qs({q:words||'in:anywhere',maxResults:Math.min(top,25)}),
  eventSearchUrl:C+'?'+qs({q:String(j.eventQ||j.q||'').trim(),timeMin:j.timeMin,singleEvents:'true',maxResults:Math.min(top,25)}),
  sentUrl:G+'messages?'+qs({q:'in:sent newer_than:30d',maxResults:300}),
  inbox14Url:G+'messages?'+qs({q:'in:inbox newer_than:14d -from:me',maxResults:200}),
  msgUrl:j.replyToId?G+'messages/'+encodeURIComponent(j.replyToId)+'?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Reply-To':G+'profile',
  deleteUrl:C+'/'+encodeURIComponent(String(j.eventId||''))})}];
"""

SHAPE_PROFILE = HELPERS + r"""
const j=$input.first().json||{}; const m=err(j);
if(m||!j.emailAddress) return [{json:{connected:false,error:{message:m||'Gmail is not connected'}}}];
return [{json:{connected:true,emailAddress:String(j.emailAddress).toLowerCase(),displayName:null}}];
"""

SHAPE_EVENTS = HELPERS + r"""
const j=$input.first().json||{}; const m=err(j);
if(m||!Array.isArray(j.items)) return [{json:{connected:false,items:[],error:{message:m||'Google Calendar did not answer'}}}];
const meet=e=>e.hangoutLink||(((e.conferenceData||{}).entryPoints||[]).map(x=>x.uri).find(Boolean))||null;
const items=j.items.filter(e=>e&&e.id).map(e=>({id:e.id,provider:'google',status:e.status||'confirmed',summary:e.summary||'',
  start:e.start||null,end:e.end||null,location:e.location||null,hangoutLink:meet(e),
  attendees:(e.attendees||[]).map(a=>({email:a.email,displayName:a.displayName,responseStatus:a.responseStatus})),
  organizer:{email:(e.organizer||{}).email,self:!!(e.organizer||{}).self},
  transparency:e.transparency||'opaque',categories:[],htmlLink:e.htmlLink||null}));
return [{json:{connected:true,items:items,more:!!j.nextPageToken}}];
"""

# createEvent gets a Microsoft Graph event (that is what the callers build for Outlook); Google wants its own
BUILD_CREATE = r"""
const p=$('Prep').first().json; const g=p.event||{}; const tz=p.tz;
const t=(x,allDay)=>{ x=x||{}; if(allDay) return {date:String(x.dateTime||'').slice(0,10)};
  const d=DateTime.fromISO(String(x.dateTime||''),{zone:x.timeZone||'UTC'}); return {dateTime:d.toISO(),timeZone:tz}; };
const ev={summary:g.subject||'(No title)',description:String((g.body||{}).content||''),start:t(g.start,g.isAllDay),end:t(g.end,g.isAllDay),
  transparency:g.showAs==='free'?'transparent':'opaque'};
if(g.location&&g.location.displayName) ev.location=String(g.location.displayName);
if(Array.isArray(g.attendees)) ev.attendees=g.attendees.map(a=>({email:(a.emailAddress||{}).address})).filter(a=>a.email);
return [{json:{event:ev}}];
"""

SHAPE_CREATE = HELPERS + r"""
const j=$input.first().json||{}; const m=err(j);
if(m||!j.id) return [{json:{connected:true,ok:false,error:{message:m||'Google Calendar did not create the event'}}}];
return [{json:{connected:true,ok:true,id:j.id,htmlLink:j.htmlLink||null}}];
"""

SHAPE_DELETE = HELPERS + r"""
const j=$input.first().json||{}; const m=err(j);
return [{json:{connected:true,ok:!m,error:m?{message:m}:null}}];
"""

SPLIT_INBOX = HELPERS + r"""
const j=$input.first().json||{}; const ids=(j.messages||[]).map(m=>m&&m.id).filter(Boolean);
// nothing to fetch: one placeholder, so the next step runs once (on the profile) and is ignored
if(err(j)||!ids.length) return [{json:{placeholder:true,listError:err(j)}}];
return ids.map(id=>({json:{id:id,url:'https://gmail.googleapis.com/gmail/v1/users/me/messages/'+id+'?format=full'}}));
"""

SHAPE_INBOX = HELPERS + r"""
const p=$('Prep').first().json; const first=$('Split · inbox').first().json||{};
if(first.listError) return [{json:{connected:false,owner:null,messages:[],error:{message:first.listError}}}];
const got=$input.all().map(i=>i.json||{});
if(first.placeholder){ const m=err(got[0]); if(m) return [{json:{connected:false,owner:null,messages:[],error:{message:m}}}];
  return [{json:{connected:true,owner:String((got[0]||{}).emailAddress||p.me).toLowerCase(),messages:[]}}]; }
const msgs=got.filter(m=>m&&m.id&&m.payload&&!m.error).map(m=>asMail(m,p.me));
return [{json:{connected:true,owner:p.me,messages:msgs}}];
"""

BUILD_DRAFT = HELPERS + r"""
const p=$('Prep').first().json; const j=$input.first().json||{}; const m=err(j);
if(m) return [{json:{go:false,connected:!/401|invalid_grant|unauthor|token/i.test(m),error:{message:m}}}];
const hs={}; ((j.payload||{}).headers||[]).forEach(h=>{hs[String(h.name).toLowerCase()]=h.value;});
const clean=v=>String(v||'').replace(/[\r\n]+/g,' ').trim();
const reply=!!p.replyToId;
const to=clean(p.to||(reply?(hs['reply-to']||hs.from):''));
if(!to) return [{json:{go:false,connected:true,error:{message:'There is no address to write to'}}}];
let subj=clean(reply?(hs.subject||''):(p.subject||'')); if(reply&&!/^re:/i.test(subj)) subj='Re: '+subj;
const enc=/[^\x00-\x7F]/.test(subj)?'=?UTF-8?B?'+Buffer.from(subj,'utf8').toString('base64')+'?=':subj;
const mid=clean(hs['message-id']); const refs=(clean(hs.references)+' '+mid).trim();
const L=['To: '+to,'Subject: '+enc];
if(reply&&mid) L.push('In-Reply-To: '+mid);
if(reply&&refs) L.push('References: '+refs);
L.push('MIME-Version: 1.0','Content-Type: text/plain; charset="UTF-8"','Content-Transfer-Encoding: base64');
const b=(Buffer.from(String(p.body||''),'utf8').toString('base64').match(/.{1,76}/g)||['']).join('\r\n');
const raw=Buffer.from(L.join('\r\n')+'\r\n\r\n'+b,'utf8').toString('base64').replace(/[+]/g,'-').replace(/[/]/g,'_').replace(/=+$/,'');
// a draft only: nothing here ever sends
return [{json:{go:true,draft:{message:reply&&j.threadId?{threadId:j.threadId,raw:raw}:{raw:raw}}}}];
"""

SHAPE_DRAFT = HELPERS + r"""
const p=$('Prep').first().json; const b=$('Build · draft').first().json||{};
if(!b.go) return [{json:{connected:b.connected!==false,ok:false,error:b.error}}];
const j=$input.first().json||{}; const m=err(j);
if(m||!j.id) return [{json:{connected:!(m&&/401|invalid_grant|unauthor|token/i.test(m)),ok:false,error:{message:m||'Gmail did not save the draft'}}}];
return [{json:{connected:true,ok:true,id:j.id,webLink:link(p.me,(j.message||{}).threadId)}}];
"""

SPLIT_SEARCH = HELPERS + r"""
const j=$input.first().json||{}; const ids=(j.threads||[]).map(t=>t&&t.id).filter(Boolean);
if(err(j)||!ids.length) return [{json:{placeholder:true,listError:err(j)}}];
return ids.map(id=>({json:{id:id,url:'https://gmail.googleapis.com/gmail/v1/users/me/threads/'+id+'?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject'}}));
"""

SHAPE_SEARCH = HELPERS + r"""
const p=$('Prep').first().json; const first=$('Split · search').first().json||{}; const ev=$input.first().json||{};
const th=first.placeholder?[]:$('G · thread').all().map(i=>i.json||{});
const me=first.listError||null; const ee=err(ev);
const threads=th.filter(t=>t&&t.id&&!t.error).map(t=>{ const ms=t.messages||[]; const m=ms[ms.length-1]||{};
  return {id:t.id,snippet:m.snippet||'',message:asMail(m,p.me)}; });
const items=(ev.items||[]).map(e=>({id:e.id,provider:'google',summary:e.summary||'',start:e.start||{},end:e.end||{},location:e.location||null,htmlLink:e.htmlLink||null}));
return [{json:{connected:!(me&&ee),mail:{threads:threads,error:me?{message:me}:null},events:{items:items,error:ee?{message:ee}:null}}}];
"""

SPLIT_REPLIES = HELPERS + r"""
const s=$('G · sent').first().json||{}; const ib=$input.first().json||{};
const m=err(s)||err(ib); if(m) return [{json:{placeholder:true,listError:m}}];
const sent={}; (s.messages||[]).forEach(x=>{ if(x&&x.threadId) sent[x.threadId]=1; });
// inbox mail (14 days) in threads the owner wrote in during the last 30 days
const ids=(ib.messages||[]).filter(x=>x&&x.id&&sent[x.threadId]).map(x=>x.id).slice(0,100);
if(!ids.length) return [{json:{placeholder:true,listError:null}}];
return ids.map(id=>({json:{id:id,url:'https://gmail.googleapis.com/gmail/v1/users/me/messages/'+id+'?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject'}}));
"""

SHAPE_REPLIES = HELPERS + r"""
const p=$('Prep').first().json; const first=$('Split · replies').first().json||{};
if(first.listError) return [{json:{connected:false,messages:[],error:{message:first.listError}}}];
const msgs=first.placeholder?[]:$input.all().map(i=>i.json||{}).filter(x=>x&&x.id&&!x.error).map(x=>asMail(x,p.me));
return [{json:{connected:true,owner:p.me,messages:msgs}}];
"""

UNKNOWN = r"""
const op=$('Prep').first().json.op;
return [{json:{connected:false,ok:false,skipped:op==='skip',error:op==='skip'?null:{message:'unknown mailbox op: '+String(op)}}}];
"""

# every branch ends here, so the dispatcher can tell which account answered
TAG = r"""
const p=$('Prep').first().json;
return $input.all().map(i=>({json:Object.assign({},i.json,{mailboxKey:p.mailboxKey||null})}));
"""
