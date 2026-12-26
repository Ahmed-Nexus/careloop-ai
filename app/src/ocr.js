// Synthetic-only OCR. No upload, no inference, no clinical decision.
// Scores are raw Tesseract word confidences, NOT calibrated probabilities.
import {readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {FIELDS,THRESHOLD} from './safety.js';

const fixtures=JSON.parse(readFileSync(new URL('./ocr-fixtures.json',import.meta.url),'utf8'));
export const sampleIds=Object.freeze(Object.keys(fixtures));
export const isSample=id=>typeof id==='string'&&Object.hasOwn(fixtures,id);
export const sampleImage=id=>isSample(id)?Buffer.from(fixtures[id],'base64'):null;
const markers={NAME:'name',AMOUNT:'amount',TIME:'time'};
const format={
 name:/^DEMO [A-Z0-9]+(?: [A-Z0-9]+)*$/,
 amount:/^[0-9]{1,3} UNITS?$/,
 time:/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/
};
const empty=()=>Object.fromEntries(FIELDS.map(k=>[k,{value:'',score:null,reason:'missing'}]));

// Preserve exact recognized words; only join whitespace between printed tokens.
// Repeated field markers are ambiguous even if the recognized values match.
export function parseTsv(tsv){
 if(typeof tsv!=='string'||!tsv.startsWith('level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\t'))throw Error('invalid_tsv');
 const lines=new Map();
 for(const line of tsv.split(/\r?\n/).slice(1)){
  if(!line)continue;const c=line.split('\t');
  if(c[0]!=='5')continue;
  if(c.length!==12||!c[11].trim())throw Error('invalid_tsv_word');
  const key=c.slice(1,5).join(':');
  const n=Number(c[10]);const score=c[10].trim()!==''&&Number.isFinite(n)&&n>=0&&n<=100?Math.floor(n):0;
  if(!lines.has(key))lines.set(key,[]);
  lines.get(key).push({text:c[11],score});
 }
 const out=empty(),seen=new Map();let unexpected=false,header=false;
 for(const words of lines.values()){
  const text=words.map(w=>w.text).join(' ');
  if(text==='SYNTHETIC TEST LABEL'){if(header)unexpected=true;header=true;continue;}
  if(text==='NOT FOR MEDICAL USE')continue;
  const match=/^(NAME|AMOUNT|TIME):(?: (.*))?$/.exec(text);
  if(!match){unexpected=true;continue;}
  const key=markers[match[1]];const value=match[2]??'';
  if(seen.has(key)){out[key]={value:'',score:null,reason:'conflict'};continue;}
  seen.set(key,true);
  const score=Math.min(...words.map(w=>w.score));
  if(!value){out[key]={value:'',score:null,reason:'missing'};continue;}
  if(score<THRESHOLD){out[key]={value:'',score,reason:'low'};continue;}
  if(value.length>100||!format[key].test(value)){out[key]={value:'',score,reason:'invalid'};continue;}
  out[key]={value,score,reason:'read'};
 }
 // Unexpected text could be a mislabeled/conflicting field. Fail closed.
 if(unexpected||!header)for(const key of FIELDS)out[key]={value:'',score:null,reason:'unexpected'};
 return out;
}

export function recognizeSample(id){
 const image=sampleImage(id);if(!image)return Promise.reject(Error('invalid_sample'));
 return new Promise((resolve,reject)=>{
  // Fixed bundled PNG, fixed arguments, no shell, hard timeout + output limit.
  const child=spawn('tesseract',['stdin','stdout','-l','eng','--psm','6','tsv'],{stdio:['pipe','pipe','ignore'],windowsHide:true});
  let size=0,done=false;const chunks=[];
  const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve(value);};
  const timer=setTimeout(()=>{child.kill();finish(Error('ocr_timeout'));},8000);
  child.on('error',()=>finish(Error('ocr_unavailable')));
  child.stdin.on('error',()=>{ /* process close/error supplies result */ });
  child.stdout.on('data',chunk=>{size+=chunk.length;if(size>128*1024){child.kill();finish(Error('ocr_output_limit'));}else chunks.push(chunk);});
  child.on('close',code=>{
   if(done)return;
   if(code!==0)return finish(Error('ocr_failed'));
   try{finish(null,parseTsv(Buffer.concat(chunks).toString('utf8')));}catch(e){finish(e);}
  });
  child.stdin.end(image);
 });
}
