import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync('src/app/core/reading-display.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports});
test('V7 candidate never becomes a confirmed consumer reading',()=>{
 for(const status of ['NORMAL','PETROLEUM','PETROLEUM_OIL','INTERFERENCE','INCONCLUSIVE'])assert.equal(exports.readingStatus(status,7),'Unable to determine');
 assert.equal(exports.readingStatus('NORMAL',6),'No oil detected');
 assert.equal(exports.readingStatus(null,7),'Awaiting reading');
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
