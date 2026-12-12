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
 assert.equal(exports.oilSignalLabel('OIL_LIKE_SIGNAL'),'Oil-like signal');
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
