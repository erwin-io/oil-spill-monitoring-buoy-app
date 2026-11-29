/** Isolated acceptance composition. Production bootstrap never imports this. */
import {bootstrapApplication} from '@angular/platform-browser';
import {provideRouter} from '@angular/router';
import {provideIonicAngular} from '@ionic/angular/standalone';
import {signal,Component} from '@angular/core';
import {from,of} from 'rxjs';
import {AddDevicePage} from '../app/pages/add-device.page';
import {AuthService} from '../app/core/auth.service';
import {ApiService} from '../app/core/api.service';
import {AddDeviceModalService} from '../app/core/add-device-modal.service';
import {ScreenCacheService} from '../app/core/screen-cache.service';

declare global{interface Window{__blueguardFixture?:{api:string;token:string;uid:string}}}
const fixture=window.__blueguardFixture;
if(!fixture||!/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture.api)||!fixture.token)
 throw new Error('Isolated pairing fixture missing');
const request=async(method:string,path:string,body?:unknown)=>{
 const response=await fetch(fixture.api+path,{method,headers:{Authorization:'Bearer '+fixture.token,
  'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const data=await response.json();
 if(!response.ok)throw {status:response.status,error:data};
 return data;
};
const url='/api/v1/devices/';
const api={
 createPairIntent:(id:string,qrCredential:string)=>from(request('POST',url+encodeURIComponent(id)+'/pair-intents',{qrCredential})),
 pairIntentStatus:(id:string,intent:string)=>from(request('GET',url+encodeURIComponent(id)+'/pair-intents/'+encodeURIComponent(intent))),
 cancelPairIntent:(id:string,intent:string)=>from(request('DELETE',url+encodeURIComponent(id)+'/pair-intents/'+encodeURIComponent(intent))),
 devices:()=>of({items:[]})
};
@Component({standalone:true,selector:'pairing-complete',template:'<p role="status">Device Connected Successfully</p>'})
class CompletePage{}
bootstrapApplication(AddDevicePage,{providers:[provideIonicAngular(),provideRouter([
 {path:'tabs/buoys/:id',component:CompletePage},{path:'tabs/overview',component:CompletePage}]),
 {provide:AuthService,useValue:{currentUser:signal({uid:fixture.uid}),bootstrap:async()=>({})}},
 {provide:ApiService,useValue:api},
 {provide:AddDeviceModalService,useValue:{close:async()=>{}}},
 {provide:ScreenCacheService,useValue:{markStale:()=>{},fetch:async()=>({})}}
]}).catch(e=>console.error('Pairing fixture failed',e));
