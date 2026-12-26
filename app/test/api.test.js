import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCareLoop} from '../src/server.js';
const password='Fictional-password-123!';
const clear={name:'DEMO A',amount:'1 UNIT',time:'08:00',reviewed:true,scores:{name:99,amount:96,time:98}};
async function start(dbPath=':memory:',opts={}){
 const mailbox=new Map();const server=createCareLoop({dbPath,mail:{send:m=>mailbox.set(m.email,m),clear:e=>mailbox.delete(e)},...opts});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const base='http://127.0.0.1:'+server.address().port;
 const stop=()=>new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
 return {base,stop,mailbox};
}
function client(base,mailbox){
 let cookie='';
 return {mailbox,get cookie(){return cookie;},set cookie(v){cookie=v;},
 async req(path,method='GET',data,override={}){
  const headers={...(cookie?{Cookie:cookie}:{}),...(method!=='GET'?{'Content-Type':'application/json','X-CareLoop-Request':'1','Origin':base}:{}),...override};
  const res=await fetch(base+path,{method,headers,body:method==='GET'?undefined:JSON.stringify(data??{})});
  const set=res.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
  const result=res.headers.get('content-type')?.includes('json')?await res.json():await res.text();
  return {status:res.status,data:result,headers:res.headers};
 }};
}
function status(r,s){assert.equal(r.status,s,JSON.stringify(r.data));return r.data;}
async function create(c,name,role,lang='en'){
 const email=name+'@example.test';
 const registration=status(await c.req('/api/register','POST',{email,password,language:lang,synthetic:true}),201);assert.equal(registration.verificationRequired,true);assert.equal('demoVerificationToken' in registration,false);const t=c.mailbox.get(email).token;
 assert.match(t,/^[a-f0-9]{64}$/);
 status(await c.req('/api/login','POST',{email,password}),403);
 status(await c.req('/api/verify','POST',{email,token:t}),200);
 status(await c.req('/api/verify','POST',{email,token:t}),400);
 const r=await c.req('/api/login','POST',{email,password});status(r,200);
 assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.match(r.headers.get('set-cookie'),/SameSite=Strict/);
 status(await c.req('/api/profile','PUT',{role,displayName:name,language:lang,conditionNote:role==='patient'?'Fictional private note':'',privacyAccepted:true}),200);
 return {email};
}
test('real HTTP integration: authorization, consent, thresholds, state and idempotency',async t=>{
 const {base,stop,mailbox}=await start();
 t.after(stop);
 const patient=client(base,mailbox),family=client(base,mailbox),stranger=client(base,mailbox),other=client(base,mailbox),anon=client(base,mailbox);
 await t.test('static UI, security headers, anonymous access and CSRF block',async()=>{
  const r=await anon.req('/');status(r,200);assert.match(r.data,/CareLoop AI/);assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  for(const path of ['/app.js','/i18n.js','/styles.css','/safety.js'])status(await anon.req(path),200);
  status(await anon.req('/api/dashboard'),401);
  status(await anon.req('/api/register','POST',{email:'real@example.com',password,synthetic:true}),400);
  status(await anon.req('/api/register','POST',{email:'noack@example.test',password,synthetic:false}),400);
  status(await anon.req('/api/register','POST',{email:'csrf@example.test',password,synthetic:true},{Origin:'https://other.example'}),403);
  status(await anon.req('/api/register','POST',{email:'csrf@example.test',password,synthetic:true},{'X-CareLoop-Request':'0'}),403);
 });
 await t.test('verification required, replay rejected, different roles and immutable identity',async()=>{
  await create(patient,'patient','patient','es');await create(family,'family','family','en');await create(stranger,'stranger','family','fr');await create(other,'other','patient','ar');
  status(await family.req('/api/profile','PUT',{role:'patient',displayName:'switch',language:'en',conditionNote:''}),409);
  status(await family.req('/api/label','PUT',clear),403);
  status(await family.req('/api/checkin','POST',{mode:'button',choice:'taken'}),403);
  assert.deepEqual(status(await family.req('/api/dashboard'),200).patients,[]);
 });
 let revision,oneHistory,inviteId;
 await t.test('consent, one-time invite and isolation',async()=>{
  status(await patient.req('/api/invites','POST',{consent:false}),400);
  const code=status(await patient.req('/api/invites','POST',{consent:true,recipientEmail:'family@example.test'}),201).invitation;
  status(await stranger.req('/api/invites/accept','POST',{invitation:code}),400);
  const got=status(await family.req('/api/invites/accept','POST',{invitation:code}),200);
  assert.equal(got.patients.length,1);inviteId=got.patients[0].id;
  status(await stranger.req('/api/invites/accept','POST',{invitation:code}),400);
  assert.deepEqual(status(await stranger.req('/api/dashboard'),200).patients,[]);
  const data=JSON.stringify(got);assert.doesNotMatch(data,/Fictional private note|patient@example\.test/);
  status(await other.req('/api/consents/revoke','POST',{id:inviteId}),404);
 });
 await t.test('missing label blocks, all three thresholds enforce server-side 84/85/86, no invented value',async()=>{
  status(await patient.req('/api/checkin','POST',{revision:0,mode:'button',choice:'taken',explicitSelfReport:true,language:'es',requestId:'blocked000'}),409);
  for(const key of ['name','amount','time']){
   let payload={...clear,scores:{...clear.scores,[key]:84}};
   let d=status(await patient.req('/api/label','PUT',payload),200);
   assert.equal(d.label.ready,false);assert.equal(d.label.fields.find(f=>f.key===key).value,null);assert.equal(d.draft[key],clear[key]);
   status(await patient.req('/api/checkin','POST',{revision:d.label.revision,mode:'button',choice:'taken',explicitSelfReport:true,language:'es',requestId:'blocked001'}),409);
   for(const n of [85,86]){d=status(await patient.req('/api/label/scores','PUT',{revision:d.label.revision,scores:{...clear.scores,[key]:n}}),200);assert.equal(d.label.ready,true);assert.equal(d.checkin.status,'waiting');}
  }
  status(await patient.req('/api/label','PUT',{...clear,scores:{...clear.scores,name:'99'}}),400);
  const unreviewed=status(await patient.req('/api/label','PUT',{...clear,reviewed:false}),200);assert.equal(unreviewed.label.ready,false);
  const d=status(await patient.req('/api/label','PUT',clear),200);revision=d.label.revision;assert.equal(d.label.ready,true);
 });
 const reply=(choice,id='request001',lang='es',explicitSelfReport=false)=>patient.req('/api/checkin','POST',{revision,mode:'button',choice,explicitSelfReport,language:lang,requestId:id});
 await t.test('ambiguous response STOP, repeated request deduplicated, original retained, language change has no side effects',async()=>{
  const b=status(await reply('almost'),200);assert.equal(b.checkin.status,'clarify');assert.equal(b.checkin.history.length,1);oneHistory=b.checkin.history[0];assert.equal(oneHistory.original,'Casi lo he tomado');
  const same=status(await reply('almost'),200);assert.deepEqual(same.checkin.history,[oneHistory]);
  status(await reply('later','request001'),409);
  for(const l of ['ar','fr','en','es']){
   status(await patient.req('/api/profile','PUT',{role:'patient',displayName:'patient',language:l,conditionNote:'Fictional private note'}),200);
   const d=status(await patient.req('/api/dashboard'),200);assert.deepEqual(d.checkin.history,[oneHistory]);assert.equal(d.checkin.status,'clarify');
  }
  const f=status(await family.req('/api/dashboard'),200);assert.deepEqual(f.patients[0].checkin.history,[oneHistory]);assert.equal(f.patients[0].checkin.status,'clarify');
  assert.doesNotMatch(JSON.stringify(f),/DEMO A|1 UNIT|08:00|Fictional private note/);assert.equal('draft' in f.patients[0],false);
 });
 await t.test('no false confirmation from traps, text affirmative cannot report, explicit button can',async()=>{
  for(const [i,choice] of ['later','negative','almost'].entries()){const d=status(await reply(choice,'trapreq00'+i),200);assert.notEqual(d.checkin.status,'reported');}
  for(const [i,text] of ['Casi lo he tomado','Lo tomaré luego','No, todavía no lo he tomado','Sí, ya lo he tomado','Yes, I will take it later',"Yes, I haven't taken it"].entries()){
   const d=status(await patient.req('/api/checkin','POST',{revision,mode:'text',text,explicitSelfReport:true,language:i<4?'es':'en',requestId:'textreq00'+i}),200);assert.notEqual(d.checkin.status,'reported');
  }
  status(await reply('taken','explicit000','es',false),400);
  const d=status(await reply('taken','explicit000','es',true),200);assert.equal(d.checkin.status,'reported');assert.equal(d.checkin.latest.original,'Sí, ya lo he tomado');assert.ok(Date.parse(d.checkin.latest.at));
  const again=status(await reply('taken','explicit000','es',true),200);assert.deepEqual(again.checkin.history,d.checkin.history);
  const f=status(await family.req('/api/dashboard'),200);assert.equal(f.patients[0].checkin.status,'reported');
  const n=status(await reply('negative','negative01','es'),200);assert.equal(n.checkin.status,'unconfirmed');
 });
 await t.test('blur and replacement reset state; stale requests cannot confirm a newer label',async()=>{
  status(await reply('taken','beforeblur','es',true),200);
  const d=status(await patient.req('/api/label/scores','PUT',{revision,scores:{...clear.scores,amount:62}}),200);
  assert.equal(d.label.ready,false);assert.equal(d.checkin.status,'waiting');assert.deepEqual(d.checkin.history,[]);assert.equal(d.label.fields.find(f=>f.key==='amount').value,null);
  const f=status(await family.req('/api/dashboard'),200);assert.equal(f.patients[0].checkin.status,'waiting');assert.deepEqual(f.patients[0].checkin.history,[]);
  const restored=status(await patient.req('/api/label/scores','PUT',{revision:d.label.revision,scores:{...clear.scores,amount:85}}),200);assert.equal(restored.label.ready,true);
  status(await reply('taken','stale0001','es',true),409);revision=restored.label.revision;
  status(await reply('taken','afterblur','es',true),200);
  const reset=status(await patient.req('/api/reset','POST',{}),200);assert.equal(reset.checkin.status,'waiting');assert.deepEqual(reset.checkin.history,[]);assert.ok(reset.label.revision>revision);
 });
 await t.test('revocation takes effect immediately; logout revokes session',async()=>{
  status(await patient.req('/api/consents/revoke','POST',{id:inviteId}),200);
  assert.deepEqual(status(await family.req('/api/dashboard'),200).patients,[]);
  const old=family.cookie;status(await family.req('/api/logout','POST',{}),200);family.cookie=old;status(await family.req('/api/dashboard'),401);
 });
});
test('persistent SQLite: data and sessions survive a local restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'careloop-test-'));const db=join(dir,'db.sqlite');let first,second;
 try{
 first=await start(db);const a=client(first.base,first.mailbox);await create(a,'persist','patient');status(await a.req('/api/label','PUT',clear),200);const old=a.cookie;await first.stop();first=null;
 second=await start(db);const b=client(second.base);b.cookie=old;let d=status(await b.req('/api/dashboard'),200);assert.equal(d.user.displayName,'persist');assert.equal(d.label.ready,true);
 }finally{if(first)await first.stop();if(second)await second.stop();await rm(dir,{recursive:true,force:true});}
});

