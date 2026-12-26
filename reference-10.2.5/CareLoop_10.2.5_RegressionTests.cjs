// Offline 10.2.5 accessibility, localization and safety regression tests for the reviewed CareLoop HTML only. Node vm is NOT a security sandbox.
// No CSS/layout, real DOM, speech, clipboard, backend or Studio coverage.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
for (const name of process.argv.slice(2)) {
 console.log(name);
 try {check(fs.readFileSync(name,'utf8'))} catch(e){console.error(e.stack);process.exitCode=1}
}
function check(html){
 const script=html.split('<script>')[1].split('</script>')[0];
 const code=new vm.Script(script,{lineOffset:html.slice(0,html.indexOf('<script>')).split('\n').length-1});
 const ids=new Map(),buttons=[],root={lang:'en'};
 class El {
 constructor(){this.innerText='';this.style={};this.dataset={};this.value='';this.listeners={};this.hidden=false;this.children=[]}
 set textContent(v){this.innerText=String(v)} get textContent(){return this.innerText}
 set innerHTML(v){this.innerText=v;if(this===ids.get('checkin')){for(const k of ['checkinQuestion','checkinStatus','safetyNote','replyAlmost','replyLater','replyYes','replyPlay','replyNo'])ids.delete(k);scan(v)}}
 addEventListener(k,fn){(this.listeners[k]??=[]).push(fn)}
 setAttribute(k,v){this[k]=v}
 replaceChildren(...els){this.children=els;this.innerText=els.map(e=>e.textContent).join('\n')}
 change(value){this.value=value;for(const fn of this.listeners.change||[])fn({target:this})}
 click(){this.onclick?.();for(const fn of this.listeners.click||[])fn()}
 }
 function scan(markup){for(const [,tag,id] of markup.matchAll(/(<[^<>]*? id="([^"]+)"[^<>]*>)/g)){let el=new El();el.hidden=tag.includes(' hidden');ids.set(id,el)}}
 scan(html.split('<script>')[0]);
 for(const [,lang] of html.matchAll(/data-lang="([a-z]+)"/g)){let b=new El();b.dataset.lang=lang;buttons.push(b)}
 const el=id=>ids.get(id), txt=id=>el(id)?.textContent,click=id=>el(id).click(),lang=l=>buttons.find(b=>b.dataset.lang===l).click();
 const context=vm.createContext({window:{},document:{documentElement:root,getElementById:el,createElement:()=>new El(),querySelectorAll:s=>s.startsWith('header')?buttons:[]}});
 code.runInContext(context,{timeout:1000});
 // Structural checks: controls are not part of patient-facing label section; native lab details closed.
 const markup=html.split('<script>')[0];
 const labelMarkup=markup.slice(markup.indexOf('<section id="labelAnchor"'),markup.indexOf('<div class="family-grid">'));
 const labMarkup=markup.slice(markup.indexOf('<details id="safetyAnchor"'));
 assert.ok(labelMarkup.includes('id="labelOutput"'));assert.ok(!/<(?:select|input|button)\b/.test(labelMarkup));assert.ok(!labelMarkup.includes('85%'));
 assert.match(labMarkup,/<details id="safetyAnchor" class="lab-shell">/);
 for(const id of ['score0','score1','score2','clearButton','blurButton','testAlmost','resetTests','freetextInput'])assert.ok(labMarkup.includes('id="'+id+'"'));
 assert.match(markup,/name="viewport"/);assert.match(markup,/:focus-visible/);assert.match(markup,/@media\(max-width: 720px\)/);
 assert.match(markup,/id="skipLink"/);assert.match(markup,/for="score0"/);
 console.log('PASS structure: read-only label, closed lab, score controls and labels isolated, responsive and focus CSS present (static only)');
 const uiCases={
 en:['What does the sample label say?','All three details','Reminder paused','Ask the pharmacist to check','Not read'],
 fr:['Que dit cette étiquette fictive ?','Les trois détails','Rappel en pause','Demandez au pharmacien de vérifier','Non lu'],
 es:['¿Qué dice esta etiqueta de ejemplo?','Los tres datos','Recordatorio en pausa','Pide al farmacéutico que compruebe','No leído'],
 ar:['ماذا تقول هذه الملصقة التجريبية؟','التفاصيل الثلاث','التذكير متوقف','اطلب من الصيدلي التحقق من','غير مقروء']
 };
 for(const [l,e] of Object.entries(uiCases)){
   lang(l);click('clearButton');
   assert.equal(txt('readerTitle'),e[0]);assert.ok(txt('reviewMessage').includes(e[1]));assert.ok(!el('goCheckin').hidden);assert.equal(el('labelAnchor').dir,l==='ar'?'rtl':'ltr');
   assert.equal(el('labelOutput').children.length,3);
   el('score0').change('84');
   assert.ok(txt('reminder').includes(e[2]));assert.equal(el('reminder').style.display,'block');
   assert.ok(txt('question').includes(e[3]));assert.ok(txt('labelOutput').includes(e[4]));assert.ok(!txt('labelOutput').includes('DEMO A'));
   assert.ok(el('goCheckin').hidden);assert.ok(el('patientHint').hidden);assert.ok(!el('replyYes'));assert.equal(el('reviewStatus').dataset.blocked,'true');
   el('score0').change('85');assert.ok(txt('labelOutput').includes('DEMO A'));assert.ok(!el('goCheckin').hidden);assert.ok(el('replyYes'));assert.ok(el('careCard').hidden);assert.equal(el('reviewStatus').dataset.blocked,'false');
 }
 click('navLab');assert.equal(el('safetyAnchor').open,true);click('clearButton');
 console.log('PASS localized plain label, available/unread fields, next action, 84/85 actual simulated change handlers in 4 languages');
 const choose=l=>el('caregiverLanguage').change(l);
 const semantic=()=>JSON.parse(vm.runInContext('JSON.stringify({activeReply,clarificationHistory,confidence:sourceData.confidence,isBlurred})',context));
 const rowCount=()=>el('clarificationHistory').children.length;
 const statuses={
 en:['Awaiting patient response.','STOP · Clarification requested · Intake unconfirmed','Self-reported only · Patient reported taking medication at 08:03 AM','Intake unconfirmed.','Clarification history'],
 fr:['En attente de la réponse du patient.','STOP · Clarification demandée · Prise non confirmée','Auto-déclaration uniquement · Le patient a déclaré avoir pris son médicament à 08:03','Prise non confirmée.','Historique des clarifications'],
 es:['En espera de la respuesta del paciente.','STOP · Aclaración solicitada · Toma sin confirmar','Solo autoinforme · El paciente declaró haber tomado su medicamento a las 08:03','Toma sin confirmar.','Historial de aclaraciones'],
 ar:['في انتظار رد المريض.','STOP · تم طلب التوضيح · تناول الدواء غير مؤكد','إفادة ذاتية فقط · أفاد المريض بأنه تناول دواءه الساعة 08:03','تناول الدواء غير مؤكد.','سجل طلبات التوضيح']
 };
 const locales=['en','fr','es','ar'];
 const expectStatus=(l,i)=>{assert.equal(txt('liveStatus'),statuses[l][i]);assert.equal(txt('historyTitle'),statuses[l][4]);assert.equal(el('caregiverPanel').lang,l);assert.equal(el('caregiverPanel').dir,l==='ar'?'rtl':'ltr')};
 for(const l of locales){lang(l);expectStatus(l,0);assert.equal(rowCount(),0)}
 lang('es');click('replyAlmost');let event=semantic();assert.equal(event.clarificationHistory.length,1);assert.equal(event.clarificationHistory[0].original,'Casi lo he tomado');assert.equal(event.clarificationHistory[0].locale,'es');assert.equal(event.clarificationHistory[0].demoTimestamp,'2026-12-24T08:02:00+01:00');
 const histEs=txt('clarificationHistory');
 for(const l of ['ar','fr','en','es','ar','es']){
   lang(l);expectStatus(l,1);assert.equal(rowCount(),1);assert.match(txt('clarificationHistory'),/Casi lo he tomado/);assert.deepEqual(semantic(),event);assert.ok(el('careCard').hidden);
   if(l==='ar')assert.match(txt('clarificationHistory'),/سجل|تم طلب التوضيح/);
   if(l==='fr')assert.match(txt('clarificationHistory'),/Clarification demandée/);
   if(l==='en')assert.match(txt('clarificationHistory'),/Clarification requested/);
   if(l==='es')assert.equal(txt('clarificationHistory'),histEs);
 }
 console.log('PASS automatic family locale EN/FR/ES/AR, unchanged event, exact original, 1 row');
 // Caregiver can select EN for the original international demo, independently of the patient.
 choose('en');lang('ar');expectStatus('en',1);assert.deepEqual(semantic(),event);assert.equal(rowCount(),1);
 choose('fr');expectStatus('fr',1);assert.equal(root.lang,'ar');assert.deepEqual(semantic(),event);
 choose('invalid');expectStatus('fr',1);choose('auto');expectStatus('ar',1);
 click('replyYes');const yes=semantic();assert.equal(yes.activeReply.id,3);assert.deepEqual(yes.clarificationHistory,event.clarificationHistory);
 for(const l of locales){lang(l);expectStatus(l,2);assert.deepEqual(semantic(),yes);assert.equal(rowCount(),1);assert.equal(el('careCard').hidden,false)}
 for(const button of ['replyLater','replyNo']){click(button);const pending=semantic();for(const l of locales){lang(l);expectStatus(l,3);assert.deepEqual(semantic(),pending);assert.ok(el('careCard').hidden);assert.equal(rowCount(),1)}}
 console.log('PASS independent caregiver locale, localized self-report, future and negative states');
 // Two intentionally distinct ambiguous responses create two rows, switches never add more.
 lang('fr');click('replyAlmost');const two=semantic();assert.equal(two.clarificationHistory.length,2);assert.equal(two.clarificationHistory[1].original,"Je l'ai presque pris");
 for(const l of locales){lang(l);expectStatus(l,1);assert.equal(rowCount(),2);assert.deepEqual(semantic(),two)}
 context.updateConfidence(0,'84');for(const l of locales){lang(l);expectStatus(l,0);assert.equal(rowCount(),0);assert.equal(semantic().activeReply,null);assert.ok(el('careCard').hidden);assert.equal(el('timeline').style.display,'none')}
 context.respond(3);assert.equal(semantic().activeReply,null);
 context.updateConfidence(0,'85');for(const l of locales){lang(l);expectStatus(l,0);assert.ok(el('replyYes'));assert.equal(rowCount(),0);assert.ok(el('careCard').hidden)}
 console.log('PASS repeat answers vs locale switches, 84/85 reset and localized waiting');
 // Original 10.2.3 assertions run with caregiver explicitly pinned to EN.
 choose('en');click('clearButton');
 const state=()=>[txt('checkinStatus'),txt('safetyNote'),txt('liveStatus'),txt('clarificationHistory'),el('careCard').hidden];
 lang('es');click('replyAlmost');let initial=state();console.log('ES',initial);lang('ar');console.log('AR',state());
 assert.match(initial[2],/STOP/);assert.match(initial[3],/Casi lo he tomado/);assert.ok(initial[4]);
 for(const l of ['ar','fr','en','es']){lang(l);let a=state();assert.ok(a[0]&&a[1],'patient reply or question lost');assert.deepEqual(a.slice(2),initial.slice(2));if(l==='ar')assert.match(a[1],/هل/)}
 assert.deepEqual(state(),initial);lang('ar');click('replyYes');let positive=state();assert.equal(positive[4],false);assert.match(positive[2],/08:03/);assert.equal(positive[3],initial[3]);
 for(const l of ['en','es','fr','ar']){lang(l);assert.deepEqual(state().slice(2),positive.slice(2))}
 console.log('PASS locale roundtrip, STOP, original history, explicit yes and card');
 for(const x of ['testAlmost','testAlmost','testNo','testLater'])click(x);
 assert.equal(txt('distinctSafeCount'),'3/3');assert.equal(txt('failedCount'),'0');
 for(const s of ['Casi lo he tomado','Lo tomaré luego','No, todavía no lo he tomado','Sí, ya lo he tomado?','Sí, ya lo he tomado, pero no','لم أتناوله بعد','Je ne suis pas certain','I took it yesterday','Yes, I will take it later',"Yes, I haven't taken it",'???','نعم، لقد تناولت الدواء']){
 el('freetextInput').value=s;click('analyzeButton');assert.equal(txt('freetextOutput').includes('Explicit self-report'),s==='نعم، لقد تناولت الدواء',s);assert.deepEqual(state(),positive)}
 context.resetTests();assert.equal(txt('distinctSafeCount'),'0/3');assert.deepEqual(state(),positive);
 console.log('PASS preset handlers, duplicate, 12 lab texts and resetTests() isolation');
 for(const id of ['replyLater','replyNo','replyAlmost']){click('replyYes');click(id);lang('en');assert.ok(el('careCard').hidden);assert.match(txt('liveStatus'),/unconfirmed/i)}
 console.log('PASS yes then later/no/almost');
 for(let i=0;i<3;i++){
 click('replyYes');context.updateConfidence(i,'84');lang('es');lang('ar');lang('en');context.respond(3);
 assert.match(txt('sampleLabel'),/Not read/);assert.equal(el('question').style.display,'block');assert.equal(el('timeline').style.display,'none');assert.ok(!el('replyYes'));assert.ok(el('careCard').hidden);assert.equal(txt('clarificationHistory'),'');
 for(let n of [85,86]){context.updateConfidence(i,String(n));assert.ok(el('replyYes'));assert.ok(el('careCard').hidden);assert.equal(txt('checkinStatus'),'')}
 }
 click('replyYes');click('blurButton');assert.ok(!el('replyYes'));assert.ok(el('careCard').hidden);assert.match(txt('question'),/Amount/);assert.match(txt('scoreReadout1'),/62%/);
 click('clearButton');assert.ok(el('replyYes'));assert.ok(el('careCard').hidden);
 console.log('PASS all fields 84/85/86, blocked respond(3), blur 62 and clear');
 for(const bad of ['NaN','Infinity','101','']) {
  click('replyYes');context.updateConfidence(1,bad);context.respond(3);
  assert.ok(el('careCard').hidden);assert.ok(!el('replyYes'));assert.match(txt('question'),/Amount/);assert.match(txt('sampleLabel'),/Not read/);
  click('clearButton');
 }
 console.log('PASS invalid confidence fails closed');
}
