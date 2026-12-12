import {notificationTone,notificationLabel,oilPresentation,qualityFlag,readingStatus,resultTone,connectivity,alertTitle,recentReadings,compareReadingTime,oilSignalLabel,retestReason,consumerReadingEntry,type ReadingEntry} from '../core/reading-display';
import {uiError} from '../core/ui-error';
import {AddDeviceModalService} from '../core/add-device-modal.service';
import {EmptyStateComponent} from './empty-state.component';
import {addIcons} from 'ionicons';
import {addOutline,arrowForwardOutline} from 'ionicons/icons';
import {Component,inject} from '@angular/core';
import {CommonModule} from '@angular/common';
import {RouterLink} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {IonContent,IonHeader,IonToolbar,IonTitle,IonButton,IonRefresher,IonRefresherContent,IonFab,IonFabButton,IonIcon} from '@ionic/angular/standalone';
import {ApiService} from '../core/api.service';
import {AuthService} from '../core/auth.service';
import {ScreenCacheService} from '../core/screen-cache.service';
import {Device,Alert,Page} from '../core/models';
import {RealtimeService} from '../core/realtime.service';
import {PushService} from '../core/push.service';

@Component({standalone:true,
 imports:[CommonModule,RouterLink,IonContent,IonHeader,IonToolbar,IonTitle,IonButton,IonRefresher,IonRefresherContent,IonFab,IonFabButton,IonIcon,EmptyStateComponent],
 templateUrl:'./dashboard.page.html',styleUrls:['./dashboard.page.scss']})