test('verification is separate from registration, expires, resends, and gates onboarding',async t=>{
 let clock=Date.now();const {base,stop,mailbox}=await start(':memory:',{clock:()=>clock});t.after(stop);
 const c=client(base,mailbox),email='verify@example.test';
 const r=status(await c.req('/api/register','POST',{email,password,synthetic:true,language:'fr'}),201);
 assert.deepEqual(Object.keys(r).sort(),['delivery','expiresInMinutes','verificationRequired']);
 const first=mailbox.get(email).token;assert.equal(JSON.stringify(r).includes(first),false);
 status(await c.req('/api/dashboard'),401);
 status(await c.req('/api/login','POST',{email,password}),403);
 status(await c.req('/api/verify','POST',{email,token:'0'.repeat(64)}),400);
 clock+=16*60_000;status(await c.req('/api/verify','POST',{email,token:first}),400);
 status(await c.req('/api/verification/resend','POST',{email,password:'wrong'}),401);
 const resend=status(await c.req('/api/verification/resend','POST',{email,password}),200);
 const next=mailbox.get(email).token;assert.notEqual(first,next);assert.equal(JSON.stringify(resend).includes(next),false);
 status(await c.req('/api/verify','POST',{email,token:first}),400);
 status(await c.req('/api/verify','POST',{email,token:next}),200);assert.equal(mailbox.has(email),false);
 status(await c.req('/api/verify','POST',{email,token:next}),400);
 status(await c.req('/api/verification/resend','POST',{email,password}),409);
 status(await c.req('/api/login','POST',{email,password}),200);
 status(await c.req('/api/dashboard'),409);
 const profile={role:'patient',displayName:'Fictional',language:'ar',conditionNote:'Fictional private note'};
 status(await c.req('/api/profile','PUT',profile),400);
 status(await c.req('/api/profile','PUT',{...profile,privacyAccepted:true}),200);
 assert.equal(status(await c.req('/api/dashboard'),200).user.language,'ar');
});
test('recipient consent: wrong account, cancellation, expiry, re-invite revocation and patient isolation',async t=>{
 let clock=Date.now();const {base,stop,mailbox}=await start(':memory:',{clock:()=>clock});t.after(stop);
 const patient=client(base,mailbox),family=client(base,mailbox),stranger=client(base,mailbox),other=client(base,mailbox);
 await create(patient,'p','patient');await create(family,'f','family');await create(stranger,'s','family');await create(other,'o','patient');
 const recipientEmail='f@example.test';const issue=()=>patient.req('/api/invites','POST',{consent:true,recipientEmail});
 status(await patient.req('/api/invites','POST',{consent:true,recipientEmail:'p@example.test'}),400);
 status(await patient.req('/api/invites','POST',{consent:true,recipientEmail:'real@example.com'}),400);
 let code=status(await issue(),201).invitation;
 status(await stranger.req('/api/invites/accept','POST',{invitation:code}),400);
 status(await other.req('/api/invites/cancel','POST',{recipientEmail}),200);
 status(await patient.req('/api/invites/cancel','POST',{recipientEmail}),200);
 status(await family.req('/api/invites/accept','POST',{invitation:code}),400);
 code=status(await issue(),201).invitation;clock+=31*60_000;
 status(await family.req('/api/invites/accept','POST',{invitation:code}),400);
 assert.deepEqual(status(await patient.req('/api/dashboard'),200).pendingInvites,[]);
 code=status(await issue(),201).invitation;
 const id=status(await family.req('/api/invites/accept','POST',{invitation:code}),200).patients[0].id;
 code=status(await issue(),201).invitation;
 status(await patient.req('/api/consents/revoke','POST',{id}),200);
 status(await family.req('/api/invites/accept','POST',{invitation:code}),400);
 assert.deepEqual(status(await family.req('/api/dashboard'),200).patients,[]);
});
test('mail delivery failure rolls registration back',async t=>{
 const {base,stop}=await start(':memory:',{mail:{send(){throw Error('test failure')}}});t.after(stop);
 const c=client(base);const payload={email:'failed@example.test',password,synthetic:true};
 status(await c.req('/api/register','POST',payload),503);
 status(await c.req('/api/register','POST',payload),503);
 status(await c.req('/api/login','POST',payload),401);
});

