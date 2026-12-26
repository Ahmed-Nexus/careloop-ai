import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, chmodSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, FIELDS, THRESHOLD, isLang, readLabel, classifyText, responseText, checkinStatus } from './safety.js';
import {isSample,sampleImage,recognizeSample} from './ocr.js';
import {validZone,localClock,firstDate,isDue} from './reminders.js';

const PUBLIC=fileURLToPath(new URL('../public/',import.meta.url));
const TTL=8*60*60*1000, INVITE_TTL=30*60*1000, VERIFY_TTL=15*60*1000;
const token=()=>randomBytes(32).toString('hex'), digest=v=>createHash('sha256').update(v).digest('hex');
const now=()=>new Date().toISOString();
const error=(status,message)=>Object.assign(new Error(message),{status});
const ensure=(b,s,m)=>{if(!b)throw error(s,m);};
const bounded=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():null;
const hashPassword=(password,salt=randomBytes(16).toString('hex'))=>salt+':'+scryptSync(password,salt,64).toString('hex');
const matchesPassword=(password,stored)=>{if(typeof password!=='string'||password.length>128||!stored)return false;const [salt,hash]=stored.split(':');return timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(hashPassword(password,salt).split(':')[1],'hex'));};
const emailOK=e=>typeof e==='string'&&e.length<=120&&/^[a-z0-9][a-z0-9._+-]{0,63}@example\.test$/i.test(e);
const validToken=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const cookie=(res,val,max,secure=false)=>res.setHeader('Set-Cookie','careloop_session='+val+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+max+(secure?'; Secure':''));
const headers = {
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY',
 'Permissions-Policy':'camera=(), microphone=(self), on-device-speech-recognition=(self), geolocation=()','Cache-Control':'no-store'
};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const staticFiles=new Set(['/','/index.html','/app.js','/i18n.js','/styles.css','/safety.js']);
function publicUser(row){return {id:row.id,email:row.email,role:row.role,displayName:row.display_name,language:row.language,conditionNote:row.role==='patient'?row.condition_note:''};}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
async function body(req){
 ensure(req.headers['content-type']?.split(';')[0]==='application/json',415,'json_required');
 let n=0,parts=[];for await(const chunk of req){n+=chunk.length;ensure(n<=16384,413,'body_too_large');parts.push(chunk);}
 let value;try{value=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{throw error(400,'invalid_json');}
 ensure(value&&typeof value==='object'&&!Array.isArray(value),400,'invalid_json');return value;
}
// Local transport only: credentials and tokens never appear in registration responses.
// The private filesystem outbox is intentionally not mounted under PUBLIC.
function localOutbox(dbPath){
 const dir=resolve(dirname(resolve(dbPath)),'outbox');
 const file=email=>resolve(dir,email+'.txt');
 return {
  send({email,token,expiresAt}){
   mkdirSync(dir,{recursive:true,mode:0o700});chmodSync(dir,0o700);
   const temp=file(email)+'.'+randomBytes(8).toString('hex');
   try{writeFileSync(temp,'CareLoop synthetic verification (not real email)\nTo: '+email+'\nExpires: '+expiresAt+'\nToken: '+token+'\n',{mode:0o600,flag:'wx'});renameSync(temp,file(email));}
   finally{rmSync(temp,{force:true});}
  },
  read(email){return readFileSync(file(email),'utf8').match(/Token: ([a-f0-9]{64})/)?.[1];},
  clear(email){rmSync(file(email),{force:true});}
 };
}
export function createCareLoop({dbPath='data/careloop.sqlite',mail=dbPath===':memory:'?null:localOutbox(dbPath),clock=Date.now,recognize=recognizeSample,reminderInterval=15000,hostedOrigin=null,hostedDemo=false}={}){
 // Hosted mode is strictly a synthetic sandbox, never a production patient service.
 const publicHost=hostedOrigin?new URL(hostedOrigin):null;
 if(publicHost&&(publicHost.protocol!=='https:'||publicHost.origin!==hostedOrigin||publicHost.username||publicHost.password))throw Error('invalid hosted origin');
 if(dbPath!==':memory:'){mkdirSync(dirname(resolve(dbPath)),{recursive:true,mode:0o700});}
 const db=new DatabaseSync(dbPath);
 if(dbPath!==':memory:')chmodSync(dbPath,0o600);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, verified INTEGER NOT NULL DEFAULT 0,
 verify_hash TEXT, verify_until INTEGER, role TEXT CHECK(role IN ('patient','family')), display_name TEXT NOT NULL DEFAULT '', language TEXT NOT NULL DEFAULT 'en', condition_note TEXT NOT NULL DEFAULT '');
 CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS labels(patient_id INTEGER PRIMARY KEY REFERENCES users(id), payload TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES users(id), revision INTEGER NOT NULL,
 request_key TEXT NOT NULL, kind TEXT NOT NULL, locale TEXT NOT NULL, original TEXT NOT NULL, at TEXT NOT NULL, UNIQUE(patient_id,revision,request_key));
 CREATE TABLE IF NOT EXISTS invites(hash TEXT PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS consents(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES users(id), family_id INTEGER NOT NULL REFERENCES users(id), granted TEXT NOT NULL, revoked TEXT, UNIQUE(patient_id,family_id));
 CREATE INDEX IF NOT EXISTS events_patient_revision ON events(patient_id,revision,id);
 CREATE INDEX IF NOT EXISTS consent_family ON consents(family_id,revoked);
 CREATE TABLE IF NOT EXISTS medications(id INTEGER PRIMARY KEY, patient_id INTEGER NOT NULL REFERENCES users(id), position INTEGER NOT NULL, payload TEXT, revision INTEGER NOT NULL DEFAULT 0, UNIQUE(patient_id,position));
 CREATE TABLE IF NOT EXISTS medication_events(id INTEGER PRIMARY KEY, medication_id INTEGER NOT NULL REFERENCES medications(id), revision INTEGER NOT NULL, request_key TEXT NOT NULL, kind TEXT NOT NULL, locale TEXT NOT NULL, original TEXT NOT NULL, at TEXT NOT NULL, UNIQUE(medication_id,revision,request_key));
 CREATE TABLE IF NOT EXISTS app_migrations(name TEXT PRIMARY KEY);
 CREATE INDEX IF NOT EXISTS medication_events_revision ON medication_events(medication_id,revision,id);
 CREATE TABLE IF NOT EXISTS reminder_schedules(medication_id INTEGER PRIMARY KEY REFERENCES medications(id), revision INTEGER NOT NULL, zone TEXT NOT NULL, starts TEXT NOT NULL, enabled INTEGER NOT NULL, label_time TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS reminder_occurrences(id INTEGER PRIMARY KEY, medication_id INTEGER NOT NULL REFERENCES medications(id), revision INTEGER NOT NULL, local_date TEXT NOT NULL, created TEXT NOT NULL, dismissed TEXT, claimed TEXT, UNIQUE(medication_id,revision,local_date));
 `);
 // Additive SQLite migration. Previously issued bearer-only invitations cannot be accepted.
 const columns=table=>db.prepare('PRAGMA table_info('+table+')').all().map(c=>c.name);
 if(!columns('invites').includes('recipient_email'))db.exec('ALTER TABLE invites ADD COLUMN recipient_email TEXT; DELETE FROM invites;');
 if(!columns('users').includes('privacy_ack_at'))db.exec('ALTER TABLE users ADD COLUMN privacy_ack_at TEXT;');
 const q=(sql,...args)=>db.prepare(sql).get(...args),all=(sql,...args)=>db.prepare(sql).all(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
 const transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}};
 // One-time atomic copy of the complete legacy history, leaving original tables untouched.
 transaction(()=>{
  if(q("SELECT name FROM app_migrations WHERE name='multi-medication-v1'"))return;
  run("INSERT INTO medications(patient_id,position,payload,revision) SELECT u.id,1,l.payload,COALESCE(l.revision,0) FROM users u LEFT JOIN labels l ON l.patient_id=u.id WHERE u.role='patient'");
  run("INSERT INTO medication_events(id,medication_id,revision,request_key,kind,locale,original,at) SELECT e.id,m.id,e.revision,e.request_key,e.kind,e.locale,e.original,e.at FROM events e JOIN medications m ON m.patient_id=e.patient_id AND m.position=1");
  run("INSERT INTO app_migrations(name) VALUES('multi-medication-v1')");
 });
 const userFrom=req=>{const v=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('careloop_session='))?.slice(17);return validToken(v)?q('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.hash=? AND s.expires>? AND u.verified=1',digest(v),Date.now()):undefined;};
 const authenticate=req=>{const u=userFrom(req);ensure(u,401,'sign_in_required');return u;};
 const requireRole=(req,role)=>{const u=authenticate(req);ensure(u.role===role,403,'role_forbidden');return u;};
 const meds=id=>all('SELECT * FROM medications WHERE patient_id=? ORDER BY position',id);
 const selectMedication=(u,id,mutation=false)=>{
  const list=meds(u.id);
  if(id===undefined||id===null){
   ensure(!mutation||list.length===1,400,'select_medication');
   ensure(list.length,409,'profile_required');return list[0];
  }
  ensure(Number.isSafeInteger(id)&&id>0,400,'select_medication');
  const item=list.find(m=>m.id===id);ensure(item,404,'not_found');return item;
 };
 const getLabel=item=>({revision:item.revision,label:item.payload?JSON.parse(item.payload):null});
 const viewLabel=item=>{const {revision,label}=getLabel(item);return {revision,...readLabel(label),source:label?.source==='ocr'?'ocr':'simulated',ocrStatus:label?.source==='ocr'?label.ocrStatus:null,sampleId:label?.source==='ocr'?label.sampleId:null,ocrReasons:label?.source==='ocr'?label.ocrReasons:null};};
 const history=item=>{const label=viewLabel(item);if(!label.ready)return {status:'waiting',latest:null,history:[],ready:false};
 const rows=all('SELECT id,kind,locale,original,at FROM medication_events WHERE medication_id=? AND revision=? ORDER BY id DESC LIMIT 100',item.id,label.revision).reverse();
 const latest=rows.at(-1)??null;
 return {status:checkinStatus(latest?.kind),latest,history:rows,ready:true};};
 const activeSchedule=(item,rs)=>!!rs&&rs.enabled===1&&rs.revision===item.revision&&viewLabel(item).ready&&viewLabel(item).fields.find(f=>f.key==='time')?.value===rs.label_time;
 const tickReminders=(patientId)=>{
  const rows=patientId===undefined?all('SELECT m.* FROM medications m JOIN reminder_schedules s ON s.medication_id=m.id WHERE s.enabled=1 AND s.revision=m.revision'):all('SELECT m.* FROM medications m JOIN reminder_schedules s ON s.medication_id=m.id WHERE s.enabled=1 AND s.revision=m.revision AND m.patient_id=?',patientId);
  for(const item of rows){
   const rs=q('SELECT * FROM reminder_schedules WHERE medication_id=?',item.id);
   if(!activeSchedule(item,rs))continue;
   const at=clock(),day=isDue(at,rs.zone,rs.starts,rs.label_time);
   if(day)run('INSERT OR IGNORE INTO reminder_occurrences(medication_id,revision,local_date,created) VALUES(?,?,?,?)',item.id,item.revision,day,new Date(at).toISOString());
  }
 };
 const reminderState=u=>{
  tickReminders(u.id);
  return meds(u.id).map(item=>{
   const rs=q('SELECT * FROM reminder_schedules WHERE medication_id=?',item.id),l=viewLabel(item);
   const time=l.ready?l.fields.find(f=>f.key==='time')?.value:null;
   if(!l.ready)return {medicationId:item.id,position:item.position,revision:item.revision,status:'blocked',time:null,zone:null,occurrenceId:null};
   if(!activeSchedule(item,rs))return {medicationId:item.id,position:item.position,revision:item.revision,status:rs?.enabled?'stale':'off',time,zone:null,occurrenceId:null};
   const current=localClock(clock(),rs.zone),o=q('SELECT * FROM reminder_occurrences WHERE medication_id=? AND revision=? AND local_date=?',item.id,item.revision,current.date);
   // Never surface yesterday's outstanding alert or a future alert after a clock change.
   const dueNow=current.date>=rs.starts&&current.time>=rs.label_time;
   return {medicationId:item.id,position:item.position,revision:item.revision,status:dueNow&&o?(o.dismissed?'dismissed':'due'):'scheduled',time,zone:rs.zone,starts:rs.starts,localDate:current.date,occurrenceId:dueNow&&o&&!o.dismissed?o.id:null,claimed:!!o?.claimed};
  });
 };
 const patientState=(u,id)=>{
  const item=selectMedication(u,id),list=meds(u.id);
  return {user:publicUser(u),medicationId:item.id,reminders:reminderState(u),medications:list.map(m=>{
   const l=viewLabel(m);return {id:m.id,position:m.position,name:l.fields.find(f=>f.key==='name')?.value??null,time:l.ready?l.fields.find(f=>f.key==='time')?.value:null,ready:l.ready,status:history(m).status};
  }),pendingInvites:all('SELECT recipient_email AS email,expires FROM invites WHERE patient_id=? AND expires>?',u.id,clock()),label:viewLabel(item),draft:Object.fromEntries(FIELDS.map(k=>[k,getLabel(item).label?.[k]??''])),checkin:history(item),
   family:all('SELECT c.id,u.display_name AS displayName,c.granted FROM consents c JOIN users u ON u.id=c.family_id WHERE c.patient_id=? AND c.revoked IS NULL',u.id)};
 };
 const familyState=u=>({user:publicUser(u),patients:all('SELECT c.id,c.patient_id,u.display_name AS displayName,c.granted FROM consents c JOIN users u ON u.id=c.patient_id WHERE c.family_id=? AND c.revoked IS NULL ORDER BY c.id',u.id).map(p=>{
  const medications=meds(p.patient_id).map(m=>({position:m.position,checkin:history(m)}));
  return {id:p.id,displayName:p.displayName,granted:p.granted,checkin:medications[0]?.checkin??{status:'waiting',latest:null,history:[],ready:false},medications};
 })});
 const rates=new Map();let activeOcr=0;
 function rate(req,p,limit=20){const key=req.socket.remoteAddress+':'+p;const t=Date.now();for(const [k,v] of rates)if(v.until<=t)rates.delete(k);if(!rates.has(key))rates.set(key,{until:t+60_000,count:0});const c=rates.get(key);ensure(++c.count<=limit,429,'try_later');}
 const server=http.createServer(async(req,res)=>{
  for(const [k,v] of Object.entries(headers))res.setHeader(k,v);
  try{
   const host=req.headers.host??'';
   if(req.method==='GET'&&req.url==='/healthz')return json(res,200,{status:'ok',mode:'synthetic-demo'});
   if(hostedDemo){
    ensure(publicHost&&host===publicHost.host&&req.headers['x-forwarded-proto']==='https',403,'hosted_origin_required');
    res.setHeader('Strict-Transport-Security','max-age=86400');
   }else{
   ensure(/^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host),403,'loopback_only');
   ensure(['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress),403,'loopback_only');
   }
   const url=new URL(req.url,'http://localhost'),path=url.pathname;
   if(req.method==='GET'&&path.startsWith('/api/ocr/sample/')){
    requireRole(req,'patient');const image=sampleImage(path.slice('/api/ocr/sample/'.length));ensure(image,404,'not_found');
    res.writeHead(200,{'Content-Type':'image/png','Content-Length':image.length});res.end(image);return;
   }
   if(req.method==='GET'&&staticFiles.has(path)){
    const name=path==='/'?'index.html':path.slice(1);
    const content=readFileSync(name==='safety.js'?fileURLToPath(new URL('./safety.js',import.meta.url)):resolve(PUBLIC,name));
    res.writeHead(200,{'Content-Type':types[extname(name)]});res.end(content);return;
   }
   if(req.method==='POST'||req.method==='PUT'){
    ensure(req.headers['x-careloop-request']==='1',403,'csrf_rejected');
    ensure(hostedDemo?req.headers.origin===hostedOrigin:(!req.headers.origin||req.headers.origin==='http://'+host),403,'csrf_rejected');
   }
   if(req.method==='GET'&&path==='/api/me'){let u=userFrom(req);return json(res,200,{user:u?publicUser(u):null,mode:'synthetic-demo',hostedDemo});}
   if(req.method==='GET'&&path==='/api/reminders'){
    const u=requireRole(req,'patient');return json(res,200,{reminders:reminderState(u)});
   }
   if(req.method==='GET'&&path==='/api/dashboard'){
    const u=authenticate(req);ensure(u.role,409,'profile_required');const raw=url.searchParams.get('medicationId');
    return json(res,200,u.role==='patient'?patientState(u,raw===null?undefined:Number(raw)):familyState(u));
   }
   if(!['POST','PUT'].includes(req.method))throw error(404,'not_found');
   const b=await body(req);
   if(path==='/api/register'&&req.method==='POST'){
    rate(req,path);ensure(emailOK(b.email)&&typeof b.password==='string'&&b.password.length>=12&&b.password.length<=128&&b.synthetic===true,400,'invalid_registration');
    if(hostedDemo)ensure(q('SELECT COUNT(*) AS n FROM users').n<200,503,'try_later');
    const email=b.email.toLowerCase(),code=token();
    ensure(!q('SELECT id FROM users WHERE email=?',email),409,'account_exists');
    const expires=clock()+VERIFY_TTL;
    transaction(()=>{
     run('INSERT INTO users(email,password,verify_hash,verify_until,language) VALUES(?,?,?,?,?)',email,hashPassword(b.password),digest(code),expires,isLang(b.language)?b.language:'en');
     ensure(mail?.send,503,'verification_unavailable');
     try{mail.send({email,token:code,expiresAt:new Date(expires).toISOString()});}catch{throw error(503,'verification_unavailable');}
    });
    return json(res,201,{verificationRequired:true,expiresInMinutes:15,delivery:'local-outbox'});
   }
   if(path==='/api/verification/resend'&&req.method==='POST'){
    rate(req,path,8);ensure(emailOK(b.email)&&typeof b.password==='string'&&b.password.length<=128,401,'invalid_credentials');
    const email=b.email.toLowerCase(),u=q('SELECT * FROM users WHERE email=?',email);
    ensure(u&&matchesPassword(b.password,u.password),401,'invalid_credentials');
    ensure(!u.verified,409,'already_verified');const code=token(),expires=clock()+VERIFY_TTL;
    transaction(()=>{
     run('UPDATE users SET verify_hash=?,verify_until=? WHERE id=? AND verified=0',digest(code),expires,u.id);
     ensure(mail?.send,503,'verification_unavailable');
     try{mail.send({email,token:code,expiresAt:new Date(expires).toISOString()});}catch{throw error(503,'verification_unavailable');}
    });
    return json(res,200,{verificationRequired:true,expiresInMinutes:15,delivery:'local-outbox'});
   }
   if(path==='/api/demo/mailbox'&&req.method==='POST'){
    ensure(hostedDemo,404,'not_found');rate(req,path,12);
    ensure(emailOK(b.email)&&typeof b.password==='string'&&b.password.length<=128,401,'invalid_credentials');
    const u=q('SELECT * FROM users WHERE email=?',b.email.toLowerCase());
    ensure(u&&matchesPassword(b.password,u.password),401,'invalid_credentials');
    ensure(!u.verified&&u.verify_until>clock(),400,'invalid_verification');
    let code;try{code=mail?.read?.(u.email);}catch{}
    ensure(validToken(code)&&digest(code)===u.verify_hash,503,'verification_unavailable');
    return json(res,200,{token:code,delivery:'synthetic-mailbox',realEmail:false});
   }
   if(path==='/api/verify'&&req.method==='POST'){
    rate(req,path);ensure(emailOK(b.email)&&validToken(b.token),400,'invalid_verification');
    const result=run('UPDATE users SET verified=1,verify_hash=NULL,verify_until=NULL WHERE email=? AND verified=0 AND verify_hash=? AND verify_until>?',b.email.toLowerCase(),digest(b.token),clock());
    ensure(result.changes===1,400,'invalid_verification');try{mail?.clear?.(b.email.toLowerCase());}catch{}return json(res,200,{verified:true});
   }
   if(path==='/api/login'&&req.method==='POST'){
    rate(req,path);ensure(emailOK(b.email)&&typeof b.password==='string'&&b.password.length<=128,401,'invalid_credentials');
    const u=q('SELECT * FROM users WHERE email=?',b.email.toLowerCase());
    ensure(u&&matchesPassword(b.password,u.password),401,'invalid_credentials');ensure(u.verified,403,'verify_first');
    const old=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('careloop_session='))?.slice(17);
    if(validToken(old))run('DELETE FROM sessions WHERE hash=?',digest(old));
    run('DELETE FROM sessions WHERE expires<=?',Date.now());const value=token();run('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',digest(value),u.id,Date.now()+TTL);
    cookie(res,value,TTL/1000,hostedDemo);return json(res,200,{user:publicUser(u)});
   }
   if(path==='/api/logout'&&req.method==='POST'){
    const old=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('careloop_session='))?.slice(17);
    if(validToken(old))run('DELETE FROM sessions WHERE hash=?',digest(old));cookie(res,'',0,hostedDemo);return json(res,200,{ok:true});
   }
   const firstSetup=path==='/api/onboarding'&&req.method==='POST';
   if(firstSetup||(path==='/api/profile'&&req.method==='PUT')){
    const u=authenticate(req),name=bounded(b.displayName,80),note=bounded(b.conditionNote??'',300);
    if(firstSetup)ensure(!u.role,409,'profile_exists');
    ensure(name&&note!==null&&['patient','family'].includes(b.role)&&isLang(b.language),400,'invalid_profile');
    ensure(!u.role||b.role===u.role,409,'role_immutable');ensure(u.role||b.privacyAccepted===true,400,'privacy_required');ensure(b.role==='patient'||!note,400,'invalid_profile');
    const result=transaction(()=>{
     run('UPDATE users SET role=?,display_name=?,language=?,condition_note=?,privacy_ack_at=COALESCE(privacy_ack_at,?) WHERE id=?',b.role,name,b.language,note,b.privacyAccepted===true?now():null,u.id);
     if(b.role==='patient'&&!meds(u.id).length)run('INSERT INTO medications(patient_id,position) VALUES(?,1)',u.id);
     const saved=q('SELECT * FROM users WHERE id=?',u.id);
     if(!firstSetup)return {user:publicUser(saved)};
     return saved.role==='patient'?patientState(saved):familyState(saved);
    });
    return json(res,200,result);
   }
   if(path==='/api/medications'&&req.method==='POST'){
    const u=requireRole(req,'patient');
    const id=transaction(()=>{const list=meds(u.id);ensure(list.length<10,409,'medication_limit');return Number(run('INSERT INTO medications(patient_id,position) VALUES(?,?)',u.id,list.length+1).lastInsertRowid);});
    return json(res,201,patientState(u,id));
   }
   if(path==='/api/reminders/enable'&&req.method==='POST'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true),l=viewLabel(item);
    ensure(b.medicationId===item.id&&b.revision===item.revision,409,'stale_revision');
    ensure(l.ready,409,'reminder_blocked');ensure(validZone(b.zone)&&b.confirmed===true,400,'invalid_schedule');
    const time=l.fields.find(f=>f.key==='time').value,old=q('SELECT * FROM reminder_schedules WHERE medication_id=?',item.id);
    const starts=activeSchedule(item,old)&&old.zone===b.zone?old.starts:firstDate(clock(),b.zone,time);
    run('INSERT INTO reminder_schedules(medication_id,revision,zone,starts,enabled,label_time) VALUES(?,?,?,?,1,?) ON CONFLICT(medication_id) DO UPDATE SET revision=excluded.revision,zone=excluded.zone,starts=excluded.starts,enabled=1,label_time=excluded.label_time',item.id,item.revision,b.zone,starts,time);
    return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/reminders/disable'&&req.method==='POST'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true);
    ensure(b.medicationId===item.id&&b.revision===item.revision,409,'stale_revision');
    run('UPDATE reminder_schedules SET enabled=0 WHERE medication_id=?',item.id);return json(res,200,patientState(u,item.id));
   }
   if((path==='/api/reminders/dismiss'||path==='/api/reminders/claim')&&req.method==='POST'){
    const u=requireRole(req,'patient');
    ensure(Number.isSafeInteger(b.occurrenceId)&&b.occurrenceId>0,400,'invalid_schedule');
    const current=reminderState(u).find(r=>r.status==='due'&&r.occurrenceId===b.occurrenceId);ensure(current,404,'not_found');
    if(path.endsWith('/dismiss'))run('UPDATE reminder_occurrences SET dismissed=? WHERE id=? AND dismissed IS NULL',now(),b.occurrenceId);
    else{
     const r=run('UPDATE reminder_occurrences SET claimed=? WHERE id=? AND dismissed IS NULL AND claimed IS NULL',now(),b.occurrenceId);
     return json(res,200,{claimed:r.changes===1,reminders:reminderState(u)});
    }
    return json(res,200,{reminders:reminderState(u)});
   }
   if(path==='/api/label/ocr'&&req.method==='POST'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true);
    ensure(b.medicationId===item.id&&b.revision===item.revision,409,'stale_revision');
    ensure(isSample(b.sampleId),400,'invalid_sample');rate(req,path,12);ensure(activeOcr<2,429,'try_later');
    const blank={source:'ocr',sampleId:b.sampleId,ocrStatus:'scanning',reviewed:false,
     scores:Object.fromEntries(FIELDS.map(k=>[k,null])),ocrReasons:Object.fromEntries(FIELDS.map(k=>[k,'missing'])),...Object.fromEntries(FIELDS.map(k=>[k,'']))};
    // A scan first invalidates the old active label/report. Failure leaves the reminder paused.
    run('UPDATE medications SET payload=?,revision=revision+1 WHERE id=? AND patient_id=?',JSON.stringify(blank),item.id,u.id);
    const pendingRevision=item.revision+1;
    let next;activeOcr++;
    try{
     const fields=await recognize(b.sampleId);next={...blank,ocrStatus:'complete',scores:{},ocrReasons:{}};
     for(const key of FIELDS){
      const f=fields[key],score=f?.score;
      ensure(score===null||(Number.isInteger(score)&&score>=0&&score<=100),500,'ocr_failed');
      const readable=f.reason==='read'&&typeof f.value==='string'&&f.value.length>0&&f.value.length<=100&&score>=THRESHOLD;
      next[key]=readable?f.value:'';next.scores[key]=score;
      next.ocrReasons[key]=readable?'read':(['missing','low','conflict','invalid','unexpected'].includes(f.reason)?f.reason:'invalid');
     }
    }catch{next={...blank,ocrStatus:'failed'};}
    finally{activeOcr--;}
    const result=run('UPDATE medications SET payload=?,revision=revision+1 WHERE id=? AND patient_id=? AND revision=?',JSON.stringify(next),item.id,u.id,pendingRevision);
    ensure(result.changes===1,409,'stale_revision');return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/label/ocr/review'&&req.method==='POST'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true),current=getLabel(item);
    ensure(b.medicationId===item.id&&b.revision===item.revision,409,'stale_revision');
    ensure(current.label?.source==='ocr'&&current.label.ocrStatus==='complete'&&readLabel(current.label).fields.every(f=>f.readable),409,'reminder_blocked');
    ensure(b.reviewed===true,400,'review_required');
    if(!current.label.reviewed)run('UPDATE medications SET payload=?,revision=revision+1 WHERE id=? AND patient_id=?',JSON.stringify({...current.label,reviewed:true}),item.id,u.id);
    return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/label/manual'&&req.method==='POST'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true);
    ensure(b.medicationId===item.id&&b.revision===item.revision,409,'stale_revision');ensure(b.acknowledge===true,400,'review_required');
    const blank={source:'simulated',reviewed:false,scores:Object.fromEntries(FIELDS.map(k=>[k,null])),...Object.fromEntries(FIELDS.map(k=>[k,'']))};
    run('UPDATE medications SET payload=?,revision=revision+1 WHERE id=? AND patient_id=?',JSON.stringify(blank),item.id,u.id);return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/label'&&req.method==='PUT'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true),actual={source:'simulated',scores:{},reviewed:b.reviewed===true};
    ensure(getLabel(item).label?.source!=='ocr',409,'ocr_locked');
    // Legacy single-item clients omit revision; explicit multi-item writes must provide it.
    if(b.medicationId!==undefined||b.revision!==undefined)ensure(b.revision===item.revision,409,'stale_revision');
    for(const key of FIELDS){
     const raw=bounded(b[key]??'',key==='time'?5:100),score=b.scores?.[key];
     ensure(raw!==null,400,'invalid_field');ensure(score===null||(Number.isInteger(score)&&score>=0&&score<=100),400,'invalid_score');
     actual[key]=raw;actual.scores[key]=score;
    }
    // Any replacement opens a new check-in revision. Old events aren't exposed in the active timeline.
    run('UPDATE medications SET payload=?,revision=revision+1 WHERE id=? AND patient_id=?',JSON.stringify(actual),item.id,u.id);
    return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/label/scores'&&req.method==='PUT'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true),current=getLabel(item);
    ensure(current.label,409,'reminder_blocked');ensure(current.label.source!=='ocr',409,'ocr_locked');ensure(b.revision===current.revision,409,'stale_revision');
    const scores={};for(const key of FIELDS){const score=b.scores?.[key];ensure(score===null||(Number.isInteger(score)&&score>=0&&score<=100),400,'invalid_score');scores[key]=score;}
    const payload={...current.label,scores};run('UPDATE medications SET payload=?,revision=revision+1 WHERE id=? AND patient_id=?',JSON.stringify(payload),item.id,u.id);
    return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/checkin'&&req.method==='POST'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true),v=viewLabel(item);
    ensure(v.ready,409,'reminder_blocked');ensure(b.revision===v.revision,409,'stale_revision');
    ensure(isLang(b.language)&&typeof b.requestId==='string'&&/^[a-zA-Z0-9_-]{8,100}$/.test(b.requestId),400,'invalid_checkin');
    let kind,original;
    if(b.mode==='text'){
     original=bounded(b.text,200);ensure(original,400,'invalid_checkin');kind=classifyText(original,b.language);
    }else{
     ensure(b.mode==='button'&&['almost','later','negative','taken'].includes(b.choice),400,'invalid_checkin');
     ensure(b.choice!=='taken'||b.explicitSelfReport===true,400,'explicit_self_report_required');
     kind=b.choice;original=responseText(kind,b.language);
    }
    const prev=q('SELECT * FROM medication_events WHERE medication_id=? AND revision=? AND request_key=?',item.id,v.revision,b.requestId);
    if(prev){ensure(prev.kind===kind&&prev.original===original&&prev.locale===b.language,409,'request_conflict');return json(res,200,patientState(u,item.id));}
    run('INSERT INTO medication_events(medication_id,revision,request_key,kind,locale,original,at) VALUES(?,?,?,?,?,?,?)',item.id,v.revision,b.requestId,kind,b.language,original,now());
    return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/reset'&&req.method==='POST'){
    const u=requireRole(req,'patient'),item=selectMedication(u,b.medicationId,true);
    if(b.medicationId!==undefined||b.revision!==undefined)ensure(b.revision===item.revision,409,'stale_revision');
    ensure(getLabel(item).label?.ocrStatus!=='scanning',409,'ocr_in_progress');
    run('UPDATE medications SET revision=revision+1 WHERE id=? AND patient_id=?',item.id,u.id);return json(res,200,patientState(u,item.id));
   }
   if(path==='/api/invites'&&req.method==='POST'){
    const u=requireRole(req,'patient');selectMedication(u,b.medicationId);ensure(b.consent===true,400,'consent_required');ensure(emailOK(b.recipientEmail),400,'invalid_recipient');const recipient=b.recipientEmail.toLowerCase();
    ensure(recipient!==u.email,400,'invalid_recipient');rate(req,path,10);const code=token();
    transaction(()=>{
     run('DELETE FROM invites WHERE (patient_id=? AND recipient_email=?) OR expires<=?',u.id,recipient,clock());
     run('INSERT INTO invites(hash,patient_id,expires,recipient_email) VALUES(?,?,?,?)',digest(code),u.id,clock()+INVITE_TTL,recipient);
    });
    return json(res,201,{invitation:code,expiresInMinutes:30,scope:'checkin_status_and_history',pendingInvites:patientState(u,b.medicationId).pendingInvites});
   }
   if(path==='/api/invites/cancel'&&req.method==='POST'){
    const u=requireRole(req,'patient');selectMedication(u,b.medicationId);ensure(emailOK(b.recipientEmail),400,'invalid_recipient');
    run('DELETE FROM invites WHERE patient_id=? AND recipient_email=?',u.id,b.recipientEmail.toLowerCase());
    return json(res,200,patientState(u,b.medicationId));
   }
   if(path==='/api/invites/accept'&&req.method==='POST'){
    const u=requireRole(req,'family');ensure(validToken(b.invitation),400,'invalid_invitation');
    transaction(()=>{const invite=q('SELECT * FROM invites WHERE hash=? AND expires>? AND recipient_email=?',digest(b.invitation),clock(),u.email);ensure(invite,400,'invalid_invitation');
     run('DELETE FROM invites WHERE hash=?',digest(b.invitation));
     run('INSERT INTO consents(patient_id,family_id,granted,revoked) VALUES(?,?,?,NULL) ON CONFLICT(patient_id,family_id) DO UPDATE SET granted=excluded.granted,revoked=NULL',invite.patient_id,u.id,now());});
    return json(res,200,familyState(u));
   }
   if(path==='/api/consents/revoke'&&req.method==='POST'){
    const u=requireRole(req,'patient');selectMedication(u,b.medicationId);ensure(Number.isInteger(b.id)&&b.id>0,400,'invalid_consent');
    transaction(()=>{
     const c=q('SELECT u.email FROM consents c JOIN users u ON u.id=c.family_id WHERE c.id=? AND c.patient_id=? AND c.revoked IS NULL',b.id,u.id);
     ensure(c,404,'not_found');
     run('UPDATE consents SET revoked=? WHERE id=? AND patient_id=? AND revoked IS NULL',now(),b.id,u.id);
     run('DELETE FROM invites WHERE patient_id=? AND recipient_email=?',u.id,c.email);
    });return json(res,200,patientState(u,b.medicationId));
   }
   throw error(404,'not_found');
  }catch(e){if(!res.headersSent)json(res,e.status||500,{error:e.status?e.message:'internal_error'});else res.end();}
 });
 let scheduler;
 server.on('listening',()=>{scheduler=setInterval(()=>{try{tickReminders();}catch{ /* next poll retries; never infer intake */ }},reminderInterval);scheduler.unref();});
 server.on('close',()=>{clearInterval(scheduler);db.close();});
 return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||8787);ensure(Number.isInteger(port)&&port>0&&port<=65535,400,'invalid_port');
 const hostedDemo=process.env.CARELOOP_HOSTED_DEMO==='1';
 const hostedOrigin=hostedDemo?(process.env.CARELOOP_PUBLIC_ORIGIN||(process.env.RAILWAY_PUBLIC_DOMAIN?'https://'+process.env.RAILWAY_PUBLIC_DOMAIN:null)):null;
 const server=createCareLoop({dbPath:process.env.CARELOOP_DB||'data/careloop.sqlite',hostedDemo,hostedOrigin});
 server.listen(port,hostedDemo?'0.0.0.0':'127.0.0.1',()=>console.log('CareLoop synthetic-data prototype: '+(hostedDemo?'hosted trial':'local only')+' port '+port));
}
