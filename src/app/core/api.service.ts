import {inject,Injectable} from '@angular/core';import {HttpClient} from '@angular/common/http';import {Observable,from,firstValueFrom,map} from 'rxjs';
import {environment} from '../../environments/environment';import {Device,Alert,Health,Measurement,Config,Page,Profile} from './models';
import {consumerReadingEntry,type ConsumerReadingSummary,type ReadingEntry} from './reading-display';
export type PairState='WAITING_FOR_PAIR'|'PENDING'|'CONFIRMED'|'EXPIRED'|'CONFLICT'|'CANCELLED'|'ALREADY_OWNED';
export interface PairIntent {deviceId:string;intentId:string;state:PairState;expiresAt:string}
@Injectable({providedIn:'root'})export class ApiService{
 private http=inject(HttpClient);private url=environment.api;
 // Cache remains server-side; use this only for a Pusher event or manual refresh.
 private freshHeaders(fresh:boolean):Record<string,string>|undefined{
  return fresh?{'X-BlueGuard-Cache-Refresh':'true'}:undefined;
 }
 // The V2 global feed replaces one history request per buoy on public Home.
 recentReadingSummaries(fresh=false):Observable<ReadingEntry[]>{
  const v2=this.url.replace(/\/api\/v1\/?$/,'/api/v2');
  return this.http.get<Page<ConsumerReadingSummary>>(`${v2}/readings`,{
   params:{order:'measuredAt',limit:'5'},headers:this.freshHeaders(fresh)
  }).pipe(map(page=>page.items.map(consumerReadingEntry)));
 }
 me():Observable<Profile>{return this.http.get<Profile>(`${this.url}/auth/me`)}
 devicesPage(cursor?:string,fresh=false):Observable<{items:Device[];nextCursor:string|null}>{
  const params:Record<string,string>={limit:'100'};
  if(cursor)params['cursor']=cursor;
  return this.http.get<{items:Device[];nextCursor:string|null}>(`${this.url}/devices`,{params,headers:this.freshHeaders(fresh)});
 }
 devices(fresh=false):Observable<{items:Device[]}>{
  return from((async()=>{
   const items:Device[]=[],seen=new Set<string>();
   let cursor:string|undefined;
   for(let pageNo=0;pageNo<500;pageNo++){
    const page=await firstValueFrom(this.devicesPage(cursor,fresh));
    items.push(...page.items);
    if(!page.nextCursor)return {items};
    if(seen.has(page.nextCursor))throw new Error('Device pagination cursor repeated');
    seen.add(page.nextCursor);cursor=page.nextCursor;
   }
   throw new Error('Device listing exceeded pagination safety bound');
  })());
 }
 device(id:string,fresh=false):Observable<Device>{return this.http.get<Device>(`${this.url}/devices/${encodeURIComponent(id)}`,{headers:this.freshHeaders(fresh)})}
 subscribeDevice(id:string):Observable<{deviceId:string;subscribed:boolean}>{
  return this.http.put<{deviceId:string;subscribed:boolean}>(`${this.url}/devices/${encodeURIComponent(id)}/subscription`,{});
 }
 unsubscribeDevice(id:string):Observable<{deviceId:string;subscribed:boolean}>{
  return this.http.delete<{deviceId:string;subscribed:boolean}>(`${this.url}/devices/${encodeURIComponent(id)}/subscription`);
 }
 // The private QR credential is sent only to the authenticated API over HTTPS.
 createPairIntent(id:string,qrCredential:string):Observable<PairIntent>{
  return this.http.post<PairIntent>(`${this.url}/devices/${encodeURIComponent(id)}/pair-intents`,{qrCredential});
 }
 pairIntentStatus(id:string,intentId:string):Observable<PairIntent>{
  return this.http.get<PairIntent>(`${this.url}/devices/${encodeURIComponent(id)}/pair-intents/${encodeURIComponent(intentId)}`);
 }
 cancelPairIntent(id:string,intentId:string):Observable<PairIntent>{
  return this.http.delete<PairIntent>(`${this.url}/devices/${encodeURIComponent(id)}/pair-intents/${encodeURIComponent(intentId)}`);
 }
 incomingTransfers(fresh=false):Observable<{items:{deviceId:string;requestId:string;expiresAt:string}[]}>{return this.http.get<{items:{deviceId:string;requestId:string;expiresAt:string}[]}>(`${this.url}/transfers/incoming`,{headers:this.freshHeaders(fresh)})}
 startTransfer(id:string,email:string):Observable<{deviceId:string;requestId:string;state:string;expiresAt:string}>{return this.http.post<{deviceId:string;requestId:string;state:string;expiresAt:string}>(`${this.url}/devices/${encodeURIComponent(id)}/transfer`,{email})}
 cancelTransfer(id:string):Observable<unknown>{return this.http.delete(`${this.url}/devices/${encodeURIComponent(id)}/transfer`)}
 acceptTransfer(id:string,requestId:string):Observable<{access:'OWNER'}>{return this.http.post<{access:'OWNER'}>(`${this.url}/devices/${encodeURIComponent(id)}/transfer/accept`,{requestId})}
  invitations(fresh=false):Observable<{items:{deviceId:string;invitedAt:string}[]}>{return this.http.get<{items:{deviceId:string;invitedAt:string}[]}>(`${this.url}/invitations`,{headers:this.freshHeaders(fresh)})}
 acceptInvitation(id:string):Observable<{deviceId:string;access:'VIEWER'}>{return this.http.post<{deviceId:string;access:'VIEWER'}>(`${this.url}/devices/${encodeURIComponent(id)}/invitations/accept`,{})}
 inviteViewer(id:string,email:string):Observable<{deviceId:string;email:string;status:'PENDING'}>{return this.http.post<{deviceId:string;email:string;status:'PENDING'}>(`${this.url}/devices/${encodeURIComponent(id)}/invitations`,{email})}
 history(id:string,cursor?:string,limit=30,fresh=false,order:'measuredAt'|'receivedAt'='measuredAt'):Observable<Page<Measurement>>{const params:Record<string,string>={limit:String(limit),order};if(cursor)params['cursor']=cursor;return this.http.get<Page<Measurement>>(`${this.url}/devices/${encodeURIComponent(id)}/measurements`,{params,headers:this.freshHeaders(fresh)})}
 latest(id:string,fresh=false):Observable<Measurement>{return this.http.get<Measurement>(`${this.url}/devices/${encodeURIComponent(id)}/measurements/latest`,{headers:this.freshHeaders(fresh)})}
 health(id:string,fresh=false):Observable<Page<Health>>{return this.http.get<Page<Health>>(`${this.url}/devices/${encodeURIComponent(id)}/health`,{headers:this.freshHeaders(fresh)})}
 alerts(cursor?:string,status?:string,fresh=false):Observable<Page<Alert>>{const params:Record<string,string>={limit:'30'};if(cursor)params['cursor']=cursor;if(status)params['status']=status;return this.http.get<Page<Alert>>(`${this.url}/alerts`,{params,headers:this.freshHeaders(fresh)})}
 alert(id:string,fresh=false):Observable<Alert>{return this.http.get<Alert>(`${this.url}/alerts/${encodeURIComponent(id)}`,{headers:this.freshHeaders(fresh)})}
 markAllRead():Observable<{readAt:string;deviceCount:number}>{return this.http.post<{readAt:string;deviceCount:number}>(`${this.url}/notifications/read-all`,{})}
 markRead(id:string):Observable<{alertId:string;unread:boolean}>{return this.http.post<{alertId:string;unread:boolean}>(`${this.url}/alerts/${encodeURIComponent(id)}/read`,{})}
 acknowledge(id:string):Observable<unknown>{return this.http.patch(`${this.url}/alerts/${encodeURIComponent(id)}/acknowledge`,{})}
 config(id:string):Observable<Config>{return this.http.get<Config>(`${this.url}/devices/${encodeURIComponent(id)}/config`)}
 updateConfig(id:string,c:Config):Observable<Config>{return this.http.put<Config>(`${this.url}/devices/${encodeURIComponent(id)}/config`,c)}
 startPushSession(installationId:string):Observable<{sessionId:string;sessionSecret:string;expiresAt:string}>{
  return this.http.post<{sessionId:string;sessionSecret:string;expiresAt:string}>(`${this.url}/notifications/sessions`,{installationId})
 }
 refreshPushSession(sessionId:string,sessionSecret:string):Observable<{expiresAt:string}>{
  return this.http.post<{expiresAt:string}>(`${this.url}/notifications/sessions/${encodeURIComponent(sessionId)}/refresh`,{sessionSecret})
 }
 endPushSession(sessionId:string,sessionSecret:string):Observable<{revoked:boolean}>{
  return this.http.request<{revoked:boolean}>('DELETE',`${this.url}/notifications/sessions/${encodeURIComponent(sessionId)}`,{body:{sessionSecret}})
 }
 registerToken(token:string,sessionId:string,sessionSecret:string):Observable<unknown>{
  return this.http.post(`${this.url}/notifications/register-device`,{token,platform:'android',provider:'FCM',sessionId,sessionSecret})
 }
 unregisterToken(token:string):Observable<unknown>{return this.http.request('DELETE',`${this.url}/notifications/unregister-device`,{body:{token,platform:'android',provider:'FCM'}})}
}