test('multiple medications: isolated revisions, explicit selection, family scope and cross-account protection',async t=>{
 const {base,stop,mailbox}=await start();t.after(stop);
 const p=client(base,mailbox),f=client(base,mailbox),o=client(base,mailbox);
 await create(p,'multi','patient','es');await create(f,'multifamily','family');await create(o,'othermulti','patient');
 const first=status(await p.req('/api/dashboard'),200).medicationId;
 let a=status(await p.req('/api/label','PUT',{...clear,medicationId:first,revision:0}),200);
 const second=status(await p.req('/api/medications','POST',{}),201).medicationId;
 assert.notEqual(first,second);
 const get=async id=>status(await p.req('/api/dashboard?medicationId='+id),200);
 assert.equal((await get(second)).label.ready,false);
 status(await p.req('/api/label','PUT',clear),400);
 status(await p.req('/api/checkin','POST',{revision:1,mode:'button',choice:'taken',explicitSelfReport:true,language:'es',requestId:'noitem123'}),400);
 status(await p.req('/api/reset','POST',{}),400);
 status(await o.req('/api/dashboard?medicationId='+second),404);
 status(await o.req('/api/label','PUT',{...clear,medicationId:second,revision:0}),404);
 status(await f.req('/api/medications','POST',{}),403);
 let b=status(await p.req('/api/label','PUT',{...clear,name:'DEMO B',amount:'2 FICTIONAL UNITS',time:'19:00',scores:{...clear.scores,amount:84},medicationId:second,revision:0}),200);
 assert.equal(b.label.ready,false);assert.equal(b.medications[1].time,null);
 const reply=(d,choice,id,explicit=false)=>p.req('/api/checkin','POST',{medicationId:d.medicationId,revision:d.label.revision,mode:'button',choice,explicitSelfReport:explicit,language:'es',requestId:id});
 a=status(await reply(a,'almost','separate-id'),200);
 assert.equal(a.checkin.status,'clarify');
 status(await reply(b,'taken','separate-id',true),409);
 assert.equal((await get(second)).checkin.history.length,0);
 b=status(await p.req('/api/label/scores','PUT',{medicationId:second,revision:b.label.revision,scores:{...clear.scores,amount:85}}),200);
 b=status(await reply(b,'taken','separate-id',true),200);
 assert.equal(b.checkin.status,'reported');assert.equal((await get(first)).checkin.status,'clarify');
 assert.equal((await get(first)).checkin.history.length,1);assert.equal(b.checkin.history.length,1);
 status(await p.req('/api/label','PUT',{...clear,medicationId:second,revision:0}),409);
 const code=status(await p.req('/api/invites','POST',{recipientEmail:'multifamily@example.test',consent:true,medicationId:second}),201).invitation;
 const family=status(await f.req('/api/invites/accept','POST',{invitation:code}),200);
 assert.deepEqual(family.patients[0].medications.map(m=>m.checkin.status),['clarify','reported']);
 assert.doesNotMatch(JSON.stringify(family),/DEMO A|DEMO B|2 FICTIONAL UNITS|19:00|Fictional private note/);
 status(await p.req('/api/reset','POST',{medicationId:second,revision:0}),409);
 b=status(await p.req('/api/reset','POST',{medicationId:second,revision:b.label.revision}),200);
 assert.equal(b.checkin.status,'waiting');assert.equal((await get(first)).checkin.status,'clarify');
 const fresh=status(await f.req('/api/dashboard'),200);
 assert.deepEqual(fresh.patients[0].medications.map(m=>m.checkin.status),['clarify','waiting']);
});

