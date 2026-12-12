import {AfterViewInit,Component,ElementRef,OnDestroy,ViewChild,inject} from '@angular/core';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {ActivatedRoute} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {Chart,registerables} from 'chart.js';
import {IonContent,IonHeader,IonToolbar,IonTitle,IonButtons,IonBackButton,IonSelect,IonSelectOption,IonRefresher,IonRefresherContent,IonButton} from '@ionic/angular/standalone';
import {ApiService} from '../core/api.service';
import {AuthService} from '../core/auth.service';
import {ScreenCacheService} from '../core/screen-cache.service';
import {Measurement,Page} from '../core/models';
import {uiError} from '../core/ui-error';
import {trendPoints,trendMetric,trendOptions,type TrendMetric,type TrendPoint} from '../core/trend-display';
Chart.register(...registerables);
@Component({standalone:true,imports:[CommonModule,FormsModule,IonContent,IonHeader,IonToolbar,IonTitle,IonButtons,IonBackButton,IonSelect,IonSelectOption,IonRefresher,IonRefresherContent,IonButton],templateUrl:'./trends.page.html',styleUrls:['./trends.page.scss']})
export class TrendsPage implements AfterViewInit,OnDestroy{
 @ViewChild('chart')canvas?:ElementRef<HTMLCanvasElement>;
 private chart?:Chart<'line',TrendPoint[]>;private api=inject(ApiService);private auth=inject(AuthService);private cache=inject(ScreenCacheService);
 id=inject(ActivatedRoute).snapshot.paramMap.get('id')??'';
 items:Measurement[]=[];metric:TrendMetric='f1';options=trendOptions;error='';busy=false;updated=0;
 private generation=0;private renderedUid:string|null=null;private initializedMetric=false;
 get selected(){return trendMetric(this.metric);}
 get points(){return trendPoints(this.items,this.metric);}
 get count(){return this.points.filter(p=>p.y!==null).length;}
 get missingTime(){return this.items.filter(m=>!m.measuredAt||!Number.isFinite(Date.parse(m.measuredAt))).length;}
 get latest(){return this.points.filter(p=>p.y!==null).at(-1)?.y??null;}
 get minimum(){const v=this.points.flatMap(p=>p.y===null?[]:[p.y]);return v.length?Math.min(...v):null;}
 get maximum(){const v=this.points.flatMap(p=>p.y===null?[]:[p.y]);return v.length?Math.max(...v):null;}
 get formatValue(){return (v:number|null)=>v===null?'—':this.metric==='classification'?this.selected.categories?.[v]??'Unknown':this.metric==='confidence'?(v*100).toFixed(1)+'%':Number(v.toFixed(2)).toLocaleString();}
 ngAfterViewInit(){this.render();}
 async ionViewWillEnter(){await this.load();}
 async refresh(event:{target:EventTarget|null}){try{await this.load(true);}finally{await (event.target as HTMLIonRefresherElement|null)?.complete();}}
 async load(force=false){
  const uid=this.auth.profile()?.uid??null;
  if(uid!==this.renderedUid){this.renderedUid=uid;this.items=[];this.updated=0;this.initializedMetric=false;this.render();}
  const generation=++this.generation;this.busy=true;this.error='';
  const key=`history:${this.id}:trends` as const;
  try{
   await this.cache.ensure<Page<Measurement>>(key,()=>firstValueFrom(this.api.history(this.id,undefined,100,force,'measuredAt')),page=>{
    if(generation!==this.generation||uid!==this.auth.profile()?.uid)return;
    this.items=page.items;
    if(!this.initializedMetric&&this.items.length){this.metric=this.items.some(m=>m.schemaVersion===7)?'f1':'totalFluorescence';this.initializedMetric=true;}
    this.updated=this.cache.lastUpdated(key)??Date.now();this.render();
   },force);
  }catch(e){
   if(generation!==this.generation||uid!==this.auth.profile()?.uid)return;
   if([401,403,404].includes((e as {status?:number})?.status??0)){this.items=[];this.updated=0;this.render();}
   this.error=uiError(e);
  }finally{if(generation===this.generation)this.busy=false;}
 }
 render(){
  if(!this.canvas)return;
  this.chart?.destroy();this.chart=undefined;
  if(!this.count)return;
  const info=this.selected,categorical=this.metric==='classification';
  const dateLabel=(time:number)=>new Date(time).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  this.chart=new Chart<'line',TrendPoint[]>(this.canvas.nativeElement,{
   type:'line',data:{datasets:[{label:info.label,data:this.points,borderColor:info.color,backgroundColor:info.color+'18',
    borderWidth:2,pointRadius:this.count>40?0:2,pointHoverRadius:5,pointBackgroundColor:info.color,fill:!categorical,showLine:!categorical,tension:0,spanGaps:false}]},
   options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:'nearest',intersect:false},plugins:{legend:{display:false},
    tooltip:{displayColors:false,callbacks:{title:ctx=>ctx.length?dateLabel(ctx[0].parsed.x??0):'',label:ctx=>info.label+': '+this.formatValue(ctx.parsed.y)}}},
    scales:{x:{type:'linear',grid:{display:false},ticks:{maxTicksLimit:4,font:{size:10},callback:v=>dateLabel(Number(v))}},
     y:{beginAtZero:info.zero,grid:{color:'#e6edf5'},ticks:{maxTicksLimit:5,font:{size:10},callback:v=>categorical?info.categories?.[Number(v)]??'':this.metric==='confidence'?(Number(v)*100).toFixed(0)+'%':Number(v).toLocaleString()},...(categorical?{min:0,max:3}: {})}}}
  });
 }
 ngOnDestroy(){this.generation++;this.chart?.destroy();}
}
