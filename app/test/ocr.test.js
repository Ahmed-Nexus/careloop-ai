import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTsv,recognizeSample,sampleImage} from '../src/ocr.js';
const hdr='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
const tsv=(lines)=>[hdr,...lines.flatMap((words,i)=>words.map(([word,score],j)=>[5,1,1,1,i+1,j+1,0,0,100,30,score,word].join('\t')))].join('\n');
const header=[['SYNTHETIC',99],['TEST',99],['LABEL',99]];
const name=[['NAME:',99],['DEMO',99],['ALPHA',99]];
const time=[['TIME:',99],['08:00',99]];
test('OCR parser uses minimum whole-line word confidence, floors at 85 boundary, never fills missing values',()=>{
 for(const [score,expected] of [[84.99,false],[85,true],[86,true]]){
  const r=parseTsv(tsv([header,name,[['AMOUNT:',99],['1',score],['UNIT',99]],time]));
  assert.equal(r.amount.score,Math.floor(score));
  assert.equal(r.amount.value,expected?'1 UNIT':'');
  assert.equal(r.amount.reason,expected?'read':'low');
 }
 const r=parseTsv(tsv([header,name,time]));assert.deepEqual(r.amount,{value:'',score:null,reason:'missing'});
});
test('OCR parser fails closed on duplicate, malformed, or unexpected text',()=>{
 const r=parseTsv(tsv([header,name,time,[['TIME:',99],['19:00',99]]]));
 assert.deepEqual(r.time,{value:'',score:null,reason:'conflict'});
 const wrong=parseTsv(tsv([header,name,[['AMOUNT:',99],['1',99],['UNlT',99]],time]));
 assert.equal(wrong.amount.value,'');assert.equal(wrong.amount.reason,'invalid');
 const unexpected=parseTsv(tsv([header,name,time,[['T1ME:',99],['19:00',99]]]));
 assert.ok(Object.values(unexpected).every(f=>f.value===''&&f.reason==='unexpected'));
 assert.throws(()=>parseTsv('not a TSV'));
 assert.equal(sampleImage('../secret'),null);
});
test('actual Tesseract process reads three bundled raster images, blocks covered and contradictory fields',async()=>{
 const a=await recognizeSample('clear');
 assert.deepEqual(Object.values(a).map(f=>f.value),['DEMO ALPHA','1 UNIT','08:00']);
 assert.ok(Object.values(a).every(f=>f.score>=85&&f.reason==='read'));
 const b=await recognizeSample('covered');assert.equal(b.amount.value,'');assert.notEqual(b.amount.reason,'read');
 const c=await recognizeSample('conflict');assert.equal(c.time.value,'');assert.equal(c.time.reason,'conflict');
});
