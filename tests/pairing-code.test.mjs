import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

const source=readFileSync('src/app/core/pairing-code.ts','utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseDeviceQr,parsePublicDeviceQr,parsePublicDeviceCode}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));

test('QR v3 requires a private credential and rejects legacy payloads',()=>{
 const credential='A'.repeat(43);
 const value=JSON.stringify({v:3,deviceId:'BG-000124',credential});
 assert.deepEqual(parseDeviceQr(value),{deviceId:'BG-000124',credential});
 for(const bad of [
  '{', 'BG-000124',
  JSON.stringify({v:1,deviceId:'BG-000124'}),
  JSON.stringify({v:2,deviceId:'BG-000124'}),
  JSON.stringify({v:3,deviceId:'BG-000124'}),
  JSON.stringify({v:3,deviceId:'BG-000124',credential:'short'}),
  JSON.stringify({v:2,deviceId:'../admin'}),
  JSON.stringify({v:2,deviceId:'x'.repeat(81)}),
  JSON.stringify({v:2,deviceId:'BG-000124',claimCode:'SECRETS_NEVER_IN_QR'}),
  JSON.stringify({v:2,deviceId:'BG-000124',deviceKey:'must-never-appear'}),
  JSON.stringify({v:2,deviceId:'BG-000124',nonce:'must-never-appear'}),
  JSON.stringify({v:2,deviceId:'BG-000124',unexpected:true}),
 ])assert.throws(()=>parseDeviceQr(bad));
});

test('public QR only contains the version and public device ID',()=>{
 assert.deepEqual(parsePublicDeviceQr('{"v":1,"deviceId":"BG-1"}'),{deviceId:'BG-1'});
 for(const input of ['BG-1','{"v":1,"deviceId":"../admin"}','{"v":1,"deviceId":"BG-1","credential":"secret"}','{"v":3,"deviceId":"BG-1"}'])
  assert.throws(()=>parsePublicDeviceQr(input));
});

test('manual public IDs preserve short codes and reject URLs, JSON and credentials',()=>{
 assert.equal(parsePublicDeviceCode(' 123456 '),'123456');
 assert.equal(parsePublicDeviceCode('BG-1'),'BG-1');
 for(const value of ['', '../admin','https://example.com/123456','{"v":1,"deviceId":"123456"}','a b','x'.repeat(81)])assert.throws(()=>parsePublicDeviceCode(value));
});
