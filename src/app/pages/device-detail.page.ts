import {oilPresentation,qualityFlag,readingStatus,resultTone,connectivity,oilSignalLabel,retestReason} from '../core/reading-display';
import {uiError} from '../core/ui-error';
import {Component,inject} from '@angular/core';import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';import {RouterLink,ActivatedRoute,Router} from '@angular/router';import {firstValueFrom} from 'rxjs';
import {IonContent,IonHeader,IonToolbar,IonTitle,IonButton,IonBackButton,IonButtons,IonInput,IonRefresher,IonRefresherContent} from '@ionic/angular/standalone';
import {ApiService} from '../core/api.service';
import {AuthService} from '../core/auth.service';
import {ScreenCacheService} from '../core/screen-cache.service';import {Device,Measurement,Health} from '../core/models';
type DetailSnapshot={device:Device;latest?:Measurement;health?:Health};
@Component({standalone:true,imports:[CommonModule,FormsModule,RouterLink,IonContent,IonHeader,IonToolbar,IonTitle,IonButton,IonBackButton,IonButtons,IonInput,IonRefresher,IonRefresherContent],templateUrl:'./device-detail.page.html',styleUrls:['./device-detail.page.scss']})
export class DeviceDetailPage{
 private auth=inject(AuthService);private cache=inject(ScreenCacheService);private router=inject(Router);
 private route=inject(ActivatedRoute);private api=inject(ApiService);id=this.route.snapshot.paramMap.get('id')??'';
 device?:Device;latest?:Measurement;health?:Health;busy=true;error='';inviteEmail='';inviteMessage='';inviting=false;transferEmail='';transferConfirmId='';transferring=false;transferMessage='';
 readonly oilPresentation=oilPresentation;readonly qualityFlag=qualityFlag;readonly readingStatus=readingStatus;readonly resultTone=resultTone;readonly connectivity=connectivity;readonly oilSignalLabel=oilSignalLabel;readonly retestReason=retestReason;
 removeConfirm=false;removing=false;
 private renderedUid:string|null=null;private generation=0;
 private loadingPromise?:Promise<void>;
 updated=0;cachedDisplay=false;
 async removeBuoy(){
  if(this.removing||!this.removeConfirm||!this.device?.publicMonitoring)return;
  const uid=this.auth.currentUser()?.uid;if(!uid)return;
  this.removing=true;this.error='';
  try{
   const result=await firstValueFrom(this.api.unsubscribeDevice(this.id));
   if(this.auth.currentUser()?.uid!==uid)return;
   if(result.deviceId!==this.id||result.subscribed!==false)throw new Error('Unexpected removal response.');
   this.cache.markStale();
   await this.cache.forgetDevice(this.id);
   // Remove the local subscription immediately, including its Pusher channel.
   const cached=this.cache.peek<{items:Device[]}>('devices');
   if(cached)await this.cache.update('devices',{items:cached.items.filter(d=>d.id!==this.id)});
   if(this.auth.currentUser()?.uid!==uid)return;
   this.cache.connectRealtime();
   this.device=undefined;this.latest=undefined;this.health=undefined;
   await this.router.navigate(['/tabs/buoys']);
   await this.auth.bootstrap();
   await this.cache.fetch('devices',()=>firstValueFrom(this.api.devices(true)),true);
  }catch(e){if(this.auth.currentUser()?.uid===uid)this.error=uiError(e);}
  finally{this.removing=false;this.removeConfirm=false;}
 }
 async ionViewWillEnter(){await this.load()}
 async load(e?:any){
  const uid=this.auth.profile()?.uid??null,id=this.id;
  if(this.renderedUid!==uid){
   this.renderedUid=uid;this.generation++;this.device=undefined;this.latest=undefined;this.health=undefined;this.updated=0;this.loadingPromise=undefined;
  }
  if(this.loadingPromise){await this.loadingPromise;e?.target?.complete();return;}
  const generation=++this.generation,key=`device-detail:${id}` as const,force=Boolean(e)||this.cachedDisplay;
  const current=()=>generation===this.generation&&uid===this.auth.profile()?.uid&&id===this.id;
  const summary=this.cache.peek<{items:Device[]}>('devices')?.items.find(d=>d.id===id);
  if(this.device&&!this.cache.hasSnapshot(key)&&!summary){this.device=undefined;this.latest=undefined;this.health=undefined;this.updated=0;}
  if(!this.device&&summary){this.device=summary;this.cachedDisplay=true;}
  this.busy=!this.device;this.error='';
  let completed=false;const complete=()=>{if(!completed){completed=true;e?.target?.complete();}};
  const task=(async()=>{
   try{
    await this.cache.ensure<DetailSnapshot>(key,async()=>{
     // Independent authenticated reads start together; no device-first waterfall.
     const [device,latest,health]=await Promise.all([
      firstValueFrom(this.api.device(id,force)),
      firstValueFrom(this.api.latest(id,force)).catch(error=>{if(error?.status===404)return undefined;throw error;}),
      firstValueFrom(this.api.health(id,force))
     ]);
     return {device,latest,health:health.items[0]};
    },(data,fromDisk)=>{
     if(!current())return;
     this.device=data.device;this.latest=data.latest;this.health=data.health;
     this.updated=this.cache.lastUpdated(key)??Date.now();this.cachedDisplay=fromDisk;this.busy=false;complete();
    },force);
   }catch(error){
    if(!current())return;
    if([401,403,404].includes((error as {status?:number})?.status??0)){
     this.device=undefined;this.latest=undefined;this.health=undefined;this.updated=0;
    }
    this.error=uiError(error);
   }finally{if(current()){this.busy=false;this.loadingPromise=undefined;}complete();}
  })();
  this.loadingPromise=task;await task;
 }
 async requestTransfer(){
  if(this.transferring||this.device?.access!=='OWNER'||this.transferConfirmId.trim()!==this.id)return;
  this.transferring=true;this.transferMessage='';this.error='';
  try{
   const result=await firstValueFrom(this.api.startTransfer(this.id,this.transferEmail.trim()));
   this.transferMessage='Ownership transfer pending recipient acceptance until '+result.expiresAt;
   this.transferEmail='';this.transferConfirmId='';
  }catch(e){this.error=uiError(e)}finally{this.transferring=false}
 }
 async cancelTransfer(){
  if(this.transferring||this.device?.access!=='OWNER')return;this.transferring=true;this.error='';
  try{await firstValueFrom(this.api.cancelTransfer(this.id));this.transferMessage='Pending ownership transfer cancelled.'}
  catch(e){this.error=uiError(e)}finally{this.transferring=false}
 }
  async invite(){if(this.inviting||this.device?.access!=='OWNER')return;this.inviting=true;this.inviteMessage='';this.error='';try{
  await firstValueFrom(this.api.inviteViewer(this.id,this.inviteEmail.trim()));
  this.inviteEmail='';this.inviteMessage='Invitation ready. The verified account must accept it in My Buoys.'
 }catch(e){this.error=uiError(e)}finally{this.inviting=false}}
}