export class DashboardPage{
 readonly addDeviceModal=inject(AddDeviceModalService);
 private api=inject(ApiService);
 private auth=inject(AuthService);
 readonly cache=inject(ScreenCacheService);
 readonly realtime=inject(RealtimeService);
 private push=inject(PushService);
 constructor(){addIcons({addOutline,arrowForwardOutline});}
 avatarFailed=false;
 get avatarUrl(){return this.auth.profile()?.avatarUrl??null;}
 get avatarInitials(){return (this.auth.profile()?.displayName||this.auth.profile()?.email||'BlueGuard').trim().split(/\s+/).slice(0,2).map(s=>s.charAt(0)).join('').toUpperCase()||'B';}
 private localDevices:Device[]=[];
 get devices():Device[]{
  if(this.publicMonitoring){this.cache.version();return this.cache.peek<{items:Device[]}>('devices')?.items??this.localDevices;}
  return this.localDevices;
 }
 set devices(value:Device[]){this.localDevices=value;}
 alerts:Alert[]=[];
 readonly notificationTone=notificationTone;readonly notificationLabel=notificationLabel;readonly oilPresentation=oilPresentation;readonly qualityFlag=qualityFlag;readonly readingStatus=readingStatus;readonly resultTone=resultTone;readonly connectivity=connectivity;readonly alertTitle=alertTitle;readonly oilSignalLabel=oilSignalLabel;readonly retestReason=retestReason;
 recentError='';recentBusy=false;
 get recentReadings():ReadingEntry[]{const ids=new Set(this.devices.map(d=>d.id));return (this.cache.peek<ReadingEntry[]>('recent-readings')??[]).filter(row=>ids.has(row.deviceId)).sort((a,b)=>compareReadingTime(a.reading,b.reading));}
 trackDevice(_index:number,d:Device){return d.id;}
 trackAlert(_index:number,a:Alert){return a.id;}
 trackRecent(_index:number,row:ReadingEntry){return row.deviceId+'|'+row.reading.measurementId;}
 get openAlerts(){return this.cache.peek<Page<Alert>>('alerts')?.openCount??this.alerts.filter(a=>a.status==='OPEN').length}
 get partialAlertCount(){const page=this.cache.peek<Page<Alert>>('alerts');return Boolean(page?.nextCursor&&page.openCount==null);}
 get offline(){return this.devices.filter(d=>connectivity(d)==='Offline').length;}
 get otherConnections(){return this.devices.length-this.online-this.offline;}
 get lastBuoyContact():string|null{const times=this.devices.map(d=>Date.parse(d.lastSeenAt??'')).filter(t=>Number.isFinite(t)&&t<=Date.now());return times.length?new Date(Math.max(...times)).toISOString():null;}
 get savedBuoyData(){this.cache.version();return Boolean(this.error)||this.cache.isStale('devices');}
 get appDataUpdated(){this.cache.version();return this.cache.lastUpdated('devices')??null;}
 busy=true;loadedOnce=false;refreshing=false;error='';updated='';offlineMinutes=60;
 private renderedUid:string|null=null;
 private loadingPromise?:Promise<void>;
 get online(){return this.devices.filter(d=>connectivity(d)==='Online').length}
 get oil(){return this.devices.filter(d=>d.latestClassification==='PETROLEUM').length}
 get suspicious(){return this.devices.filter(d=>['INTERFERENCE','INCONCLUSIVE'].includes(d.latestClassification??'')).length}
 get lowBattery(){return this.devices.filter(d=>d.batteryPercent!==undefined&&d.batteryPercent<20).length}
 get maintenance(){return this.devices.filter(d=>d.cellStatus==='MAINTENANCE_REQUIRED').length}
 get publicMonitoring(){return this.auth.profile()?.publicMonitoring===true;}
 get recentMeasurements(){return this.devices.filter(d=>d.lastMeasurementAt||(d.publicMonitoring&&d.latestMeasurementId&&d.lastSeenAt)).sort((a,b)=>Date.parse(b.lastMeasurementAt??b.lastSeenAt??'')-Date.parse(a.lastMeasurementAt??a.lastSeenAt??'')).slice(0,5)}
 get stale(){return this.cache.isStale('devices')||this.cache.isStale('alerts')||this.cache.isStale('recent-readings');}
 async ionViewWillEnter(){await this.reload();this.avatarFailed=false;await this.push.start();}
 // Realtime lives for the authenticated session; tab switches do not reconnect.
 ionViewWillLeave():void{}
 async reload(event?:any){
  const uid=this.auth.profile()?.uid??null;
  if(this.renderedUid!==uid){
   this.renderedUid=uid;this.devices=[];this.alerts=[];this.loadedOnce=false;this.updated='';
  }
  if(this.loadingPromise){await this.loadingPromise;event?.target?.complete();return;}
  const force=Boolean(event);
  const snapshot= this.cache.hasSnapshot('devices')&&this.cache.hasSnapshot('alerts');
  this.busy=!snapshot&&!this.loadedOnce;
  this.refreshing=false;
  this.error='';
  const task=(async()=>{
   try{
    // In public monitoring the global V2 recent-feed request starts at the
    // same time as both list requests. Legacy mode uses the old scoped feed.
    const publicFeed=this.publicMonitoring;
    this.recentBusy=!this.cache.hasSnapshot('recent-readings');this.recentError='';
    let fallback=!publicFeed;
    const recentWork=publicFeed?this.cache.ensure<ReadingEntry[]>('recent-readings',
     async()=> (await firstValueFrom(this.api.recentReadingSummaries(force||this.cache.isStale('recent-readings')))).items.map(consumerReadingEntry),
     ()=>{this.recentBusy=false;},force).catch(e=>{
      const status=(e as {status?:number})?.status;
      if(status===404||status===422||status===503)fallback=true;
      else if(uid===this.auth.profile()?.uid)this.recentError=uiError(e);
     }):this.cache.hydrate<ReadingEntry[]>('recent-readings');
    await Promise.all([
     recentWork,
     this.cache.ensure<{items:Device[]}>('devices',()=>firstValueFrom(this.api.devices(force)),(data,fromDisk)=>{
      if(uid!==this.auth.profile()?.uid)return;
      if(fromDisk)event?.target?.complete();
      this.devices=data.items;this.loadedOnce=true;this.busy=false;
      this.updated=new Date(this.cache.lastUpdated('devices')??Date.now()).toISOString();
     },force),
     this.cache.ensure<Page<Alert>>('alerts',()=>firstValueFrom(this.api.alerts(undefined,undefined,force)),data=>{
      if(uid!==this.auth.profile()?.uid)return;
      this.alerts=data.items;this.loadedOnce=true;this.busy=false;
     },force)
    ]);
    this.cache.connectRealtime();
    if(fallback&&this.devices.length){
     this.recentBusy=!this.cache.hasSnapshot('recent-readings');this.recentError='';
     const fresh=force||this.cache.isStale('recent-readings');
     const devices=[...this.devices];
     try{await this.cache.fetch<ReadingEntry[]>('recent-readings',async()=>{
      const rows=await recentReadings(devices,async id=>(await firstValueFrom(this.api.history(id,undefined,5,fresh,'measuredAt'))).items,false);
      if(uid!==this.auth.profile()?.uid||devices.map(d=>d.id).sort().join('|')!==this.devices.map(d=>d.id).sort().join('|'))throw Error('Buoy list changed while loading readings');
      return rows;
     },true);}catch(e){if(uid===this.auth.profile()?.uid)this.recentError=uiError(e);}finally{this.recentBusy=false;}
    }else{this.recentBusy=false;}
   }catch(e){if(uid===this.auth.profile()?.uid){if([401,403].includes((e as {status?:number})?.status??0)){this.devices=[];this.alerts=[];}this.error=uiError(e);}}
   finally{this.busy=false;this.refreshing=false;this.loadingPromise=undefined;event?.target?.complete();}
  })();
  this.loadingPromise=task;
  await task;
 }
 async refreshSilent():Promise<void>{
  // Explicitly invoked only by authorized user action, not by Pusher.
  await this.reload({target:{complete:()=>{}}});
 }
}
