/** Version 3 protected label. The credential is kept in memory only. */
export interface DeviceQr {deviceId:string;credential:string}
export function parseDeviceQr(text:string):DeviceQr{
 let value:unknown;
 try{value=JSON.parse(text)}catch{throw new Error('This is not a BlueGuard device QR code.')}
 if(!value||typeof value!=='object'||Array.isArray(value))
  throw new Error('This is not a BlueGuard device QR code.');
 const qr=value as Record<string,unknown>;
 if(Object.keys(qr).sort().join('|')!=='credential|deviceId|v'||qr['v']!==3||
   typeof qr['deviceId']!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(qr['deviceId'])||
   typeof qr['credential']!=='string'||!/^[A-Za-z0-9_-]{32,128}$/.test(qr['credential']))
  throw new Error('This QR code is invalid or unsupported. Scan a BlueGuard version 3 private QR.');
 return {deviceId:qr['deviceId'],credential:qr['credential']};
}

/** Public monitoring label. No ownership credential, secret or arbitrary URL. */
export interface PublicDeviceQr {deviceId:string}
export function parsePublicDeviceQr(text:string):PublicDeviceQr{
 let value:unknown;
 try{value=JSON.parse(text)}catch{throw new Error('Scan a BlueGuard public device QR.')}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid BlueGuard QR.');
 const qr=value as Record<string,unknown>;
 if(Object.keys(qr).sort().join('|')!=='deviceId|v'||qr['v']!==1||
    typeof qr['deviceId']!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(qr['deviceId']))
  throw new Error('Invalid public device QR. Use a version 1 monitoring label.');
 return {deviceId:qr['deviceId']};
}

/** Manual entry uses only the public ID printed on the label. Never accept a
 * URL, private QR credential or JSON here; scanning retains the strict V1 parser. */
export function parsePublicDeviceCode(text:string):string{
 const id=text.trim();
 if(!/^[A-Za-z0-9_-]{1,80}$/.test(id))throw new Error('Enter the buoy ID printed on its label.');
 return id;
}
