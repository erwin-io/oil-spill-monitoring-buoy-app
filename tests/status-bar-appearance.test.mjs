import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function harness(native=true){
 const calls=[],events={},winEvents={},appEvents={};let onNavigation,subscriptions=0;
 class Router{}
 class NavigationEnd{}
 class Element{constructor(blue){this.blue=blue;}matches(){return this.blue;}}
 const router={url:'/login',events:{subscribe:fn=>{onNavigation=fn;subscriptions++;}}};
 const document={visibilityState:'visible',addEventListener:(name,fn)=>events[name]=fn};
 const window={addEventListener:(name,fn)=>winEvents[name]=fn};
 const exports={};
 const source=readFileSync('src/app/core/auth-status-bar.service.ts','utf8');
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,experimentalDecorators:true}}).outputText,{
  exports,document,window,Element,require:name=>{
   if(name==='@angular/core')return {Injectable:()=>x=>x,inject:()=>router};
   if(name==='@angular/router')return {Router,NavigationEnd};
   if(name==='@capacitor/app')return {App:{addListener:async(name,fn)=>{appEvents[name]=fn;return {remove:async()=>{}};}}};
   if(name==='@capacitor/core')return {Capacitor:{isNativePlatform:()=>native},registerPlugin:()=>({setBusy:async({busy})=>{calls.push(busy);}})};
   throw Error(name);
  }
 });
 const service=new exports.AuthStatusBarService();
 const flush=()=>new Promise(r=>setImmediate(r));
 const navigate=async url=>{router.url=url;onNavigation(new NavigationEnd());await flush();};
 return {service,calls,events,winEvents,appEvents,Element,navigate,flush,usesLight:exports.usesLightStatusSurface,subscriptions:()=>subscriptions};
}

test('all white monitoring headers get dark system icons; primary headers stay white',()=>{
 const h=harness();
 for(const url of ['/tabs/overview','/tabs/readings','/tabs/buoys/123456','/tabs/buoys/BG-1/history','/tabs/buoys/BG-1/trends','/tabs/alerts/abc','/tabs/overview?refresh=1','/tabs/readings/'])assert.equal(h.usesLight(url),true,url);
 for(const url of ['/login','/register','/forgot-password','/verify-email','/email-action','/tabs/buoys','/tabs/add-device','/tabs/alerts','/tabs/profile','/tabs/profile/edit-name','/tabs/profile/password','/tabs/buoys/BG-1/health','/tabs/buoys/BG-1/config'])assert.equal(h.usesLight(url),false,url);
});
test('navigation, full-screen modal and authentication teardown restore current surface',async()=>{
 const h=harness();h.service.start();h.service.start();await h.flush();
 assert.equal(h.subscriptions(),1);assert.deepEqual(h.calls,[false]);
 await h.service.setBusy(true);assert.equal(h.calls.at(-1),true);
 await h.navigate('/tabs/overview');
 await h.service.setBusy(false);assert.equal(h.calls.at(-1),true);
 const blue=new h.Element(true);
 h.events.ionModalWillPresent({target:blue});await h.flush();assert.equal(h.calls.at(-1),false);
 await h.service.setBusy(true);assert.equal(h.calls.at(-1),true);
 await h.service.setBusy(false);assert.equal(h.calls.at(-1),false);
 h.events.ionModalDidDismiss({target:blue});await h.flush();assert.equal(h.calls.at(-1),true);
 const bounded=new h.Element(false);
 h.events.ionModalWillPresent({target:bounded});await h.flush();assert.equal(h.calls.at(-1),true);
 await h.navigate('/tabs/buoys');assert.equal(h.calls.at(-1),false);
 await h.navigate('/tabs/buoys/123456/history');assert.equal(h.calls.at(-1),true);
 const count=h.calls.length;h.winEvents.focus();await h.flush();assert.equal(h.calls.length,count+1);
 const beforeResume=h.calls.length;h.appEvents.appStateChange({isActive:false});await h.flush();assert.equal(h.calls.length,beforeResume);
 h.appEvents.appStateChange({isActive:true});await h.flush();assert.equal(h.calls.length,beforeResume+1);assert.equal(h.calls.at(-1),true);
 await h.navigate('/login');assert.equal(h.calls.at(-1),false);
});
test('browser never invokes the native status-bar plugin',async()=>{
 const h=harness(false);h.service.start();await h.service.setBusy(true);await h.service.setBusy(false);
 assert.deepEqual(h.calls,[]);assert.equal(h.subscriptions(),0);
});
test('root initializes controller and Android 11+ updates only the status-bar appearance mask',()=>{
 assert.match(readFileSync('src/app/app.component.ts','utf8'),/this\.statusBar\.start\(\)/);
 const java=readFileSync('android/app/src/main/java/com/oilspillmonitoringbuoy/app/BlueGuardStatusBarPlugin.java','utf8');
 assert.match(java,/APPEARANCE_LIGHT_STATUS_BARS/);
 assert.match(java,/setSystemBarsAppearance\(lightSurface \? mask : 0, mask\)/);
 assert.match(java,/SYSTEM_UI_FLAG_LIGHT_STATUS_BAR/);
});
