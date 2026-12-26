import {t, locales} from './i18n.js';
import {FIELDS, classifyText, checkinStatus, responseText} from './safety.js';
const $=id=>document.getElementById(id);
const state={hostedDemo:false,reminders:null,reminderEpoch:0,notificationEnabled:false,recognition:null,speechEpoch:0,ocrSample:'clear',ocrScanning:false,lang:'en',user:null,view:'today',auth:'signin',dashboard:null,verification:null,onboard:{step:1,role:null,name:'',note:'',privacy:false},invite:null,lab:{results:new Map()},busy:false,lastSync:null,refreshError:false};
// Earlier versions cached even automatic account defaults. Only pin an explicit choice.
const languageKey='careloop-language-choice';
function deviceLanguage(){
 for(const value of [...(navigator.languages||[]),navigator.language]){
  const code=String(value).toLowerCase().split(/[-_]/)[0];
  if(Object.hasOwn(locales,code))return code;
 }
 return 'en';
}
state.lang=deviceLanguage();
try{const v=localStorage.getItem(languageKey);if(Object.hasOwn(locales,v))state.lang=v;}catch{}
const tr=k=>t(state.lang,k);
const tag=(name,attrs={},...children)=>{
 const e=document.createElement(name);
 for(const [k,v] of Object.entries(attrs)){
  if(v==null||v===false)continue;
  if(k==='class')e.className=v;
  else if(k==='text')e.textContent=v;
  else if(k.startsWith('on'))e.addEventListener(k.slice(2),v);
  else if(k==='value')e.value=v;
  else if(k==='checked')e.checked=!!v;
  else if(k==='disabled')e.disabled=!!v;
  else e.setAttribute(k,v===true?'':v);
 }
 for(const c of children.flat(Infinity))if(c!==null&&c!==undefined&&c!==false)e.append(c instanceof Node?c:document.createTextNode(String(c)));
 return e;
};
const el=(name,cls,...children)=>tag(name,{class:cls},...children);
const text=(name,key,cls='')=>el(name,cls,tr(key));
const button=(key,action,cls='primary',attrs={})=>tag('button',{type:'button',class:cls,'data-action':key,onclick:action,...attrs},tr(key));
const panel=(title,...content)=>el('section','panel',text('h2',title),...content);
const hint=key=>text('p',key,'hint');
const field=(key,input)=>tag('label',{class:'field'},tag('span',{},tr(key)),input);
const control=(type,name,value='',attrs={})=>tag('input',{type,name,value,required:true,...attrs});
const statusBadge=status=>el('span','status '+status,tr(status));
const timeString=(iso,locale=state.lang)=>{try{return new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(iso))+' UTC';}catch{return iso;}};
function flash(message,kind='info'){
 const n=$('notice');n.hidden=false;n.className='notice '+kind;n.textContent=message;
 if(kind==='error')n.setAttribute('role','alert');else n.setAttribute('role','status');
}
function clearNotice(){$('notice').hidden=true;}
async function api(path,method='GET',data){
 const cfg={method,credentials:'same-origin'};
 const d=state.dashboard;
 if(d?.medicationId){
  if(path==='/dashboard')path+='?medicationId='+d.medicationId;
  if(['/label','/label/scores','/label/ocr','/label/ocr/review','/label/manual','/checkin','/reset','/reminders/enable','/reminders/disable','/invites','/invites/cancel','/consents/revoke'].includes(path)){
   data={...data,medicationId:d.medicationId};
   if(['/label','/label/scores','/label/ocr','/label/ocr/review','/label/manual','/checkin','/reset','/reminders/enable','/reminders/disable'].includes(path))data.revision=d.label.revision;
  }
 }
 if(method!=='GET'){cfg.headers={'Content-Type':'application/json','X-CareLoop-Request':'1'};cfg.body=JSON.stringify(data??{});}
 const timed=method==='GET'||path==='/onboarding';
 const controller=new AbortController();
 const timeout=timed?setTimeout(()=>controller.abort(),15000):null;
 try{
  const response=await fetch('/api'+path,{...cfg,signal:controller.signal});
  const result=await response.json().catch(()=>null);
  if(!response.ok)throw Object.assign(new Error(result?.error||'noNetwork'),{status:response.status});
  if(!result||typeof result!=='object')throw new Error('noNetwork');
  return result;
 }catch(e){if(e.status)throw e;throw new Error('noNetwork');}
 finally{clearTimeout(timeout);}
}
function setBusy(value){
 state.busy=value;$('main').setAttribute('aria-busy',String(value));
 $('logout').disabled=value;
 if($('languageMenu'))$('languageMenu').disabled=value;
 // Temporarily prevent repeated submissions, including from keyboard.
 for(const b of document.querySelectorAll('button[data-action], form button[type=submit]')){
  if(value&&!b.disabled){b.disabled=true;b.dataset.busyDisabled='1';}
  else if(!value&&b.dataset.busyDisabled){b.disabled=false;delete b.dataset.busyDisabled;}
 }
}
function clearSession(){stopVoice();state.reminders=null;state.reminderEpoch++;state.notificationEnabled=false;
 state.user=null;state.dashboard=null;state.ocrSample='clear';state.ocrScanning=false;state.invite=null;state.verification=null;state.onboard={step:1,role:null,name:'',note:'',privacy:false};
 state.lab.results.clear();state.auth='signin';state.view='today';state.lastSync=null;state.refreshError=false;
}
async function perform(fn){
 if(state.busy)return;
 setBusy(true);clearNotice();
 try{await fn();}
 catch(e){
  if(e.status===401&&state.user){clearSession();render();}
  else if(e.message==='stale_revision'){try{await refresh();}catch{}}
  const msg=tr(e.message);flash(msg===e.message&&e.message!=='error'?tr('error'):msg,'error');
 }
 finally{setBusy(false);}
}
const reviewView=()=>state.dashboard?.label?.source==='ocr'?'ocr':'review';
const reviewButton=klass=>button(reviewView()==='ocr'?'openOcr':'review',()=>navigate('review'),klass);
function navigate(view){if(state.busy)return;if(view==='review')view=reviewView();stopVoice();state.view=view;if(view==='ocr'||view==='review')state.ocrSample=state.dashboard?.label?.sampleId??'clear';clearNotice();render();$('main').focus({preventScroll:true});}
function updateDashboard(d){stopVoice();state.reminderEpoch++;state.reminders=d.reminders??null;if(state.invite&&!d.pendingInvites?.some(p=>p.email===state.invite.email))state.invite=null;state.dashboard=d;state.user=d.user;if(state.view==='review'&&d.label?.source==='ocr')state.view='ocr';state.lastSync=new Date().toISOString();state.refreshError=false;render();}
async function refresh(){
 try{updateDashboard(await api('/dashboard'));}
 catch(e){
  // Never present a previously fetched family record as current after failure.
  if(state.user?.role==='family'||(!state.dashboard&&state.user?.role)){state.dashboard=null;state.refreshError=true;render();}
  throw e;
 }
}
// Language selection is a view-only change. Preserve unsaved controls in the
// same rendered form (including the reply), not in storage or on the server.
function locale(lang){
 if(!locales[lang]||lang===state.lang||state.busy)return;
 const selector='main input[name], main textarea[name], main select[name]';
 const draft=[...document.querySelectorAll(selector)].map(e=>({name:e.name,type:e.type,value:e.value,checked:e.checked}));
 stopVoice();state.lang=lang;try{localStorage.setItem(languageKey,lang);}catch{}
 render();
 for(const [i,e] of [...document.querySelectorAll(selector)].entries()){
  const old=draft[i];if(!old||e.name!==old.name||e.type!==old.type||e.name==='preferredLanguage')continue;
  if(['checkbox','radio'].includes(e.type))e.checked=old.checked;
  else if(!e.readOnly)e.value=old.value;
 }
 const role=document.querySelector('main input[name=role]:checked');
 if(role)role.dispatchEvent(new Event('change',{bubbles:true}));
 document.querySelector('#languageMenu')?.focus({preventScroll:true});
}
function renderLanguage(){
 document.documentElement.lang=state.lang;document.documentElement.dir=state.lang==='ar'?'rtl':'ltr';
 document.title='CareLoop AI · '+tr(state.user?.role?state.view:state.user?'setup':state.auth==='signup'?'signUp':state.auth==='verify'?'verify':state.auth==='resend'?'resend':'signIn');$('skip').textContent=tr('skip');$('footer').textContent=tr('footer');$('demoBadge').textContent=tr('demo');
 $('languages').setAttribute('aria-label',tr('language'));$('navigation').setAttribute('aria-label',tr('navigation'));
 $('languages').replaceChildren(tag('select',{id:'languageMenu',class:'lang',dir:state.lang==='ar'?'rtl':'ltr','aria-label':tr('language'),onchange:e=>locale(e.target.value)},
  ...Object.entries(locales).map(([code,label])=>tag('option',{lang:code,value:code,selected:code===state.lang},label))));
 $('logout').hidden=!state.user;$('logout').textContent=tr('signOut');
}
function header(title,subtitle,action){
 return el('div','page-head',el('div','',el('h1','',title),el('p','subtitle',subtitle)),action);
}
function form(content,handler,submitKey){
 const f=tag('form',{class:'form',onsubmit:e=>{e.preventDefault();const data=new FormData(f);perform(()=>handler(data));}},content,tag('button',{type:'submit',class:'primary','data-action':submitKey},tr(submitKey)));
 return f;
}
function credentialsForm(content,handler,submitKey){
 const f=form(content,handler,submitKey);
 if(state.hostedDemo)f.setAttribute('autocomplete','off');
 return f;
}
const credentialsAutocomplete=value=>state.hostedDemo?'off':value;
function authScreen(){
 const hero=el('section','auth-hero',el('div','hero-mark','♥'),text('h1','authHero'),text('p','slogan','slogan'),text('p','authLead'),el('div','hero-feature',el('span','hero-dot','✓'),text('span','labelTitle')),el('div','hero-feature',el('span','hero-dot','✓'),text('span','selfReport')),el('div','hero-feature',el('span','hero-dot','✓'),text('span','roleFamily')));
 let card;
 if(state.auth==='verify'){
  const v=state.verification??{email:''};
  card=panel('verify',hint(state.hostedDemo?'hostedVerifyLead':'verifyLead'),
   credentialsForm([field('email',control('email','email',v.email,{autocomplete:credentialsAutocomplete('username'),maxlength:120})),field('token',control('text','token','',{autocomplete:'one-time-code',maxlength:64,dir:'ltr'}))],async fd=>{
    await api('/verify','POST',{email:fd.get('email'),token:fd.get('token').trim()});state.verification=null;state.auth='signin';render();document.querySelector('main input[name=email]')?.focus();flash(tr('verified'));
   },'verify'),
   state.hostedDemo?el('details','mailbox-panel',tag('summary',{},tr('demoMailbox')),hint('demoMailboxHelp'),
    credentialsForm([field('email',control('email','mailEmail',v.email,{autocomplete:credentialsAutocomplete('username'),maxlength:120})),field('password',control('password','mailPassword','',{autocomplete:credentialsAutocomplete('current-password'),maxlength:128}))],async fd=>{
     const message=await api('/demo/mailbox','POST',{email:fd.get('mailEmail'),password:fd.get('mailPassword')});
     state.verification={email:fd.get('mailEmail')};render();const input=document.querySelector('main input[name=token]');input.value=message.token;input.focus();flash(tr('demoCodeReady'));
    },'demoMailbox')):null,
   el('div','auth-switch',button('resend',()=>{state.verification={email:document.querySelector('main input[name=email]').value};state.auth='resend';render();},'text-button'),button('signIn',()=>{state.auth='signin';state.verification=null;render();},'text-button')));
 }else if(state.auth==='resend'){
  card=panel('resend',hint('resendHelp'),
   credentialsForm([field('email',control('email','email',state.verification?.email??'',{autocomplete:credentialsAutocomplete('username'),maxlength:120})),field('password',control('password','password','',{autocomplete:credentialsAutocomplete('current-password'),maxlength:128}))],async fd=>{
    const email=fd.get('email');await api('/verification/resend','POST',{email,password:fd.get('password')});state.verification={email};state.auth='verify';render();flash(tr(state.hostedDemo?'demoMessageReady':'verificationSent'));
   },'resend'),button('verify',()=>{state.auth='verify';render();},'text-button'));
 }else{
  const register=state.auth==='signup';
  const authFields=[field('email',control('email','email','',{placeholder:'alex@example.test',autocomplete:credentialsAutocomplete('username'),maxlength:120})),field('password',control('password','password','',{minlength:register?12:1,maxlength:128,autocomplete:credentialsAutocomplete(register?'new-password':'current-password'),placeholder:' '}))];
  if(register)authFields.push(tag('label',{class:'check'},tag('input',{type:'checkbox',name:'synthetic',required:true}),tr('agree')));
  card=panel(register?'signUp':'signIn',hint(state.hostedDemo?'hostedSecureNote':'secureNote'),
   credentialsForm(authFields,async fd=>{
    const email=fd.get('email'),password=fd.get('password');
    if(register){await api('/register','POST',{email,password,language:state.lang,synthetic:fd.get('synthetic')==='on'});state.verification={email};state.auth='verify';render();flash(tr(state.hostedDemo?'demoMessageReady':'verificationSent'));}
    else{try{const result=await api('/login','POST',{email,password});state.user=result.user;state.view='today';state.verification=null;if(state.user.role)await refresh();else render();}
     catch(e){if(e.message==='verify_first'){state.verification={email};state.auth='verify';render();}throw e;}}
   },register?'signUp':'signIn'),
   el('div','auth-switch',tr(register?'accountExists':'noAccount'),button(register?'signIn':'signUp',()=>{state.auth=register?'signin':'signup';render();},'text-button')),
   state.hostedDemo&&!register?el('details','access-help',tag('summary',{},tr('lostAccess')),hint('lostAccessHelp')):null,
   !register?button('verify',()=>{state.auth='verify';render();},'text-button'):null);
 }
 return el('div','auth-grid',hero,el('div','auth-card',state.hostedDemo?el('div','autofill-warning',text('strong','autofillWarning')):null,card));
}
async function finishSetup(profile){
 const id=state.user.id;
 let dashboard;
 try{
  dashboard=await api('/onboarding','POST',profile);
  if(!dashboard.user?.role)throw new Error('noNetwork');
 }catch(e){
  if(e.message!=='noNetwork'&&e.message!=='profile_exists'&&!(e.status>=500))throw e;
  // A response may have been lost after commit. Reconcile by reading only.
  const {user}=await api('/me');
  if(user?.id!==id)throw Object.assign(new Error('session_expired'),{status:401});
  if(!user.role)throw new Error('setupRetry');
  dashboard=await api('/dashboard');
 }
 if(dashboard.user?.id!==id)throw Object.assign(new Error('session_expired'),{status:401});
 state.onboard={step:1,role:null,name:'',note:'',privacy:false};
 state.view='today';updateDashboard(dashboard);
 $('main').focus();flash(tr('success'));
}
function onboardingScreen(){
 const o=state.onboard;
 const steps=tag('ol',{class:'onboarding-steps','aria-label':tr('setup')},
  ...['chooseRole','profileDetails'].map((k,i)=>tag('li',{'aria-current':o.step===i+1?'step':null,class:o.step===i+1?'current':''},tr(k))));
 let content;
 if(o.step===1){
  const roles=tag('fieldset',{class:'role-fieldset'},tag('legend',{},tr('role')),
   el('div','role-options',...['patient','family'].map(r=>tag('label',{class:'role-option'},tag('input',{type:'radio',name:'role',value:r,checked:o.role===r,required:true}),el('div','',el('strong','',tr(r)),text('p',r==='patient'?'rolePatient':'roleFamily','hint'))))));
  content=form([field('language',tag('select',{name:'preferredLanguage',onchange:e=>locale(e.target.value)},...Object.entries(locales).map(([l,label])=>tag('option',{value:l,selected:l===state.lang,lang:l},label)))),roles],async fd=>{
   o.role=fd.get('role');o.step=2;render();document.querySelector('main input[name=displayName]')?.focus();
  },'continue');
 }else{
  const f=form([field('displayName',control('text','displayName',o.name,{maxlength:80,autocomplete:'off'})),o.role==='patient'?field('condition',tag('textarea',{name:'conditionNote',maxlength:300,rows:3},o.note)):null,o.role==='patient'?hint('conditionHelp'):null,
   el('div','callout',text('strong','privacyTitle'),hint('privacyHelp')),
   tag('label',{class:'check'},tag('input',{type:'checkbox',name:'privacyAccepted',required:true,checked:o.privacy}),tr('privacyAccept'))],async fd=>{
    await finishSetup({displayName:fd.get('displayName'),role:o.role,language:state.lang,conditionNote:o.role==='patient'?fd.get('conditionNote'):'',privacyAccepted:fd.get('privacyAccepted')==='on'});
   },'finishSetup');
  content=el('div','onboard-content',f,button('back',()=>{const fd=new FormData(f);o.name=fd.get('displayName');o.note=fd.get('conditionNote')??'';o.privacy=fd.get('privacyAccepted')==='on';o.step=1;render();},'secondary'));
 }
 return el('div','narrow',header(tr('setup'),tr('setupLead')),steps,panel(o.step===1?'chooseRole':'profileDetails',content));
}
function profileScreen(){
 const u=state.user;const chosen=u.role??'patient';
 const role=tag('div',{class:'role-options',role:'group','aria-label':tr('role')},
  ...['patient','family'].map(r=>tag('label',{class:'role-option'},tag('input',{type:'radio',name:'role',value:r,checked:r===chosen,disabled:!!u.role}),el('div','',el('strong','',tr(r)),text('p',r==='patient'?'rolePatient':'roleFamily','hint')))));
 const note=tag('textarea',{name:'conditionNote',maxlength:300,rows:3},u.conditionNote??'');
 const noteField=el('div','',field('condition',note),hint('conditionHelp'));
 const f=form([field('displayName',control('text','displayName',u.displayName??'',{maxlength:80})),text('h3','role'),role,noteField],async fd=>{
  const selected=u.role||fd.get('role');const d=await api('/profile','PUT',{displayName:fd.get('displayName'),role:selected,language:state.lang,conditionNote:selected==='patient'?fd.get('conditionNote'):''});
  state.user=d.user;state.view='today';await refresh();flash(tr('success'));
 },u.role?'save':'continue');
 const syncNote=()=>{const selection=u.role||f.querySelector('input[name=role]:checked')?.value;noteField.hidden=selection!=='patient';};
 role.addEventListener('change',syncNote);syncNote();
 return el('div','narrow',header(tr('setup'),tr('setupLead')),panel('profile',f));
}
function statusText(kind){return tr(checkinStatus(kind));}
function historyList(check){
 if(!check?.history?.length)return hint('emptyHistory');
 return el('ol','history',check.history.slice().reverse().map(e=>el('li','event',
   el('div','event-top',statusBadge(checkinStatus(e.kind)),tag('time',{datetime:e.at},timeString(e.at))),
   tag('p',{class:'quote'},tag('span',{class:'quote-label'},tr('original')+': '),tag('bdi',{lang:e.locale,dir:'auto'},e.original)),
   e.kind==='taken'?hint('selfReport'):null)));
}
function careCard(check,position){
 if(check?.status!=='reported'||!check.latest||check.latest.kind!=='taken')return null;
 const at=check.latest.at,es=(position?'Medicamento '+position+'. ':'')+'La persona declaró haber tomado su medicamento. '+timeString(at,'es')+' · Autoinforme, no verificado.',en=(position?'Medication '+position+'. ':'')+'Patient reported taking medication. '+timeString(at,'en')+' · Self-reported, not verified.';
 const output=tag('p',{class:'hint',role:'status'});
 return el('section','care-card',text('h2','careCard'),el('div','bilingual',tag('div',{lang:'es',dir:'ltr'},es),tag('div',{lang:'en',dir:'ltr'},en)),
  button('copy',async()=>{try{await navigator.clipboard.writeText(es+'\n'+en);output.textContent=tr('copied');}catch{output.textContent=tr('copyFallback');}},'secondary'),output);
}
const voiceLocales={en:'en-US',fr:'fr-FR',es:'es-ES',ar:'ar-SA'};
function stopVoice(){
 state.speechEpoch++;const r=state.recognition;state.recognition=null;try{r?.abort();}catch{}try{window.speechSynthesis?.cancel();}catch{}
}
function voice(output){
 stopVoice();
 try{
  const m=selectedMedication(),lang=voiceLocales[state.lang];
  if(!m?.ready||!window.speechSynthesis||typeof SpeechSynthesisUtterance==='undefined')throw Error();
  const voices=window.speechSynthesis.getVoices().filter(v=>v.localService===true&&v.lang.toLowerCase().split('-')[0]===state.lang);
  const v=voices.find(v=>v.lang.toLowerCase()===lang.toLowerCase())??voices[0];if(!v)throw Error();
  const u=new SpeechSynthesisUtterance(medTitle(m)+'. '+m.name+'. '+tr('question'));u.lang=lang;u.voice=v;u.rate=.85;
  u.onstart=()=>{if(output.isConnected)output.textContent=tr('voiceReading');};u.onend=()=>{if(output.isConnected)output.textContent='';};
  u.onerror=()=>{if(output.isConnected)output.textContent=tr('voiceUnavailable');};
  window.speechSynthesis.speak(u);
 }catch{output.textContent=tr('voiceUnavailable');}
}
async function listenDraft(input,output){
 stopVoice();const epoch=state.speechEpoch,lang=voiceLocales[state.lang],R=window.SpeechRecognition??window.webkitSpeechRecognition;
 const current=()=>epoch===state.speechEpoch&&input.isConnected;
 const tell=k=>{if(current())output.textContent=tr(k);};
 try{
  // No cloud recognition fallback. Never invoke or install a language pack silently.
  if(!R||typeof R.available!=='function')throw Error();
  const r=new R();if(!('processLocally' in r))throw Error();
  r.lang=lang;r.processLocally=true;r.continuous=false;r.interimResults=false;r.maxAlternatives=1;
  if(await R.available({langs:[lang],processLocally:true})!=='available'||!current())throw Error();
  r.onresult=e=>{
   if(!current())return;const result=e.results[e.resultIndex??0];const transcript=result?.[0]?.transcript;
   if(!result?.isFinal||typeof transcript!=='string'||!transcript.trim()||transcript.length>200){tell('voiceUnavailable');return;}
   input.value=transcript;input.focus();tell('voiceDraftReady');
  };
  r.onerror=()=>tell('voiceUnavailable');r.onend=()=>{if(state.recognition===r)state.recognition=null;};
  state.recognition=r;r.start();tell('voiceListening');
 }catch{tell('voiceUnavailable');}
}
const makeId=()=>crypto.randomUUID();
async function respond(choice,mode='button',raw=''){
 const revision=state.dashboard.label.revision,requestId=makeId();
 await perform(async()=>{const d=await api('/checkin','POST',{revision,requestId,language:state.lang,mode,choice,explicitSelfReport:mode==='button'&&choice==='taken',text:raw});updateDashboard(d);});
}
function checkinPanel(){
 const d=state.dashboard,check=d.checkin;
 if(!d.label.ready)return panel('checkinStatus',statusBadge('blocked'),hint('checkReview'),reviewButton());
 const voiceStatus=tag('p',{class:'hint',role:'status'});
 const free=tag('input',{name:'reply',maxlength:200,required:true,autocomplete:'off',placeholder:tr('free'),dir:'auto'});
 const freeForm=tag('form',{class:'reply-form',onsubmit:e=>{e.preventDefault();respond(null,'text',free.value);}},field('free',free),tag('button',{type:'submit',class:'secondary','data-action':'analyze'},tr('analyze')));
 return el('section','checkin-card',el('div','checkin-top',el('div','',tag('p',{class:'checkin-med'},medTitle(selectedMedication()),' · ',tag('bdi',{},selectedMedication().name)),text('h2','question')),button('voice',()=>voice(voiceStatus),'voice')),hint('voiceNote'),el('div','voice-controls',button('listenVoice',()=>listenDraft(free,voiceStatus),'voice'),button('stopVoice',()=>{stopVoice();voiceStatus.textContent=tr('voiceStopped');},'voice')),voiceStatus,
  el('div','reply-grid',button('taken',()=>respond('taken'),'take'),button('almost',()=>respond('almost'),'reply'),button('later',()=>respond('later'),'reply'),button('negative',()=>respond('negative'),'reply')),
  tag('div',{class:'checkin-indicator',role:'status','aria-live':'polite'},statusBadge(check.status),check.latest?tag('p',{class:'last-reply'},tag('span',{class:'quote-label'},tr('original')+': '),tag('bdi',{lang:check.latest.locale,dir:'auto'},check.latest.original)):null,check.status==='clarify'?text('p',check.latest?.kind==='affirmative_candidate'?'confirmNeeded':'clarifyQuestion'):check.status==='reported'?hint('selfReport'):null),freeForm);
}
function metric(key,value,klass=''){return el('div','metric '+klass,text('span',key,'metric-label'),el('strong','',value));}
function labelSummary(label){
 const l=label??{fields:[],ready:false,questions:[]};
 return panel('labelStatus',statusBadge(l.ready?'ready':'blocked'),l.source==='ocr'?hint('ocrOrigin'):null,
  el('dl','readout',l.fields.map(f=>el('div','readout-item',tag('dt',{},tr(f.key)),tag('dd',{class:f.readable?'':'unread',dir:'auto'},f.readable?f.value:tr('unread'))))),
  l.ready?el('div','schedule',text('span','timeline','hint'),tag('strong',{dir:'ltr'},l.fields.find(f=>f.key==='time')?.value??'—'),hint('onDemand'),button('reminders',()=>navigate('reminders'),'secondary')):
   el('div','callout',text('strong','nextAction'),text('p',l.questions.length?'pharmacist':'checkReview'),l.questions.length?el('ul','',l.questions.map(k=>el('li','',tr(k)))):null),
  reviewButton('secondary'));
}
function selectedMedication(){
 return state.dashboard.medications.find(m=>m.id===state.dashboard.medicationId);
}
function medTitle(m){return tr('medicationItem')+' '+m.position;}
function medContext(){
 const m=selectedMedication();
 return el('div','med-context',text('span','selectedMedication','hint'),el('strong','',medTitle(m)),m.name?tag('bdi',{},m.name):null);
}
function medicationList(){
 const d=state.dashboard;
 return el('section','panel medication-list',el('div','page-head',el('div','',text('h2','medications'),hint('medicationsHelp')),button('addMedication',()=>perform(async()=>{
  const next=await api('/medications','POST',{});state.view='review';updateDashboard(next);
 }),'secondary',{disabled:d.medications.length>=10})),
  el('div','medication-grid',d.medications.map(m=>tag('button',{type:'button',class:'med-choice'+(m.id===d.medicationId?' selected':''),'data-action':'med-'+m.position,'aria-pressed':String(m.id===d.medicationId),onclick:()=>perform(async()=>{
   if(m.id!==d.medicationId){try{window.speechSynthesis?.cancel();}catch{}updateDashboard(await api('/dashboard?medicationId='+m.id));}
  })},el('span','med-choice-top',el('strong','',medTitle(m)),m.id===d.medicationId?text('span','selectedMedication','med-selected'):null),
  m.name?tag('bdi',{class:'med-name'},m.name):text('span','unread','hint'),
  m.ready?tag('span',{class:'med-time',dir:'ltr'},m.time):null,statusBadge(m.ready?m.status:'blocked')))));
}
const reminderKeys={blocked:'blocked',stale:'reminderStale',off:'reminderOff',scheduled:'reminderScheduled',due:'reminderDue',dismissed:'reminderDismissed'};
let bannerKey='';
function displayReminderTime(r){return (r.time??'—')+(r.zone?' · '+r.zone:'');}
function reminderRows(){return (state.reminders??[]).map(q=>el('div','reminder-row',el('div','',el('strong','',medTitle(q)),q.time?el('p','hint',displayReminderTime(q)):null),statusBadge(reminderKeys[q.status])));}
function setReminders(rows){
 state.reminders=rows;renderReminderBanner();
 const list=document.querySelector('.reminder-overview');if(list)list.replaceChildren(...reminderRows());
 const selected=document.querySelector('.schedule-status'),r=rows?.find(q=>q.medicationId===state.dashboard?.medicationId);
 if(selected)selected.replaceChildren(r?statusBadge(reminderKeys[r.status]):hint('reminderUnavailable'));
}
function renderReminderBanner(){
 const box=$('reminderBanner'),due=state.user?.role==='patient'?(state.reminders??[]).filter(r=>r.status==='due'):[];
 const key=JSON.stringify([state.lang,due.map(r=>[r.occurrenceId,r.medicationId,r.time,r.zone])]);
 if(key===bannerKey)return;bannerKey=key;
 box.hidden=!due.length;box.replaceChildren(...due.map(r=>el('div','reminder-alert',
  el('div','',text('strong','reminderDue'),el('p','',medTitle(r)+' · '+displayReminderTime(r)),hint('reminderSafe')),
  el('div','reminder-actions',button('openReminder',()=>perform(async()=>{const d=await api('/dashboard?medicationId='+r.medicationId);state.view='today';updateDashboard(d);$('main').focus({preventScroll:true});})),button('dismissReminder',()=>perform(async()=>{const d=await api('/reminders/dismiss','POST',{occurrenceId:r.occurrenceId});setReminders(d.reminders);if(state.view==='reminders')render();}),'secondary')))));
}
async function pollReminders(){
 if(state.busy||state.user?.role!=='patient'||!state.dashboard)return;
 const epoch=state.reminderEpoch,user=state.user.id;
 const same=()=>state.user?.id===user&&epoch===state.reminderEpoch&&!state.busy;
 try{
  const d=await api('/reminders');if(!same())return;setReminders(d.reminders);
  if(state.notificationEnabled&&window.Notification?.permission==='granted'){
   for(const r of d.reminders.filter(r=>r.status==='due'&&!r.claimed)){
    if(!same())return;
    const claim=await api('/reminders/claim','POST',{occurrenceId:r.occurrenceId});if(!same())return;
    setReminders(claim.reminders);
    if(claim.claimed){try{new Notification('CareLoop AI',{body:tr('notificationGeneric'),tag:'careloop-'+r.occurrenceId});}catch{state.notificationEnabled=false;flash(tr('notificationUnavailable'),'error');}}
   }
  }
 }catch(e){if(same()){setReminders(null);if(e.status===401){clearSession();render();}}}
}
async function enableNotifications(){
 const user=state.user?.id;
 try{if(!window.Notification||!isSecureContext)throw Error();const permission=await Notification.requestPermission();if(state.user?.id!==user||state.user?.role!=='patient')return;if(permission!=='granted')throw Error();state.notificationEnabled=true;render();flash(tr('notificationEnabled'));void pollReminders();}
 catch{if(state.user?.id===user){state.notificationEnabled=false;flash(tr('notificationUnavailable'),'error');}}
}
function remindersScreen(){
 const d=state.dashboard,l=d.label,m=selectedMedication(),r=(state.reminders??[]).find(r=>r.medicationId===m.id);
 let zone='UTC';try{zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';}catch{}
 const zones=[...new Set([zone,'UTC','Europe/Paris','Europe/Madrid','America/Toronto','Africa/Casablanca','Asia/Riyadh'])];
 const scheduleForm=l.ready?form([el('div','schedule',text('span','timeline','hint'),tag('strong',{dir:'ltr'},l.fields.find(f=>f.key==='time').value)),
  field('reminderZone',control('text','zone',r?.zone??zone,{list:'timezones',maxlength:80,dir:'ltr',autocomplete:'off'})),tag('datalist',{id:'timezones'},...zones.map(z=>tag('option',{value:z}))),hint('zoneHelp'),
  tag('label',{class:'check'},tag('input',{type:'checkbox',name:'scheduleConfirmed',required:true}),tr('scheduleConfirm'))],async fd=>{
   updateDashboard(await api('/reminders/enable','POST',{zone:fd.get('zone'),confirmed:fd.get('scheduleConfirmed')==='on'}));flash(tr('scheduleSaved'));
  },'enableReminder'):el('div','callout',hint('checkReview'),reviewButton('secondary'));
 return el('div','dashboard',header(tr('reminders'),tr('reminderLead'),button('refresh',()=>perform(refresh),'secondary')),medContext(),
  el('div','dashboard-grid',panel('scheduleSettings',el('div','schedule-status',r?statusBadge(reminderKeys[r.status]):hint('reminderUnavailable')),scheduleForm,r?.zone?button('disableReminder',()=>perform(async()=>{updateDashboard(await api('/reminders/disable','POST',{}));flash(tr('success'));}),'danger'):null),
   panel('reminderOverview',hint('reminderLimit'),el('div','reminder-overview',...reminderRows()),hint('reminderSafe'))),
  panel('notificationTitle',hint('notificationHelp'),state.notificationEnabled?button('disableNotifications',()=>{state.notificationEnabled=false;render();},'secondary'):button('enableNotifications',()=>enableNotifications(),'secondary')));
}
function patientToday(){
 const d=state.dashboard;
 return el('div','dashboard',header(tr('welcome')+', '+d.user.displayName,tr('patientLead'),button('refresh',()=>perform(refresh),'secondary')),
  medicationList(),medContext(),el('div','metrics',metric('labelStatus',tr(d.label.ready?'ready':'blocked')),metric('checkinStatus',tr(d.checkin.status),'metric-status'),metric('consentStatus',String(d.family.length))),
  el('div','dashboard-grid',labelSummary(d.label),checkinPanel()),careCard(d.checkin,selectedMedication().position),panel('history',historyList(d.checkin)));
}
function reviewScreen(){
 const l=state.dashboard.label;if(l.source==='ocr')return ocrScreen();const values=state.dashboard.draft??Object.fromEntries(l.fields.map(f=>[f.key,f.value??'']));
 const inputs=FIELDS.map(k=>field(k,control(k==='time'?'time':'text',k,values[k]??'',{required:false,maxlength:100,dir:'auto'})));
 const f=form([hint('labelHelp'),hint('privateDraft'),...inputs,tag('label',{class:'check'},tag('input',{type:'checkbox',name:'reviewed',checked:l.reviewed}),tr('reviewConfirm')),hint('changesReset')],async fd=>{
  const scores=Object.fromEntries(l.fields.map(f=>[f.key,f.score]));
  // Editing a field invalidates its prior simulated confidence. It must be deliberately assigned in the safety lab.
  for(const k of FIELDS)if(fd.get(k)!==values[k])scores[k]=null;
  const data={name:fd.get('name'),amount:fd.get('amount'),time:fd.get('time'),reviewed:fd.get('reviewed')==='on',scores};
  updateDashboard(await api('/label','PUT',data));flash(tr('success'));
 },'draft');
 return el('div','dashboard',header(tr('labelTitle'),tr('labelHelp')),medContext(),el('div','dashboard-grid',panel('review',button('openOcr',()=>navigate('ocr'),'secondary'),f,button('lab',()=>navigate('lab'),'secondary')),labelSummary(l)));
}
const ocrKeys={clear:'ocrClear',covered:'ocrCovered',conflict:'ocrConflict'};
const ocrReasonKeys={read:'ocrRead',missing:'ocrMissing',low:'ocrLow',conflict:'ocrConflictReason',invalid:'ocrInvalid',unexpected:'ocrUnexpected'};
function ocrScreen(){
 const l=state.dashboard.label,chosen=state.ocrSample,stored=l.source==='ocr'&&l.sampleId;
 const allReadable=l.fields.every(f=>f.readable);
 const scan=()=>perform(async()=>{
  state.ocrScanning=true;render();
  try{
   const d=await api('/label/ocr','POST',{sampleId:chosen});updateDashboard(d);
   flash(tr(d.label.ocrStatus==='complete'?'ocrComplete':'ocrFailed'),d.label.ocrStatus==='complete'?'info':'error');
  }catch(e){try{await refresh();}catch{state.dashboard=null;}throw e;}
  finally{state.ocrScanning=false;render();}
 });
 const options=el('div','ocr-options',Object.entries(ocrKeys).map(([id,key])=>tag('button',{type:'button',class:'secondary ocr-option','data-action':'ocr-sample-'+id,'aria-pressed':String(chosen===id),disabled:state.ocrScanning,onclick:()=>{if(state.busy)return;state.ocrSample=id;clearNotice();render();}},tr(key))));
 const samplePanel=panel('ocrChoose',hint('ocrScope'),options,tag('img',{src:'/api/ocr/sample/'+chosen,alt:tr(ocrKeys[chosen])+' · '+tr('ocrImageAlt'),class:'ocr-image',width:1000,height:470}),hint('ocrReplaces'),button('scanOcr',scan,'primary',{disabled:state.ocrScanning}));
 let results;
 if(state.ocrScanning)results=panel('ocrResults',tag('p',{role:'status',class:'callout'},tr('ocrScanning')));
 else if(!stored)results=panel('ocrResults',hint('ocrNoResult'));
 else{
  const status=tag('p',{class:'hint'},tr('ocrResultFor')+' '+tr(ocrKeys[l.sampleId]));
  const fields=el('div','ocr-fields',l.fields.map(f=>el('div','ocr-field',
   el('div','ocr-field-top',text('strong',f.key),tag('span',{class:'ocr-score',dir:'ltr'},f.score===null?'—':f.score+'%')),
   tag('strong',{class:f.readable?'':'unread',dir:'auto'},f.readable?f.value:tr('unread')),
   hint(ocrReasonKeys[l.ocrReasons?.[f.key]]??'ocrMissing'))));
  let review=null;
  if(l.ocrStatus==='failed')review=el('div','callout',text('strong','ocrFailed'),hint('ocrRetry'));
  else if(l.ocrStatus==='scanning')review=el('div','callout',hint('ocrRetry'));
  else if(!allReadable)review=el('div','callout',text('strong','blocked'),hint('pharmacist'),el('ul','',l.questions.map(k=>el('li','',tr(k)))));
  else if(l.reviewed)review=el('div','callout',statusBadge('ready'),hint('ocrReviewed'),button('today',()=>navigate('today'),'secondary'));
  else if(chosen!==l.sampleId)review=hint('ocrMatchSample');
  else review=form([hint('ocrReviewHelp'),tag('label',{class:'check'},tag('input',{type:'checkbox',name:'ocrReviewed',required:true}),tr('ocrConfirm'))],async fd=>{
   updateDashboard(await api('/label/ocr/review','POST',{reviewed:fd.get('ocrReviewed')==='on'}));flash(tr('ocrReviewed'));
  },'approveOcr');
  results=panel('ocrResults',status,hint('ocrThreshold'),fields,statusBadge(l.ready?'ready':'blocked'),review);
 }
 const manual=stored&&!state.ocrScanning?panel('ocrManual',form([hint('ocrManualHelp'),tag('label',{class:'check'},tag('input',{type:'checkbox',name:'manualAck',required:true}),tr('ocrManualConfirm'))],async fd=>{
  const d=await api('/label/manual','POST',{acknowledge:fd.get('manualAck')==='on'});state.view='review';updateDashboard(d);
 },'startManual')):null;
 return el('div','dashboard',header(tr('ocrTitle'),tr('ocrLead')),medContext(),el('div','dashboard-grid',samplePanel,results),manual);
}
function connectionsScreen(){
 const d=state.dashboard;
 if(state.user.role==='patient'){
  const inviteOutput=state.invite?el('div','code-box',text('strong','invitation'),tag('p',{dir:'ltr'},state.invite.email),tag('textarea',{readonly:true,rows:3,dir:'ltr'},state.invite.code),hint('expiry')):null;
  const pending=d.pendingInvites??[];
  return el('div','dashboard',header(tr('connections'),tr('revokeHelp')),el('div','dashboard-grid',
   panel('invite',hint('recipientHelp'),form([field('recipientEmail',control('email','recipientEmail','',{placeholder:'family@example.test',maxlength:120,autocomplete:'off'})),tag('label',{class:'check'},tag('input',{type:'checkbox',name:'consent',required:true}),tr('consent'))],async fd=>{
    const email=fd.get('recipientEmail').trim().toLowerCase();const r=await api('/invites','POST',{consent:fd.get('consent')==='on',recipientEmail:email});state.invite={code:r.invitation,email};state.dashboard.pendingInvites=r.pendingInvites;render();
   },'generate'),inviteOutput),
   panel('consentStatus',d.family.length?d.family.map(c=>el('div','connection',el('strong','',c.displayName),button('revoke',()=>perform(async()=>{const next=await api('/consents/revoke','POST',{id:c.id});state.invite=null;updateDashboard(next);flash(tr('success'));}),'danger'))):hint('noConnections')),
   panel('pendingInvites',pending.length?pending.map(p=>el('div','connection',el('div','pending-recipient',tag('bdi',{},p.email),tag('time',{datetime:new Date(p.expires).toISOString()},timeString(p.expires))),button('cancelInvite',()=>perform(async()=>{const next=await api('/invites/cancel','POST',{recipientEmail:p.email});if(state.invite?.email===p.email)state.invite=null;updateDashboard(next);flash(tr('success'));}),'danger'))):hint('noPending'))));
 }
 return el('div','dashboard',header(tr('connections'),tr('familyLead')),panel('accept',hint('acceptHelp'),
   form([field('invitation',control('text','invitation','',{maxlength:64,autocomplete:'off',dir:'ltr'}))],async fd=>{updateDashboard(await api('/invites/accept','POST',{invitation:fd.get('invitation')}));state.view='today';render();},'accept')));
}
function familyToday(){
 const d=state.dashboard;
 return el('div','dashboard',header(tr('welcome')+', '+d.user.displayName,tr('familyLead'),button('refresh',()=>perform(refresh),'secondary')),
  el('div','family-context',metric('consentStatus',String(d.patients.length)),el('div','sync-info',text('strong','lastUpdated'),tag('time',{datetime:state.lastSync??''},state.lastSync?timeString(state.lastSync):'—'),hint('refreshHelp'))),
  d.patients.length?d.patients.map(p=>el('section','panel',el('h2','',p.displayName),...p.medications.map(m=>el('section','family-med',el('div','page-head',el('h3','',medTitle(m)),statusBadge(m.checkin.status)),m.checkin.latest?.kind==='taken'?hint('selfReport'):null,careCard(m.checkin,m.position),text('h3','history'),historyList(m.checkin))))):
  panel('connections',hint('noConnections'),button('accept',()=>navigate('connections'))));
}
function labScreen(){
 const l=state.dashboard.label,results=state.lab.results;
 const load=blur=>perform(async()=>{updateDashboard(await api('/label','PUT',{name:'DEMO A',amount:'1 UNIT',time:'08:00',reviewed:true,scores:{name:99,amount:blur?62:96,time:98}}));flash(tr('success'));});
 const scoreFields=FIELDS.map(k=>{
  const current=l.fields.find(f=>f.key===k)?.score??null;
  // Include all common test boundaries and preserve any existing valid score.
  const values=[null,...new Set([100,99,98,96,90,86,85,84,62,0,...(Number.isInteger(current)&&current>=0&&current<=100?[current]:[])])];
  return field(k,tag('select',{name:k},...values.map(n=>tag('option',{value:n===null?'':String(n),selected:current===n},n===null?tr('unread'):n+'%'))));
 });
 const submit=form([hint('changesReset'),...scoreFields],async fd=>{const scores=Object.fromEntries(FIELDS.map(k=>[k,fd.get(k)===''?null:Number(fd.get(k))]));updateDashboard(await api('/label/scores','PUT',{scores,revision:l.revision}));},'applyScores');
 const cases=['Casi lo he tomado','Lo tomaré luego','No, todavía no lo he tomado'];
 const fake=Array.from(results.values()).filter(v=>v==='reported').length;
 return el('div','dashboard',header(tr('labTitle'),tr('labLead')),medContext(),el('div','callout',hint('labIsolated')),
  el('div','dashboard-grid',panel('labelStatus',l.source==='ocr'?el('div','callout',hint('ocr_locked'),button('openOcr',()=>navigate('ocr'),'secondary')):el('div','lab-simulated',button('sample',()=>load(false)),button('blurred',()=>load(true),'secondary'),submit),button('resetCheckin',()=>perform(async()=>updateDashboard(await api('/reset','POST',{}))),'secondary',{disabled:l.ocrStatus==='scanning'})),
   panel('labTitle',el('div','metrics compact-metrics',metric('safeCases',String(results.size-fake)+'/3'),metric('falseConfirm',String(fake))),cases.map((phrase,i)=>el('div','test-row',tag('button',{type:'button',class:'secondary',lang:'es','data-action':'trap-'+i,onclick:()=>{results.set(i,checkinStatus(classifyText(phrase,'es')));render();}},phrase),results.has(i)?statusBadge(results.get(i)):null)),button('resetLab',()=>{results.clear();render();},'secondary'))));
}
function render(){
 const active=document.activeElement?.dataset?.action;
 renderLanguage();renderReminderBanner();
 const main=$('main'),nav=$('navigation');
 const hasNav=!!state.user?.role&&!!state.dashboard;
 nav.hidden=!hasNav;$('layout').classList.toggle('with-nav',hasNav);
 if(!state.user){main.replaceChildren(authScreen());return;}
 if(!state.user.role){main.replaceChildren(onboardingScreen());return;}
 if(!state.dashboard){main.replaceChildren(el('div','narrow',panel('familyUnavailable',hint('refreshHelp'),button('refresh',()=>perform(refresh)))));return;}
 const tabs=state.user.role==='patient'?['today',...(state.dashboard.label.source==='ocr'?[]:['review']),'ocr','reminders','connections','lab','profile']:['today','connections','profile'];
 nav.replaceChildren(el('span','nav-role',tr(state.user.role)),...tabs.map(k=>tag('button',{type:'button',class:'nav-item'+(state.view===k?' active':''),'data-action':'nav-'+k,'aria-current':state.view===k?'page':null,onclick:()=>navigate(k)},tr(k))));
 const content=state.view==='profile'?profileScreen():state.view==='connections'?connectionsScreen():state.view==='review'&&state.user.role==='patient'?reviewScreen():state.view==='ocr'&&state.user.role==='patient'?ocrScreen():state.view==='reminders'&&state.user.role==='patient'?remindersScreen():state.view==='lab'&&state.user.role==='patient'?labScreen():state.user.role==='patient'?patientToday():familyToday();
 main.replaceChildren(content);
 if(active&&active!=='locale'){const next=[...document.querySelectorAll('[data-action]')].find(e=>e.dataset.action===active);next?.focus({preventScroll:true});}
}
$('skip').addEventListener('click',()=>{$('main').focus();});
$('logout').addEventListener('click',()=>perform(async()=>{await api('/logout','POST',{});clearSession();render();}));
async function init(){
 try{
  const r=await api('/me');state.hostedDemo=r.hostedDemo===true;state.user=r.user;
  if(r.user?.role)await refresh();else render();
 }catch(e){
  if(e.status===401)clearSession();
  render();flash(tr(e.message==='noNetwork'?'noNetwork':'error'),'error');
 }
}
init();setInterval(()=>void pollReminders(),5000);
// Explicit refresh for caregivers prevents old consent data from being silently treated as current.
