import test from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createCareLoop} from '../src/server.js';
test('hosted synthetic mode: origin/TLS gates, private demo mailbox, secure cookie, fake-only accounts',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'careloop-hosted-'));
 const origin='https://careloop.example.test';
 const server=createCareLoop({dbPath:join(dir,'test.sqlite'),hostedDemo:true,hostedOrigin:origin});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});});
 const base='http://127.0.0.1:'+server.address().port;
 async function req(path,body,override={}){
  return new Promise((resolve,reject)=>{
   const data=body?JSON.stringify(body):null;
   const r=http.request(base+path,{method:body?'POST':'GET',headers:{Host:'careloop.example.test','X-Forwarded-Proto':'https',Origin:origin,...(body?{'Content-Type':'application/json','X-CareLoop-Request':'1','Content-Length':Buffer.byteLength(data)}:{}),...override}},res=>{
    let value='';res.on('data',c=>value+=c);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(value),cookie:res.headers['set-cookie']?.[0]}));
   });r.on('error',reject);r.end(data);
  });
 }
 assert.equal((await req('/healthz',null,{Host:'health.railway.internal'})).status,200);
 assert.equal((await req('/api/me',null,{Host:'evil.test'})).status,403);
 assert.equal((await req('/api/me',null,{'X-Forwarded-Proto':'http'})).status,403);
 assert.equal((await req('/api/me')).body.hostedDemo,true);
 const b={email:'trial@example.test',password:'Fictional-password-123!',language:'en',synthetic:true};
 assert.equal((await req('/api/register',b,{Origin:'https://evil.test'})).status,403);
 assert.equal((await req('/api/register',{...b,email:'real@example.com'})).status,400);
 const r=await req('/api/register',b);assert.equal(r.status,201);assert.equal('token' in r.body,false);
 assert.equal((await req('/api/login',b)).status,403);
 assert.equal((await req('/api/demo/mailbox',{...b,password:'wrong-password'})).status,401);
 const m=await req('/api/demo/mailbox',b);assert.equal(m.status,200);assert.equal(m.body.realEmail,false);
 assert.match(m.body.token,/^[a-f0-9]{64}$/);
 assert.equal((await req('/api/verify',{email:b.email,token:m.body.token})).status,200);
 assert.equal((await req('/api/verify',{email:b.email,token:m.body.token})).status,400);
 assert.equal((await req('/api/demo/mailbox',b)).status,400);
 const login=await req('/api/login',b);assert.equal(login.status,200);assert.match(login.cookie,/; Secure/);assert.match(login.cookie,/HttpOnly/);

 const auth={Cookie:login.cookie.split(';')[0]};
 const profile={role:'patient',displayName:'Synthetic patient',conditionNote:'Fiction only',language:'fr',privacyAccepted:true};
 const setup='/api/onboarding';
 assert.equal((await req(setup,profile)).status,401);
 assert.equal((await req(setup,profile,{...auth,Origin:'https://evil.test'})).status,403);
 assert.equal((await req(setup,{...profile,privacyAccepted:false},auth)).status,400);
 assert.equal((await req('/api/dashboard',null,auth)).status,409);
 const created=await req(setup,profile,auth);
 assert.equal(created.status,200);
 assert.equal(created.body.user.language,'fr');
 assert.equal(created.body.medications.length,1);
 assert.equal(created.body.checkin.status,'waiting');
 assert.equal(created.body.label.ready,false);
 assert.equal((await req(setup,{...profile,displayName:'Duplicate'},auth)).status,409);
 const saved=await req('/api/dashboard',null,auth);
 assert.equal(saved.body.user.displayName,profile.displayName);
 assert.equal(saved.body.medications.length,1);
 const family={...b,email:'synthetic-family@example.test'};
 assert.equal((await req('/api/register',family)).status,201);
 const mail=await req('/api/demo/mailbox',family);
 assert.equal((await req('/api/verify',{email:family.email,token:mail.body.token})).status,200);
 const familyAuth={Cookie:(await req('/api/login',family)).cookie.split(';')[0]};
 assert.equal((await req(setup,{...profile,role:'family'},familyAuth)).status,400);
 const result=await req(setup,{...profile,role:'family',conditionNote:''},familyAuth);
 assert.equal(result.status,200);assert.deepEqual(result.body.patients,[]);
});
