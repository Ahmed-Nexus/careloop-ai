import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createCareLoop} from '../src/server.js';
import {mkdtemp,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import https from 'node:https';
import http from 'node:http';
const dir=await mkdtemp(join(tmpdir(),'careloop-hosted-browser-'));
let backend,proxy,browser;
const listen=s=>new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res);});
const close=s=>s&&new Promise(r=>s.close(r));
try{
 let base=process.env.CARELOOP_LIVE_URL;
 if(!base){
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem'),'-days','1','-subj','/CN=127.0.0.1'],{stdio:'ignore'});
  proxy=https.createServer({key:await readFile(join(dir,'key.pem')),cert:await readFile(join(dir,'cert.pem'))},(req,res)=>{
   const upstream=http.request({hostname:'127.0.0.1',port:backend.address().port,path:req.url,method:req.method,headers:{...req.headers,'x-forwarded-proto':'https'}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});upstream.on('error',()=>res.destroy());req.pipe(upstream);
  });
  await listen(proxy);base='https://127.0.0.1:'+proxy.address().port;
  backend=createCareLoop({dbPath:join(dir,'db.sqlite'),hostedDemo:true,hostedOrigin:base});await listen(backend);
 }
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({locale:'fr-FR',isMobile:true,hasTouch:true,ignoreHTTPSErrors:!process.env.CARELOOP_LIVE_URL,viewport:{width:390,height:844}});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const field=n=>page.locator('main [name="'+n+'"]').first(),action=k=>page.locator('main [data-action="'+k+'"]').first();
 const email='judge-'+Date.now()+'@example.test',password='Synthetic-only-password-123!';
 await page.goto(base);
 const menu=page.locator('#languageMenu');
 assert.equal(await menu.inputValue(),'fr');
 assert.equal(await page.locator('#languages button').count(),0);
 assert.equal(await page.locator('main form').first().getAttribute('autocomplete'),'off');
 assert.equal(await field('email').getAttribute('autocomplete'),'off');
 assert.equal(await field('password').getAttribute('autocomplete'),'off');
 assert.match(await page.locator('.autofill-warning').innerText(),/identifiants personnels/);
 await action('signUp').click();
 await field('email').fill(email);await field('password').fill(password);await field('synthetic').check();await page.locator('form [data-action=signUp]').click();
 await page.locator('.mailbox-panel summary').click();await field('mailPassword').fill(password);
 await action('demoMailbox').click();await page.waitForFunction(()=>document.querySelector('input[name=token]')?.value?.length===64);
 await mkdir('browser-artifacts',{recursive:true});
 // Hide one-time code from evidence.
 await field('token').evaluate(e=>e.type='password');
 await page.screenshot({path:'browser-artifacts/20-hosted-verification.png',fullPage:true});
 await page.locator('form [data-action=verify]').click();
 await page.locator('form [data-action=signIn]').waitFor();await field('email').fill(email);await field('password').fill(password);await page.locator('form [data-action=signIn]').click();
 await page.locator('input[name=role][value=patient]').check();await action('continue').click();await field('displayName').fill('Synthetic judge patient');await field('conditionNote').fill('Fiction only');await field('privacyAccepted').check();
 if(!process.env.CARELOOP_LIVE_URL){
  // No save, then a committed save whose response is lost. Never replay a mutation.
  await page.route('**/api/onboarding',route=>route.abort(),{times:1});
  await action('finishSetup').click();await page.locator('#notice.error:visible').waitFor();
  assert.match(await page.locator('#notice').innerText(),/Profil non enregistré/);
  assert.equal(await field('displayName').inputValue(),'Synthetic judge patient');
  assert.equal(await field('conditionNote').inputValue(),'Fiction only');
  assert.ok(await field('privacyAccepted').isChecked());
  await page.route('**/api/onboarding',async route=>{
   const saved=await route.fetch();assert.equal(saved.status(),200);await route.abort();
  },{times:1});
 }
 await action('finishSetup').click();
 await page.locator('[data-action=nav-today]').waitFor();
 assert.ok((await context.cookies()).some(c=>c.name==='careloop_session'&&c.secure&&c.httpOnly));
 await menu.selectOption('ar');
 if(!process.env.CARELOOP_LIVE_URL){
  await page.route('**/api/dashboard',route=>route.abort(),{times:1});
  await page.reload();await action('refresh').click();
  await page.locator('[data-action=nav-today]').waitFor();
  assert.equal(await menu.inputValue(),'ar');
  const dash=await (await context.request.get(base+'/api/dashboard')).json();
  assert.equal(dash.medications.length,1);assert.equal(dash.checkin.status,'waiting');
  for(const [device,expected] of [['ar-MA','ar'],['es-ES','es'],['de-DE','en']]){
   const c=await browser.newContext({locale:device,ignoreHTTPSErrors:true,viewport:{width:320,height:720}});
   const p=await c.newPage();await p.goto(base);
   assert.equal(await p.locator('#languageMenu').inputValue(),expected);
   assert.equal(await p.locator('html').getAttribute('dir'),expected==='ar'?'rtl':'ltr');
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await c.close();
  }
  console.log('PASS blocked save, retained form, lost response recovery, dashboard retry, no duplicate, FR/AR/ES and fallback EN');
 }
 assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
 await page.screenshot({path:'browser-artifacts/21-hosted-mobile-rtl.png',fullPage:true});
 assert.deepEqual(errors,[]);console.log('PASS hosted Chromium signup, private synthetic mailbox, verification, secure session, onboarding, mobile RTL; '+(process.env.CARELOOP_LIVE_URL?'live HTTPS':'local test TLS proxy'));
}finally{await browser?.close();await close(proxy);await close(backend);await rm(dir,{recursive:true,force:true});}