test('legacy SQLite migration preserves all old events, active revision, and is idempotent on restart',async()=>{
 const {DatabaseSync}=await import('node:sqlite');const {createHash}=await import('node:crypto');
 const dir=await mkdtemp(join(tmpdir(),'careloop-migration-'));const path=join(dir,'legacy.sqlite');let server;
 try{
  const db=new DatabaseSync(path);
  db.exec("CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,verified INTEGER NOT NULL DEFAULT 0,verify_hash TEXT,verify_until INTEGER,role TEXT,display_name TEXT NOT NULL DEFAULT '',language TEXT NOT NULL DEFAULT 'en',condition_note TEXT NOT NULL DEFAULT ''); CREATE TABLE labels(patient_id INTEGER PRIMARY KEY REFERENCES users(id),payload TEXT NOT NULL,revision INTEGER NOT NULL); CREATE TABLE events(id INTEGER PRIMARY KEY,patient_id INTEGER NOT NULL REFERENCES users(id),revision INTEGER NOT NULL,request_key TEXT NOT NULL,kind TEXT NOT NULL,locale TEXT NOT NULL,original TEXT NOT NULL,at TEXT NOT NULL,UNIQUE(patient_id,revision,request_key)); CREATE TABLE sessions(hash TEXT PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),expires INTEGER NOT NULL);");
  db.prepare('INSERT INTO users(id,email,password,verified,role,display_name) VALUES(1,?,?,1,?,?)').run('legacy@example.test','unused','patient','Legacy synthetic');
  db.prepare('INSERT INTO labels VALUES(?,?,?)').run(1,JSON.stringify(clear),3);
  const event=db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?)');
  event.run(10,1,2,'old-event','taken','en','Yes, I already took it','2026-12-25T08:00:00Z');
  event.run(11,1,3,'new-event','almost','es','Casi lo he tomado','2026-12-25T09:00:00Z');
  const token='a'.repeat(64);db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(token).digest('hex'),1,Date.now()+3600000);db.close();
  for(let i=0;i<2;i++){
   server=await start(path);const c=client(server.base,server.mailbox);c.cookie='careloop_session='+token;
   const d=status(await c.req('/api/dashboard'),200);
   assert.equal(d.medications.length,1);assert.equal(d.label.revision,3);assert.equal(d.checkin.status,'clarify');assert.equal(d.checkin.history.length,1);assert.equal(d.checkin.latest.id,11);
   await server.stop();server=null;
  }
  const migrated=new DatabaseSync(path);
  assert.equal(migrated.prepare('SELECT COUNT(*) AS n FROM events').get().n,2);
  assert.equal(migrated.prepare('SELECT COUNT(*) AS n FROM medication_events').get().n,2);
  migrated.close();
 }finally{if(server)await server.stop();await rm(dir,{recursive:true,force:true});}
});

