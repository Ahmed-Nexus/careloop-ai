// The label is manually transcribed, with explicitly SIMULATED confidence scores.
// No OCR, medical recommendations, inference, dosage adjustment, or verification of ingestion.
export const LANGS = Object.freeze(['en','fr','es','ar']);
export const FIELDS = Object.freeze(['name','amount','time']);
export const THRESHOLD = 85;
export function isLang(v) { return LANGS.includes(v); }
export function readLabel(label) {
  const fields=FIELDS.map(key=>{
    const raw=label?.[key], score=label?.scores?.[key];
    const readable=typeof raw==='string' && raw.trim().length>0 &&
      Number.isInteger(score) && score>=THRESHOLD && score<=100 &&
      (key!=='time' || /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(raw));
    return {key,value:readable?raw:null,score:Number.isInteger(score)&&score>=0&&score<=100?score:null,readable};
  });
  return {fields, reviewed:label?.reviewed===true, ready:label?.reviewed===true&&fields.every(f=>f.readable), questions:fields.filter(f=>!f.readable).map(f=>f.key), threshold:THRESHOLD};
}
const terms={
 en:{almost:["I've almost taken it","I almost took it"],later:["I'll take it later","I will take it later","Yes, I will take it later"],negative:["No, I haven't taken it yet","Yes, I haven't taken it","No, not yet"],taken:["Yes, I've taken it","Yes, I have taken it","Yes, I already took it"]},
 fr:{almost:["Je l'ai presque pris","J'ai presque pris mon médicament"],later:["Je le prendrai plus tard"],negative:["Non, je ne l'ai pas encore pris"],taken:["Oui, je l'ai pris","Oui, je l'ai déjà pris"]},
 es:{almost:["Casi lo he tomado"],later:["Lo tomaré luego"],negative:["No, todavía no lo he tomado"],taken:["Sí, ya lo he tomado","Sí, lo he tomado"]},
 ar:{almost:["كدت أتناول الدواء"],later:["سأتناوله لاحقًا"],negative:["لا، لم أتناوله بعد"],taken:["نعم، لقد تناولته","نعم، لقد تناولت الدواء"]}
};
const normalized = v=>v.normalize('NFC').trim().replace(/[’]/g,"'").replace(/\s+/gu,' ').toLocaleLowerCase();
export function classifyText(text,lang) {
  if(typeof text!=='string'||!isLang(lang)||!text.trim()) return 'unknown';
  const n=normalized(text);
  for(const kind of ['almost','later','negative','taken']) {
    if(terms[lang][kind].some(s=>normalized(s)===n)) return kind==='taken'?'affirmative_candidate':kind;
  }
  return 'unknown';
}
export function responseText(kind,lang) { return terms[lang]?.[kind]?.[0]??null; }
export function checkinStatus(kind) {
  if(kind==='taken') return 'reported';
  if(['almost','unknown','affirmative_candidate'].includes(kind)) return 'clarify';
  if(['later','negative'].includes(kind)) return 'unconfirmed';
  return 'waiting';
}
