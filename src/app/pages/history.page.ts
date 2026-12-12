import {uiError} from '../core/ui-error';
import {readingStatus,resultTone,localDay,compareReadingTime,oilSignalLabel,retestReason} from '../core/reading-display';
import {Component,inject} from '@angular/core';import {CommonModule} from '@angular/common';import {FormsModule} from '@angular/forms';import {ActivatedRoute} from '@angular/router';import {firstValueFrom} from 'rxjs';
import {IonContent,IonHeader,IonToolbar,IonTitle,IonButtons,IonBackButton,IonButton} from '@ionic/angular/standalone';
import {ApiService} from '../core/api.service';import {AuthService} from '../core/auth.service';import {Device,Measurement} from '../core/models';
@Component({standalone:true,imports:[CommonModule,FormsModule,IonContent,IonHeader,IonToolbar,IonTitle,IonButtons,IonBackButton,IonButton],templateUrl:'./history.page.html',styleUrls:['./history.page.scss']})
export class HistoryPage{
 private api=inject(ApiService);private auth=inject(AuthService);private route=inject(ActivatedRoute);
 readonly scopedId=this.route.snapshot.paramMap.get('id')??'';id=this.scopedId;
 devices:Device[]=[];items:Measurement[]=[];cursor:string|null=null;busy=false;error='';day='';filter='ALL';
 private generation=0;
 readonly readingStatus=readingStatus;readonly resultTone=resultTone;readonly oilSignalLabel=oilSignalLabel;readonly retestReason=retestReason;
 get shown(){return this.items.filter(m=>(!this.day||localDay(m.measuredAt)===this.day)&&(this.filter==='ALL'||readingStatus(m.classification,m.schemaVersion,m.qualityFlags)===this.filter)).sort(compareReadingTime);}
 async ionViewWillEnter(){
  this.devices=[];this.items=[];this.cursor=null;this.error='';this.day='';this.filter='ALL';this.id=this.scopedId;
  if(!this.scopedId){
   const uid=this.auth.profile()?.uid;this.busy=true;
   try{const page=await firstValueFrom(this.api.devices());if(uid!==this.auth.profile()?.uid)return;this.devices=page.items;this.id=this.devices[0]?.id??'';}
   catch(e){this.error=uiError(e);return;}finally{this.busy=false;}
  }
  await this.reload(false);
 }
 async reload(fresh=true){++this.generation;this.items=[];this.cursor=null;this.busy=false;await this.more(fresh);}
 async choose(id:string){if(!this.devices.some(d=>d.id===id))return;this.id=id;await this.reload();}
 async more(fresh=false){
  if(this.busy||!this.id)return;
  const generation=this.generation,uid=this.auth.profile()?.uid,id=this.id;
  this.busy=true;this.error='';
  try{
   const page=await firstValueFrom(this.api.history(id,this.cursor??undefined,30,fresh,'measuredAt'));
   if(generation!==this.generation||uid!==this.auth.profile()?.uid||id!==this.id)return;
   const seen=new Set(this.items.map(m=>m.measurementId));
   this.items=[...this.items,...page.items.filter(m=>{if(seen.has(m.measurementId))return false;seen.add(m.measurementId);return true;})];
   if(page.nextCursor&&page.nextCursor===this.cursor){this.cursor=null;throw Error('Reading history cursor repeated');}
   this.cursor=page.nextCursor;
  }catch(e){if(generation===this.generation&&uid===this.auth.profile()?.uid)this.error=uiError(e);}
  finally{if(generation===this.generation)this.busy=false;}
 }
}