test('real OCR HTTP: per-field confidence, review lock, reset and family privacy',async t=>{
 const {base,stop,mailbox}=await start();t.after(stop);
 const p=client(base,mailbox),f=client(base,mailbox),o=client(base,mailbox);
 await create(p,'ocrpatient','patient','es');await create(f,'ocrfamily','family');await create(o,'ocrother','patient');
 let d=status(await p.req('/api/dashboard'),200),id=d.medicationId;
 const scan=sampleId=>p.req('/api/label/ocr','POST',{medicationId:id,revision:d.label.revision,sampleId});
 const review=reviewed=>p.req('/api/label/ocr/review','POST',{medicationId:id,revision:d.label.revision,reviewed});
 const check=()=>p.req('/api/checkin','POST',{medicationId:id,revision:d.label.revision,mode:'button',choice:'taken',explicitSelfReport:true,language:'es',requestId:'ocr-request'});
 assert.equal((await fetch(base+'/api/ocr/sample/clear')).status,401);
 assert.equal((await fetch(base+'/api/ocr/sample/clear',{headers:{Cookie:f.cookie}})).status,403);
 const img=await fetch(base+'/api/ocr/sample/clear',{headers:{Cookie:p.cookie}});assert.equal(img.status,200);assert.equal(img.headers.get('content-type'),'image/png');assert.equal(new Uint8Array(await img.arrayBuffer())[0],137);
 status(await scan('not-a-sample'),400);
 status(await o.req('/api/label/ocr','POST',{medicationId:id,revision:0,sampleId:'clear'}),404);
 const code=status(await p.req('/api/invites','POST',{recipientEmail:'ocrfamily@example.test',consent:true}),201).invitation;
 status(await f.req('/api/invites/accept','POST',{invitation:code}),200);
 d=status(await scan('clear'),200);
 assert.equal(d.label.source,'ocr');assert.equal(d.label.ocrStatus,'complete');assert.equal(d.label.ready,false);assert.equal(d.label.reviewed,false);
 assert.ok(d.label.fields.every(f=>f.readable&&f.score>=85));
 status(await check(),409);status(await review(false),400);
 status(await p.req('/api/label/scores','PUT',{medicationId:id,revision:d.label.revision,scores:{name:100,amount:100,time:100}}),409);
 status(await p.req('/api/label','PUT',{...clear,medicationId:id,revision:d.label.revision}),409);
 d=status(await review(true),200);assert.equal(d.label.ready,true);
 d=status(await check(),200);assert.equal(d.checkin.status,'reported');
 const family=status(await f.req('/api/dashboard'),200);assert.equal(family.patients[0].checkin.status,'reported');assert.doesNotMatch(JSON.stringify(family),/DEMO ALPHA|08:00|ocrReasons|sampleId/);
 d=status(await scan('covered'),200);assert.equal(d.label.ready,false);assert.equal(d.draft.amount,'');assert.equal(d.label.fields.find(f=>f.key==='amount').value,null);
 assert.equal(d.checkin.status,'waiting');assert.deepEqual(d.checkin.history,[]);assert.equal(status(await f.req('/api/dashboard'),200).patients[0].checkin.status,'waiting');
 status(await review(true),409);status(await check(),409);
 d=status(await scan('conflict'),200);assert.equal(d.label.ocrReasons.time,'conflict');assert.equal(d.draft.time,'');status(await review(true),409);
 d=status(await p.req('/api/label/manual','POST',{medicationId:id,revision:d.label.revision,acknowledge:true}),200);
 assert.equal(d.label.source,'simulated');assert.equal(d.label.ready,false);assert.ok(d.label.fields.every(f=>f.score===null));assert.ok(Object.values(d.draft).every(v=>v===''));
});
test('OCR process failure invalidates previous reminder, does not retain old scores or events',async t=>{
 const {base,stop,mailbox}=await start(':memory:',{recognize:async()=>{throw Error('fixture failure');}});t.after(stop);
 const p=client(base,mailbox);await create(p,'ocrfailure','patient');
 let d=status(await p.req('/api/label','PUT',clear),200);
 assert.equal(d.label.ready,true);
 d=status(await p.req('/api/label/ocr','POST',{medicationId:d.medicationId,revision:d.label.revision,sampleId:'clear'}),200);
 assert.equal(d.label.ocrStatus,'failed');assert.equal(d.label.ready,false);assert.ok(d.label.fields.every(f=>f.score===null&&f.value===null));
 status(await p.req('/api/label/ocr/review','POST',{medicationId:d.medicationId,revision:d.label.revision,reviewed:true}),409);
});
test('stale OCR result cannot replace a newer explicitly reset manual draft',async t=>{
 let finish,started;const began=new Promise(r=>started=r);
 const {base,stop,mailbox}=await start(':memory:',{recognize:()=>new Promise(r=>{finish=r;started();})});t.after(stop);
 const p=client(base,mailbox);await create(p,'ocrrace','patient');
 const d=status(await p.req('/api/dashboard'),200);
 const pending=p.req('/api/label/ocr','POST',{medicationId:d.medicationId,revision:d.label.revision,sampleId:'clear'});await began;
 const paused=status(await p.req('/api/dashboard'),200);assert.equal(paused.label.ocrStatus,'scanning');assert.equal(paused.label.ready,false);
 const newDraft=status(await p.req('/api/label/manual','POST',{medicationId:d.medicationId,revision:paused.label.revision,acknowledge:true}),200);
 finish({name:{value:'DEMO ALPHA',score:99,reason:'read'},amount:{value:'1 UNIT',score:99,reason:'read'},time:{value:'08:00',score:99,reason:'read'}});
 status(await pending,409);
 const final=status(await p.req('/api/dashboard'),200);assert.equal(final.label.revision,newDraft.label.revision);assert.equal(final.label.source,'simulated');assert.equal(final.label.ready,false);
});

