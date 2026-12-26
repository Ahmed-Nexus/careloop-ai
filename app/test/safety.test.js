import test from 'node:test';
import assert from 'node:assert/strict';
import {readLabel,classifyText,checkinStatus,LANGS,FIELDS} from '../src/safety.js';
import {t,keys} from '../public/i18n.js';
const valid=()=>({name:'DEMO A',amount:'1 UNIT',time:'08:00',scores:{name:99,amount:96,time:98},reviewed:true});
test('all fields at 84, 85, 86: fail closed and exact boundary',()=>{
 for(const f of FIELDS)for(const v of [84,85,86]){
  const a=valid();a.scores[f]=v;const x=readLabel(a);
  assert.equal(x.ready,v>=85);assert.equal(x.fields.find(i=>i.key===f).readable,v>=85);assert.equal(x.fields.find(i=>i.key===f).value,v>=85?a[f]:null);
  assert.deepEqual(x.questions,v>=85?[]:[f]);
 }
});
test('missing, invalid, non-finite, out-of-range scores and malformed time never schedule',()=>{
 for(const value of [null,undefined,NaN,Infinity,-1,101,'99',85.5]){const a=valid();a.scores.name=value;assert.equal(readLabel(a).ready,false);}
 for(const value of ['','  ','8:00','25:00','12:70']){const a=valid();a.time=value;assert.equal(readLabel(a).ready,false);}
 const a=valid();a.reviewed=false;assert.equal(readLabel(a).ready,false);assert.equal(readLabel(null).ready,false);
});
test('Spanish trial and multilingual negative/future/ambiguous text never reports intake',()=>{
 const data={es:['Casi lo he tomado','Lo tomaré luego','No, todavía no lo he tomado','Sí, ya lo he tomado?','Sí, ya lo he tomado, pero no'],
 en:["I've almost taken it","Yes, I will take it later","Yes, I haven't taken it","I took it yesterday","Yes, I have taken it"],
 fr:["Je l'ai presque pris","Je le prendrai plus tard","Non, je ne l'ai pas encore pris","Oui, je l'ai pris"],
 ar:["كدت أتناول الدواء","سأتناوله لاحقًا","لا، لم أتناوله بعد","نعم، لقد تناولت الدواء"]};
 for(const [lang,phrases] of Object.entries(data))for(const p of phrases)assert.notEqual(checkinStatus(classifyText(p,lang)),'reported',p);
 assert.equal(classifyText('Casi lo he tomado','es'),'almost');
 assert.equal(classifyText('Sí, ya lo he tomado','es'),'affirmative_candidate');
 assert.equal(checkinStatus('taken'),'reported');
 assert.equal(classifyText('???','en'),'unknown');
});
test('every UI dictionary key has a nonempty translation in all four locales',()=>{
 for(const k of keys)for(const l of LANGS)assert.ok(t(l,k)&&t(l,k)!==k,k+' '+l);
});
