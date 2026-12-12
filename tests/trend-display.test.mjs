import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync('src/app/core/trend-display.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports});
test('technical trends use real time, no fabricated values, no V7 legacy classifications',()=>{
 const rows=[{schemaVersion:7,measuredAt:'2026-12-12T06:00:00Z',uvOn:{f1:6361},classification:'NORMAL'},
 {schemaVersion:7,measuredAt:null,receivedAt:'2026-12-12T06:00:00Z',uvOn:{f1:700}},
 {schemaVersion:7,measuredAt:'2026-12-12T05:00:00Z',uvOn:{f2:965}},
 {schemaVersion:6,measuredAt:'2026-12-12T04:00:00Z',classification:'PETROLEUM',confidence:.5}];
 const points=exports.trendPoints(rows,'f1');
 assert.deepEqual(Array.from(points,p=>p.y),[null,null,6361]);
 assert.ok(points[0].x<points[2].x);
 assert.deepEqual(Array.from(exports.trendPoints(rows,'classification'),p=>p.y),[3,null,null]);
 assert.deepEqual(Array.from(exports.trendPoints(rows,'confidence'),p=>p.y),[.5,null,null]);
});
