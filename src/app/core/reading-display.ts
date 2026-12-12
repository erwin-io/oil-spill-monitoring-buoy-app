import type {Device,Measurement} from './models';

export function readingStatus(value?:string|null,schema?:number):string{
 if(!value)return 'Awaiting reading';
 // The V7 pilot is not independently validated.
 if(schema===7)return 'Unable to determine';
 switch(value){
  case 'NORMAL':return 'No oil detected';
  case 'PETROLEUM':case 'PETROLEUM_OIL':return 'Possible oil detected';
  default:return 'Unable to determine';
 }
}
export function resultTone(value:string):string{
 return value==='No oil detected'?'normal':value==='Possible oil detected'?'oil':'unclear';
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
export interface ReadingEntry {deviceId:string;deviceName:string;reading:Measurement}
export async function recentReadings(devices:Device[],load:(id:string)=>Promise<Measurement[]>,byReceipt:boolean):Promise<ReadingEntry[]>{
 const rows:ReadingEntry[]=[];
 for(let start=0;start<devices.length;start+=4){
  const batch=devices.slice(start,start+4);
  const pages=await Promise.all(batch.map(d=>load(d.id)));
  pages.forEach((page,i)=>page.forEach(reading=>rows.push({deviceId:batch[i].id,deviceName:batch[i].name,reading})));
 }
 const sortTime=(m:Measurement)=>Date.parse((byReceipt?validTime(m.receivedAt):validTime(m.measuredAt))??'')||0;
 const seen=new Set<string>();
 return rows.sort((a,b)=>sortTime(b.reading)-sortTime(a.reading))
  .filter(row=>{const id=row.deviceId+'|'+row.reading.measurementId;if(seen.has(id))return false;seen.add(id);return true;}).slice(0,5);
}
