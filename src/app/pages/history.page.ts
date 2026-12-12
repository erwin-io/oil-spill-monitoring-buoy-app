import {uiError} from '../core/ui-error';
import {oilPresentation,qualityFlag,readingStatus,resultTone,localDay,compareReadingTime,oilSignalLabel,retestReason} from '../core/reading-display';
import {Component,inject} from '@angular/core';import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';import {ActivatedRoute} from '@angular/router';import {firstValueFrom} from 'rxjs';
import {IonContent,IonHeader,IonToolbar,IonTitle,IonButtons,IonBackButton,IonButton,IonRefresher,IonRefresherContent,IonDatetime,IonModal,IonSelect,IonSelectOption,IonSearchbar,IonList,IonItem,IonLabel} from '@ionic/angular/standalone';
import {ApiService} from '../core/api.service';import {AuthService} from '../core/auth.service';import {ScreenCacheService} from '../core/screen-cache.service';import {Device,Measurement,Page} from '../core/models';
@Component({standalone:true,imports:[CommonModule,FormsModule,IonContent,IonHeader,IonToolbar,IonTitle,IonButtons,IonBackButton,IonButton,IonRefresher,IonRefresherContent,IonDatetime,IonModal,IonSelect,IonSelectOption,IonSearchbar,IonList,IonItem,IonLabel],templateUrl:'./history.page.html',styleUrls:['./history.page.scss']})
export class HistoryPage{
 private api=inject(ApiService);private auth=inject(AuthService);private route=inject(ActivatedRoute);private cache=inject(ScreenCacheService);
 readonly scopedId=this.route.snapshot.paramMap.get('id')??'';id=this.scopedId;
 devices:Device[]=[];items:Measurement[]=[];cursor:string|null=null;busy=false;error='';day='';filter='ALL';updated=0;dateOpen=false;buoyPickerOpen=false;buoySearch='';
 private generation=0;private renderedUid:string|null=null;private renderedId='';
 readonly oilPresentation=oilPresentation;readonly qualityFlag=qualityFlag;readonly readingStatus=readingStatus;readonly resultTone=resultTone;readonly oilSignalLabel=oilSignalLabel;readonly retestReason=retestReason;
 get selectedBuoy(){return this.devices.find(d=>d.id===this.id);}
 get matchingBuoys(){const q=this.buoySearch.trim().toLowerCase();return this.devices.filter(d=>!q||d.name.toLowerCase().includes(q)||d.id.toLowerCase().includes(q));}
 trackBuoy(_index:number,d:Device){return d.id;}
 openBuoyPicker(){if(!this.devices.length)return;this.buoySearch='';this.buoyPickerOpen=true;}
 closeBuoyPicker(){this.buoyPickerOpen=false;this.buoySearch='';}
 async selectBuoy(id:string){if(!this.devices.some(d=>d.id===id))return;this.closeBuoyPicker();if(this.id!==id)await this.choose(id);}
 trackReading(_index:number,m:Measurement){return m.measurementId;}
 get shown(){return this.items.filter(m=>(!this.day||localDay(m.measuredAt)===this.day)&&(this.filter==='ALL'||oilPresentation(m.classification,m.schemaVersion,m.qualityFlags,m.oilSignal).label===this.filter)).sort(compareReadingTime);}
 async ionViewWillEnter(fresh=false){
  const uid=this.auth.profile()?.uid??null;
  if(this.renderedUid!==uid){
   this.renderedUid=uid;this.generation++;this.devices=[];this.items=[];this.cursor=null;this.updated=0;this.day='';this.filter='ALL';this.dateOpen=false;this.closeBuoyPicker();this.id=this.scopedId;this.renderedId='';
  }
  this.error='';
  if(this.scopedId){this.id=this.scopedId;await this.reload(fresh);return;}
  let initial:Promise<void>|undefined;
  try{
   await this.cache.ensure<{items:Device[]}>('devices',()=>firstValueFrom(this.api.devices(fresh)),data=>{
    if(uid!==this.auth.profile()?.uid)return;
    this.devices=data.items;
    const next=data.items.some(d=>d.id===this.id)?this.id:data.items[0]?.id??'';
    if(next!==this.id){this.id=next;this.items=[];this.cursor=null;this.updated=0;this.generation++;if(!next){this.busy=false;this.renderedId='';this.closeBuoyPicker();}}
    if(next&&(!initial||next!==this.renderedId))initial=this.reload(fresh);
   },fresh);
   await initial;
  }catch(error){if(uid===this.auth.profile()?.uid){this.error=uiError(error);if([401,403].includes((error as {status?:number})?.status??0)){this.devices=[];this.items=[];this.cursor=null;this.updated=0;}}}
 }
 setDay(value:string|string[]|null|undefined){if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}/.test(value))this.day=value.slice(0,10);this.dateOpen=false;}
 async refresh(event:{target:EventTarget|null}){try{if(this.scopedId)await this.reload(true);else await this.ionViewWillEnter(true);}finally{await (event.target as HTMLIonRefresherElement|null)?.complete();}}
 async reload(fresh=true){
  if(!this.id){this.items=[];this.cursor=null;return;}
  const generation=++this.generation,uid=this.auth.profile()?.uid,id=this.id;
  if(this.renderedId!==id){this.items=[];this.cursor=null;this.updated=0;this.renderedId=id;}
  const key=`history:${id}:first` as const;
  if(!this.cache.hasSnapshot(key)){this.items=[];this.cursor=null;this.updated=0;}
  this.busy=true;this.error='';
  try{
   await this.cache.ensure<Page<Measurement>>(key,()=>firstValueFrom(this.api.history(id,undefined,30,fresh,'measuredAt')),page=>{
    if(generation!==this.generation||uid!==this.auth.profile()?.uid||id!==this.id)return;
    this.items=page.items;this.cursor=page.nextCursor;this.updated=this.cache.lastUpdated(key)??Date.now();
   },fresh);
  }catch(error){this.failed(error,generation,uid);}
  finally{if(generation===this.generation)this.busy=false;}
 }
 async choose(id:string){if(!this.devices.some(d=>d.id===id))return;this.id=id;await this.reload();}
 async more(fresh=false){
  if(this.busy||!this.id||!this.cursor)return;
  const generation=this.generation,uid=this.auth.profile()?.uid,id=this.id,cursor=this.cursor;
  const key=`history:${id}:after:${cursor}` as const,base=[...this.items];
  this.busy=true;this.error='';
  try{
   await this.cache.ensure<Page<Measurement>>(key,()=>firstValueFrom(this.api.history(id,cursor,30,fresh,'measuredAt')),page=>{
    if(generation!==this.generation||uid!==this.auth.profile()?.uid||id!==this.id)return;
    const seen=new Set(base.map(m=>m.measurementId));
    this.items=[...base,...page.items.filter(m=>{if(seen.has(m.measurementId))return false;seen.add(m.measurementId);return true;})];
    if(page.nextCursor&&page.nextCursor===cursor){this.cursor=null;throw Error('Reading history cursor repeated');}
    this.cursor=page.nextCursor;this.updated=this.cache.lastUpdated(key)??Date.now();
   },fresh);
  }catch(error){this.failed(error,generation,uid);}
  finally{if(generation===this.generation)this.busy=false;}
 }
 private failed(error:unknown,generation:number,uid:string|undefined){
  if(generation!==this.generation||uid!==this.auth.profile()?.uid)return;
  if([401,403,404].includes((error as {status?:number})?.status??0)){this.items=[];this.cursor=null;this.updated=0;}
  this.error=uiError(error);
 }
}
