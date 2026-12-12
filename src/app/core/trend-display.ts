import type {Measurement} from './models';
export type TrendMetric='totalFluorescence'|'confidence'|'batteryPercent'|'signalStrengthDbm'|'classification'|'f1'|'f2'|'f3'|'f4'|'f5'|'f6'|'f7'|'f8';
export interface TrendPoint{x:number;y:number|null}
interface MetricInfo{value:TrendMetric;label:string;unit:string;color:string;zero:boolean;categories?:string[]}
const colors=['#7055c8','#3957ca','#096bba','#087a92','#11835b','#887018','#b75c27','#b54453'];
export const trendOptions:MetricInfo[]=[
 ...colors.map((color,i):MetricInfo=>({value:('f'+(i+1)) as TrendMetric,label:'F'+(i+1)+' UV-on count',unit:'Raw counts',color,zero:true})),
 {value:'totalFluorescence',label:'Legacy total fluorescence',unit:'Raw signal',color:'#087a92',zero:true},
 {value:'confidence',label:'Legacy model confidence',unit:'Percent',color:'#7055c8',zero:true},
 {value:'batteryPercent',label:'Battery',unit:'Percent',color:'#11835b',zero:true},
 {value:'signalStrengthDbm',label:'GSM signal',unit:'dBm',color:'#096bba',zero:false},
 {value:'classification',label:'Legacy result categories',unit:'Category (not a risk scale)',color:'#b75c27',zero:false,categories:['Normal','Interference','Unverified','Possible oil']}
];
export function trendMetric(metric:TrendMetric):MetricInfo{return trendOptions.find(m=>m.value===metric)??trendOptions[0];}
export function trendPoints(items:Measurement[],metric:TrendMetric):TrendPoint[]{
 return items.flatMap(m=>{
  // Never substitute server receipt time for a missing collection time.
  const x=Date.parse(m.measuredAt??'');if(!Number.isFinite(x))return [];
  let value:number|null|undefined;
  if(/^f[1-8]$/.test(metric))value=m.schemaVersion===7?m.uvOn?.[metric]:null;
  else if(metric==='classification'){
   if(m.schemaVersion===7)value=null;
   else {const idx=['NORMAL','INTERFERENCE','INCONCLUSIVE','PETROLEUM'].indexOf(m.classification==='PETROLEUM_OIL'?'PETROLEUM':m.classification);value=idx<0?null:idx;}
  }else if(metric==='confidence'||metric==='totalFluorescence')value=m.schemaVersion===7?null:m[metric];
  else if(metric==='batteryPercent'||metric==='signalStrengthDbm')value=m[metric];
  else value=null;
  return [{x,y:typeof value==='number'&&Number.isFinite(value)?value:null}];
 }).sort((a,b)=>a.x-b.x);
}