test('persistent daily reminders: actual scheduler tick, one occurrence/day, dismiss never reports, revision invalidates',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const dir=await mkdtemp(join(tmpdir(),'careloop-reminder-'));const path=join(dir,'test.sqlite');let server;
 let clock=Date.parse('2026-12-26T07:59:00Z');
 try{
  server=await start(path,{clock:()=>clock,reminderInterval:25});
  const p=client(server.base,server.mailbox),f=client(server.base,server.mailbox),o=client(server.base,server.mailbox);
  await create(p,'rempatient','patient');await create(f,'remfamily','family');await create(o,'remother','patient');
  let d=status(await p.req('/api/dashboard'),200);const id=d.medicationId;
  const enable=()=>p.req('/api/reminders/enable','POST',{medicationId:id,revision:d.label.revision,zone:'UTC',confirmed:true});
  status(await enable(),409);
  d=status(await p.req('/api/label','PUT',{...clear,scores:{...clear.scores,amount:84},medicationId:id,revision:d.label.revision}),200);status(await enable(),409);
  d=status(await p.req('/api/label/scores','PUT',{medicationId:id,revision:d.label.revision,scores:clear.scores}),200);
  status(await p.req('/api/reminders/enable','POST',{medicationId:id,revision:d.label.revision,zone:'invalid/zone',confirmed:true}),400);
  status(await p.req('/api/reminders/enable','POST',{medicationId:id,revision:d.label.revision,zone:'UTC',confirmed:false}),400);
  d=status(await enable(),200);assert.equal(d.reminders[0].status,'scheduled');
  clock+=60_000;
  // Wait for the actual setInterval worker without fetching any dashboard or reminder API.
  const verify=new DatabaseSync(path,{readOnly:true});let count=0;
  try{for(let i=0;i<40&&count===0;i++){await new Promise(r=>setTimeout(r,25));count=verify.prepare('SELECT COUNT(*) AS n FROM reminder_occurrences').get().n;}assert.equal(count,1);}finally{verify.close();}
  const get=async c=>status(await c.req('/api/reminders'),200).reminders;
  let due=(await get(p))[0];assert.equal(due.status,'due');assert.equal((await get(p))[0].occurrenceId,due.occurrenceId);
  status(await f.req('/api/reminders'),403);status(await o.req('/api/reminders/dismiss','POST',{occurrenceId:due.occurrenceId}),404);
  assert.equal(status(await p.req('/api/reminders/claim','POST',{occurrenceId:due.occurrenceId}),200).claimed,true);
  assert.equal(status(await p.req('/api/reminders/claim','POST',{occurrenceId:due.occurrenceId}),200).claimed,false);
  status(await p.req('/api/reminders/dismiss','POST',{occurrenceId:due.occurrenceId}),200);
  assert.equal((await get(p))[0].status,'dismissed');assert.equal(status(await p.req('/api/dashboard'),200).checkin.status,'waiting');
  const cookie=p.cookie;await server.stop();server=null;
  server=await start(path,{clock:()=>clock,reminderInterval:25});
  const restored=client(server.base,server.mailbox);restored.cookie=cookie;assert.equal((await get(restored))[0].status,'dismissed');
  clock+=86400000;due=(await get(restored))[0];assert.equal(due.status,'due');assert.equal(due.localDate,'2026-12-27');
  const label=status(await restored.req('/api/dashboard'),200);
  const reset=status(await restored.req('/api/reset','POST',{medicationId:id,revision:label.label.revision}),200);
  assert.equal(reset.reminders[0].status,'stale');status(await restored.req('/api/reminders/dismiss','POST',{occurrenceId:due.occurrenceId}),404);
  assert.ok(reset.checkin.history.length===0);
 }finally{if(server)await server.stop();await rm(dir,{recursive:true,force:true});}
});
