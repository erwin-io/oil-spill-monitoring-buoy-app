import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync('src/app/core/reading-display.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports});
test('V7 candidate never becomes a confirmed consumer reading',()=>{
 for(const status of ['NORMAL','PETROLEUM','PETROLEUM_OIL','INTERFERENCE','INCONCLUSIVE'])assert.equal(exports.readingStatus(status,7),'Oil check: not verified');
 assert.equal(exports.readingStatus('NORMAL',6),'No oil detected');
 assert.equal(exports.readingStatus(null,7),'Awaiting oil check');
});
test('recent readings uses multiple actual records per buoy, not one latest summary',async()=>{
 const devices=[{id:'a',name:'A'},{id:'b',name:'B'}];
 const rows=await exports.recentReadings(devices,async id=>Array.from({length:5},(_,i)=>({measurementId:String(i),receivedAt:new Date(Date.UTC(2026,11,12,0,id==='a'?20-i:10-i)).toISOString()})),true);
 assert.equal(rows.length,5);assert.equal(rows.every(r=>r.deviceId==='a'),true);
});
test('missing acquisition time uses receipt for date filtering without inventing time',()=>{
 assert.equal(exports.readingTime({measuredAt:null,receivedAt:'2026-12-12T12:00:00Z'}),'2026-12-12T12:00:00Z');
 assert.equal(exports.readingTime({measuredAt:null,receivedAt:'invalid'}),null);
});

test('actual quality flags distinguish rejected oil checks from other pilot readings',()=>{
 assert.equal(exports.readingStatus('INCONCLUSIVE',7,['SPECTRUM_OUTSIDE_TRAINING_RANGE']),'Oil check: retest needed');
 assert.equal(exports.readingStatus('OIL_CHECK_RETEST',7),'Oil check: retest needed');
 assert.equal(exports.readingStatus('NORMAL',7,['LOW_MODEL_CONFIDENCE']),'Oil check: retest needed');
 assert.equal(exports.oilSignalLabel('OIL_LIKE_SIGNAL'),'OIL');
 assert.equal(exports.oilSignalLabel(undefined),null);
});
test('late uploads do not outrank newer actual readings; missing times last',async()=>{
 const records=[
  {measurementId:'old',measuredAt:'2026-12-11T05:06:51Z',receivedAt:'2026-12-12T16:11:32Z'},
  {measurementId:'new',measuredAt:'2026-12-12T10:41:20Z',receivedAt:'2026-12-12T16:11:27Z'},
  {measurementId:'unknown',measuredAt:null,receivedAt:'2026-12-12T17:00:00Z'}
 ];
 const rows=await exports.recentReadings([{id:'123456',name:'Buoy'}],async()=>records,false);
 assert.deepEqual(Array.from(rows,x=>x.reading.measurementId),['new','old','unknown']);
});

test('consumer status separates experimental oil signal and quality from official result',()=>{
 const present=exports.oilPresentation;
 assert.equal(present('OIL_CHECK_RETEST',7,['MODEL_NOT_VALIDATED']).label,'No prediction');
 assert.equal(present('NORMAL',7,[]).label,'No prediction');
 assert.equal(present('OIL_CHECK_RETEST',7,[],'NO_OIL_LIKE_SIGNAL').tone,'unclear');
 assert.equal(present('OIL_CHECK_RETEST',7,[],'OIL_LIKE_SIGNAL').label,'OIL');
 assert.equal(present('OIL_CHECK_RETEST',7,[],'OIL_LIKE_SIGNAL').quality,'Experimental — low reliability');
 assert.equal(present('NORMAL',6,[]).label,'No oil detected');
 assert.equal(exports.qualityFlag('MODEL_NOT_VALIDATED').tone,'info');
 assert.equal(exports.qualityFlag('SPECTRUM_OUTSIDE_TRAINING_RANGE').tone,'danger');
 assert.equal(exports.qualityFlag('FILL_NOT_VERIFIED').label,'Sample fill unverified');
 assert.equal(exports.qualityFlag('NEW_FLAG').tone,'neutral');
});

test('NO OIL is an experimental prediction, not verified clean water',()=>{const result=exports.oilPresentation('OIL_CHECK_UNVERIFIED',7,[],'NO_OIL_LIKE_SIGNAL');assert.equal(result.label,'NO OIL');assert.equal(result.quality,'Experimental — not validated');assert.equal(result.tone,'unclear');});
