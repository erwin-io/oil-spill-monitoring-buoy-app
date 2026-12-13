import type {Device,Measurement} from './models';

const RETEST_FLAGS=['SPECTRUM_OUTSIDE_TRAINING_RANGE','LOW_MODEL_CONFIDENCE','MODEL_INPUT_INVALID','SENSOR_ERROR','SATURATED'];
export function readingStatus(value?:string|null,schema?:number,flags?:string[]):string{
 if(!value)return 'Awaiting oil check';
 if(schema===7||value==='OIL_CHECK_RETEST'||value==='OIL_CHECK_UNVERIFIED'){
  return value==='OIL_CHECK_RETEST'||flags?.some(flag=>RETEST_FLAGS.includes(flag))
   ?'Oil check: retest needed':'Oil check: not verified';
 }
 switch(value){
  case 'NORMAL':return 'No oil detected';
  case 'PETROLEUM':case 'PETROLEUM_OIL':return 'Possible oil detected';
  case 'INTERFERENCE':return 'Oil check: retest needed';
  default:return 'Oil check: not verified';
 }
}
export function resultTone(value:string):string{
 return value==='No oil detected'?'normal':value==='Possible oil detected'?'oil':value==='Oil check: retest needed'?'retest':'unclear';
}
export function oilSignalLabel(value?:string|null):string|null{
 return value==='OIL_LIKE_SIGNAL'?'OIL':value==='NO_OIL_LIKE_SIGNAL'?'NO OIL':null;
}
export function retestReason(flags?:string[]):string|null{
 if(flags?.includes('SPECTRUM_OUTSIDE_TRAINING_RANGE'))return 'Reading outside the tested range';
 if(flags?.includes('LOW_MODEL_CONFIDENCE'))return 'Oil signal not reliable enough';
 if(flags?.some(flag=>RETEST_FLAGS.includes(flag)))return 'Reading needs another check';
 return null;
}
export function compareReadingTime(a:Measurement,b:Measurement):number{
 const time=(v?:string|null)=>Date.parse(validTime(v)??'')||0;
 return time(b.measuredAt)-time(a.measuredAt)||time(b.receivedAt)-time(a.receivedAt);
}
export function connectivity(d:Device,now=Date.now()):string{
 if(d.status==='DISABLED')return 'Disabled';
 const age=now-Date.parse(d.lastSeenAt??'');
 if(!Number.isFinite(age))return 'Not yet online';
 return age>=0&&age<60*60*1000?'Online':'Offline';
}
export function validTime(value?:string|null):string|null{
 return value&&Number.isFinite(Date.parse(value))?value:null;
}
export function readingTime(m:Measurement):string|null{
 return validTime(m.measuredAt)??validTime(m.receivedAt);
}
export function localDay(value?:string|null):string{
 if(!validTime(value))return '';
 const d=new Date(value!);
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
export function alertTitle(type:string):string{
 if(/PETROLEUM|OIL/i.test(type))return 'Possible oil spill';
 if(/OFFLINE/i.test(type))return 'Buoy offline';
 if(/BATTERY/i.test(type))return 'Battery needs attention';
 if(/MAINTENANCE|CELL|SENSOR|PUMP/i.test(type))return 'Buoy needs attention';
 if(/ONLINE/i.test(type))return 'Buoy back online';
 return 'Buoy notification';
}
export function alertAction(type:string):string{
 if(/PETROLEUM|OIL/i.test(type))return 'Avoid contact with suspected oil. Notify the appropriate local authorities or site operator for verification.';
 if(/OFFLINE/i.test(type))return 'Check the buoy connection or contact its operator. The last reading may be outdated.';
 return 'Review the notification and contact the buoy operator if assistance is needed.';
}
export interface ReadingEntry {deviceId:string;deviceName:string;reading:Measurement;reason?:string|null}
export interface ConsumerReadingSummary{id:string;buoyId:string;buoyName:string;result:'NO_OIL_DETECTED'|'POSSIBLE_OIL'|'OIL_CHECK_RETEST'|'OIL_CHECK_UNVERIFIED';reason:string|null;measuredAt:string|null;receivedAt:string|null;oilSignal:Measurement['oilSignal']|null;experimental:boolean}
export function consumerReadingEntry(row:ConsumerReadingSummary):ReadingEntry{
 const classification:Measurement['classification']=row.result==='NO_OIL_DETECTED'?'NORMAL':row.result==='POSSIBLE_OIL'?'PETROLEUM':row.result;
 return {deviceId:row.buoyId,deviceName:row.buoyName,reason:row.reason,reading:{id:row.id,measurementId:row.id,deviceId:row.buoyId,
  measuredAt:row.measuredAt,receivedAt:row.receivedAt??'',classification,schemaVersion:row.experimental?7:undefined,
  oilSignal:row.oilSignal??undefined,confidence:null,totalFluorescence:null}};
}
export async function recentReadings(devices:Device[],load:(id:string)=>Promise<Measurement[]>,byReceipt:boolean):Promise<ReadingEntry[]>{
 const rows:ReadingEntry[]=[];
 for(let start=0;start<devices.length;start+=4){
  const batch=devices.slice(start,start+4);
  const pages=await Promise.all(batch.map(d=>load(d.id)));
  pages.forEach((page,i)=>page.forEach(reading=>rows.push({deviceId:batch[i].id,deviceName:batch[i].name,reading})));
 }
 const sortTime=(m:Measurement)=>Date.parse((byReceipt?validTime(m.receivedAt):validTime(m.measuredAt))??'')||0;
 const seen=new Set<string>();
 return rows.sort((a,b)=>byReceipt?sortTime(b.reading)-sortTime(a.reading):compareReadingTime(a.reading,b.reading))
  .filter(row=>{const id=row.deviceId+'|'+row.reading.measurementId;if(seen.has(id))return false;seen.add(id);return true;}).slice(0,5);
}

/** Presentation is separate from the canonical API/firmware contract. A rejected
 * or experimental result must not become a confirmed oil or clean-water claim. */
export function oilPresentation(value?:string|null,schema?:number,flags?:string[],signal?:string|null){
 const status=readingStatus(value,schema,flags);
 if(!value)return {label:'Awaiting oil check',tone:'unclear',quality:'No reading yet'};
 if(schema===7||status==='Oil check: retest needed'||status==='Oil check: not verified'){
  const rejected=status==='Oil check: retest needed';
  const explicitSignal=oilSignalLabel(signal);
  return {label:explicitSignal??'No prediction',tone:signal==='OIL_LIKE_SIGNAL'?'oil':'unclear',
   quality:rejected?'Experimental — low reliability':schema===7?'Experimental — not validated':'Unverified'};
 }
 return {label:status,tone:resultTone(status),quality:''};
}
const FLAG_INFO:Record<string,{label:string;tone:string;meaning:string}>={
 FILL_NOT_VERIFIED:{label:'Sample fill unverified',tone:'warning',meaning:'The sensor has not verified that the sampling chamber was filled.'},
 UV_STATE_NOT_VERIFIED:{label:'UV light unverified',tone:'warning',meaning:'The UV light state was not independently verified.'},
 MODEL_NOT_VALIDATED:{label:'Model not validated',tone:'info',meaning:'The oil detection model has not passed independent validation.'},
 SPECTRUM_OUTSIDE_TRAINING_RANGE:{label:'Outside tested range',tone:'danger',meaning:'The optical signal is outside the range represented in the training data.'},
 LOW_MODEL_CONFIDENCE:{label:'Low model confidence',tone:'warning',meaning:'The model confidence is below its acceptance threshold.'},
 MODEL_INPUT_INVALID:{label:'Invalid model input',tone:'danger',meaning:'The model could not use the input readings.'},
 SENSOR_ERROR:{label:'Sensor error',tone:'danger',meaning:'An error occurred while collecting sensor data.'},
 SATURATED:{label:'Sensor saturated',tone:'danger',meaning:'The sensor reached its measurement limit.'}
};
export function qualityFlag(flag:string){
 const known=Object.prototype.hasOwnProperty.call(FLAG_INFO,flag)?FLAG_INFO[flag]:undefined;
 return known??{label:flag.toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()),tone:'neutral',meaning:'Additional device quality flag; interpretation not specified.'};
}
export function notificationTone(severity?:string){
 switch(severity?.toUpperCase()){
  case 'CRITICAL':case 'HIGH':return 'danger';
  case 'MEDIUM':case 'WARNING':return 'warning';
  case 'LOW':case 'INFO':return 'info';
  default:return 'neutral';
 }
}
export function notificationLabel(value?:string){
 return value?value.toLowerCase().replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()):'Not reported';
}
