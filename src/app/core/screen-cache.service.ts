import {Injectable,inject,signal} from '@angular/core';
import {AuthService} from './auth.service';
import {RealtimeService} from './realtime.service';
import {ApiService} from './api.service';
import {firstValueFrom} from 'rxjs';
import type {Device} from './models';

// Only these read-only screen snapshots are persisted, never JWTs, passwords,
// device upload keys, claim codes, or Firebase email action credentials.
export type ScreenKey='recent-readings'|'devices'|'alerts'|'invitations'|'transfers'|`alert:${string}`|`alert-access:${string}`|`device-detail:${string}`|`history:${string}:${string}`;
interface Snapshot<T=unknown>{
 key:string;
 uid:string;
 schema:number;
 storedAt:number;
 data:T;
}
const DB_NAME='blueguard-screen-snapshots';
const STORE='snapshots';
const SCHEMA=1;
const MAX_AGE_MS=7*24*60*60*1000;
const MAX_SNAPSHOTS=80;
const MAX_ENTRY_BYTES=256*1024;
const MAX_TOTAL_BYTES=12*1024*1024;

function transactionResult<T>(request:IDBRequest<T>):Promise<T>{
 return new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error??new Error('IndexedDB request failed'));
 });
}

// IndexedDB is best-effort. On browsers with unavailable/evicted/blocked
// storage, the app remains functional through the in-memory cache and API.
@Injectable({providedIn:'root'})
export class ScreenCacheService{
 private auth=inject(AuthService);
 private realtime=inject(RealtimeService);
 private api=inject(ApiService);
 private database?:Promise<IDBDatabase|null>;
 private currentUid:string|null=null;
 private generation=0;
 private keyVersions=new Map<ScreenKey,number>();
 private membership:Set<string>|undefined;
 private entries=new Map<ScreenKey,Snapshot>();
 private loaded=new Set<ScreenKey>();
 private pending=new Map<ScreenKey,Promise<unknown>>();
 private hydratePending=new Map<ScreenKey,Promise<unknown>>();
 private stale=new Set<ScreenKey>();
 private subscribedIds='';
 private subscribedUid:string|null=null;
 private writes=new Set<Promise<void>>();
 readonly version=signal(0);

 constructor(){
  if(typeof window!=='undefined'){
   window.addEventListener('blueguard:session-ended',()=>{
    const uid=this.auth.profile()?.uid??this.currentUid;
    this.clearMemory();this.currentUid=null;
    // Wait for any already-started IndexedDB write before purging, otherwise
    // an out-of-order write could recreate an offline snapshot after logout.
    const pending=[...this.writes];
    if(uid)void Promise.allSettled(pending).then(()=>this.purge(uid));
   });
  }
 }
 private emit(){this.version.update(v=>v+1);}
 // Call only from imperative lifecycle/event/network methods, never from
 // template getters. Synchronizing identity clears the cache, disconnects
 // Pusher and writes Angular signals; doing that during template evaluation
 // raises NG0600 and can leave the screen stuck in its loading state.
 private identity():string|null{
  const uid=this.auth.profile()?.uid??null;
  if(uid!==this.currentUid){
   this.clearMemory();
   this.currentUid=uid;
  }
  return uid;
 }
 // Pure read guard for Angular templates. A stale snapshot from a previous
 // user is neither returned nor used to authorize/skip network requests.
 // The next imperative ensure()/fetch()/connectRealtime() reconciles identity.
 private readableUid():string|null{
  const uid=this.auth.profile()?.uid??null;
  return uid&&uid===this.currentUid?uid:null;
 }
 private clearMemory(){
  this.generation++;this.keyVersions.clear();this.membership=undefined;
  this.entries.clear();this.loaded.clear();this.pending.clear();
  this.hydratePending.clear();this.stale.clear();
  this.subscribedIds='';this.subscribedUid=null;
  this.realtime.disconnect();
  this.emit();
 }
 private async db():Promise<IDBDatabase|null>{
  if(this.database)return this.database;
  if(typeof indexedDB==='undefined')return null;
  this.database=new Promise(resolve=>{
   try{
    const req=indexedDB.open(DB_NAME,SCHEMA);
    req.onupgradeneeded=()=>{
     const db=req.result;
     if(!db.objectStoreNames.contains(STORE))db.createObjectStore(STORE,{keyPath:'key'});
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>resolve(null);
    req.onblocked=()=>resolve(null);
   }catch{resolve(null);}
  });
  return this.database;
 }
 private storageKey(uid:string,key:ScreenKey){return uid+'|'+key;}
 private deviceOf(key:ScreenKey):string|undefined{
  if(key.startsWith('device-detail:'))return key.slice('device-detail:'.length);
  if(key.startsWith('history:'))return key.split(':')[1];
  return undefined;
 }
 private scopeAllowed(key:ScreenKey):boolean{
  const id=this.deviceOf(key);return !id||!this.membership||this.membership.has(id);
 }
 private valid(uid:string,generation:number,key:ScreenKey,version:number):boolean{
  return this.identity()===uid&&this.generation===generation&&(this.keyVersions.get(key)??0)===version;
 }
 private denied(error:unknown):boolean{
  const status=(error as {status?:number}|null)?.status;
  return status===401||status===403||status===404;
 }
 private forget(key:ScreenKey){
  this.keyVersions.set(key,(this.keyVersions.get(key)??0)+1);
  this.entries.delete(key);this.loaded.delete(key);this.pending.delete(key);this.hydratePending.delete(key);this.stale.delete(key);this.emit();
 }
 private async deleteStored(uid:string,match:(key:string)=>boolean):Promise<void>{
  try{
   await Promise.allSettled([...this.writes]);
   const db=await this.db();if(!db)return;
   const keys=await transactionResult(db.transaction(STORE,'readonly').objectStore(STORE).getAllKeys());
   const tx=db.transaction(STORE,'readwrite');
   const prefix=uid+'|';
   for(const key of keys)if(typeof key==='string'&&key.startsWith(prefix)&&match(key.slice(prefix.length)))tx.objectStore(STORE).delete(key);
   await new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
  }catch{/* best-effort storage */}
 }
 async forgetDevice(id:string):Promise<void>{
  const uid=this.identity();if(!uid)return;
  const matches=(key:string)=>key==='device-detail:'+id||key.startsWith('history:'+id+':');
  for(const key of new Set([...this.entries.keys(),...this.pending.keys(),...this.hydratePending.keys()]))if(matches(key))this.forget(key);
  if(this.membership)this.membership.delete(id);
  await this.deleteStored(uid,matches);
 }
 private reconcileMembership(uid:string,value:unknown){
  const items=(value as {items?:{id:string}[]})?.items;
  if(!Array.isArray(items))return;
  const next=new Set(items.map(d=>d.id));
  const changed=!this.membership||this.membership.size!==next.size||[...next].some(id=>!this.membership!.has(id));
  this.membership=next;
  for(const key of new Set([...this.entries.keys(),...this.pending.keys(),...this.hydratePending.keys()])){
   const id=this.deviceOf(key);if(id&&!next.has(id))this.forget(key);
  }
  if(changed)void this.deleteStored(uid,key=>{const id=this.deviceOf(key as ScreenKey);return Boolean(id&&this.currentUid===uid&&this.membership&&!this.membership.has(id));});
 }
 private async read<T>(uid:string,key:ScreenKey):Promise<Snapshot<T>|undefined>{
  try{
   const db=await this.db();if(!db)return;
   const row=await transactionResult(db.transaction(STORE,'readonly')
    .objectStore(STORE).get(this.storageKey(uid,key))) as Snapshot<T>|undefined;
   if(!row||row.uid!==uid||row.schema!==SCHEMA||
       !Number.isFinite(row.storedAt)||Date.now()-row.storedAt>MAX_AGE_MS)return;
   return row;
  }catch{return;}
 }
 private async save<T>(row:Snapshot<T>):Promise<void>{
  try{
   const serialized=JSON.stringify(row);
   if(serialized.length>MAX_ENTRY_BYTES)return;
   const db=await this.db();if(!db)return;
   const tx=db.transaction(STORE,'readwrite');
   tx.objectStore(STORE).put(row);
   await new Promise<void>((resolve,reject)=>{
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error);
   });
   // Purge old/oversized records, including abandoned accounts. This is a
   // bounded snapshot store, not an unbounded telemetry/alert archive.
   await this.prune(db);
  }catch{/* QuotaExceededError / private WebView: memory cache remains usable. */}
 }
 private async prune(db:IDBDatabase):Promise<void>{
  try{
   const records=await transactionResult(db.transaction(STORE,'readonly')
    .objectStore(STORE).getAll()) as Snapshot[];
   const sorted=records.map(r=>({key:r.key,at:r.storedAt,
    bytes:JSON.stringify(r).length})).sort((a,b)=>b.at-a.at);
   let count=0,size=0;
   const remove:string[]=[];
   for(const row of sorted){
    if(!Number.isFinite(row.at)||Date.now()-row.at>MAX_AGE_MS||
       count>=MAX_SNAPSHOTS||size+row.bytes>MAX_TOTAL_BYTES){remove.push(row.key);continue;}
    count++;size+=row.bytes;
   }
   if(!remove.length)return;
   const tx=db.transaction(STORE,'readwrite');
   const store=tx.objectStore(STORE);
   for(const key of remove)store.delete(key);
  }catch{/* Best effort eviction. */}
 }
 private async purge(uid:string):Promise<void>{
  try{
   const db=await this.db();if(!db)return;
   const store=db.transaction(STORE,'readonly').objectStore(STORE);
   const keys=await transactionResult(store.getAllKeys());
   const tx=db.transaction(STORE,'readwrite');
   for(const key of keys)if(typeof key==='string'&&key.startsWith(uid+'|'))
    tx.objectStore(STORE).delete(key);
  }catch{/* Storage absence never prevents logout. */}
 }
 peek<T>(key:ScreenKey):T|undefined{
  const uid=this.readableUid();
  if(!uid||!this.scopeAllowed(key))return;
  const entry=this.entries.get(key);
  return entry?.uid===uid&&Date.now()-entry.storedAt<=MAX_AGE_MS?entry.data as T:undefined;
 }
 hasSnapshot(key:ScreenKey):boolean{
  const uid=this.readableUid();
  return this.peek(key)!==undefined;
 }
 isStale(key:ScreenKey):boolean{
  // Reading a signal is safe inside a template; writing one is not.
  this.version();
  return this.readableUid()!==null&&this.stale.has(key);
 }
 lastUpdated(key:ScreenKey):number|undefined{
  const uid=this.readableUid();
  const entry=this.entries.get(key);
  return uid&&entry?.uid===uid?entry.storedAt:undefined;
 }
 needsNetwork(key:ScreenKey):boolean{
  // Template/lifecycle callers can inspect this without triggering a reset.
  return !this.readableUid()||!this.loaded.has(key);
 }
 async hydrate<T>(key:ScreenKey):Promise<T|undefined>{
  const uid=this.identity();
  if(!uid||!this.scopeAllowed(key))return;
  if(this.entries.has(key))return this.peek<T>(key);
  const generation=this.generation,version=this.keyVersions.get(key)??0;
  const existing=this.hydratePending.get(key);
  if(existing)return existing as Promise<T|undefined>;
  const work=(async()=>{
   const row=await this.read<T>(uid,key);
   if(this.valid(uid,generation,key,version)&&this.scopeAllowed(key)&&row&&!this.entries.has(key)){
    this.entries.set(key,row);this.emit();
    if(key==='devices')this.connectRealtime();
   }
   return this.valid(uid,generation,key,version)?this.peek<T>(key):undefined;
  })();
  this.hydratePending.set(key,work);
  try{return await work;}finally{
   if(this.hydratePending.get(key)===work)this.hydratePending.delete(key);
  }
 }
 async fetch<T>(key:ScreenKey,loader:()=>Promise<T>,force=false):Promise<T>{
  const uid=this.identity();
  if(!uid)throw new Error('Sign in required');
  const inflight=this.pending.get(key);
  if(inflight){
   // A manual refresh arriving during the initial load joins that load;
   // subsequent explicit refresh can be requested after it completes.
   return inflight as Promise<T>;
  }
  if(!force&&this.loaded.has(key)&&this.entries.has(key))
   return this.entries.get(key)!.data as T;
  const generation=this.generation,version=this.keyVersions.get(key)??0;
  const task=(async()=>{
   let value:T;
   try{value=await loader();}catch(error){
    if(this.valid(uid,generation,key,version)&&this.denied(error)){
     const status=(error as {status?:number})?.status;
     const id=this.deviceOf(key);
     if(status===401||(status===403&&key==='devices')){await this.clearOnLogout();}
     else if(id){await this.forgetDevice(id);}
     else{this.forget(key);await this.deleteStored(uid,k=>k===key);}
    }
    throw error;
   }
   if(!this.valid(uid,generation,key,version))throw new Error('Account or access changed during loading');
   const row:Snapshot<T>={key:this.storageKey(uid,key),uid,schema:SCHEMA,
    storedAt:Date.now(),data:value};
   this.entries.set(key,row);
   this.loaded.add(key);
   this.stale.delete(key);
   this.emit();
   const write=this.save(row);
   this.writes.add(write);
   void write.finally(()=>this.writes.delete(write));
   if(key==='devices'){this.reconcileMembership(uid,value);this.connectRealtime();}
   return value;
  })();
  this.pending.set(key,task);
  try{return await task;}finally{
   if(this.pending.get(key)===task)this.pending.delete(key);
  }
 }
 async ensure<T>(key:ScreenKey,loader:()=>Promise<T>,
  onData:(data:T,fromDisk:boolean)=>void,force=false):Promise<void>{
  const uid=this.identity();
  if(!uid)throw new Error('Sign in required');
  const generation=this.generation,version=this.keyVersions.get(key)??0;
  // Start disk and network concurrently. The first available snapshot paints;
  // a late IndexedDB read must never replace a fresher network result.
  let deliveredFresh=false;
  const disk=this.hydrate<T>(key).then(snapshot=>{
   if(!deliveredFresh&&snapshot!==undefined&&this.valid(uid,generation,key,version))onData(snapshot,true);
  });
  // Every page entry revalidates, while overlapping requests still coalesce.
  // force controls the caller's API bypass header, not local visibility.
  const network=this.fetch(key,loader,true).then(fresh=>{
   if(this.valid(uid,generation,key,version)){deliveredFresh=true;onData(fresh,false);}
  });
  const results=await Promise.allSettled([disk,network]);
  for(const result of results)if(result.status==='rejected')throw result.reason;
 }
 markStale(keys:ScreenKey[]=['devices','alerts','invitations','transfers','recent-readings']){
  if(!this.identity())return;
  keys.forEach(k=>this.stale.add(k));
  for(const key of this.entries.keys())if(this.deviceOf(key))this.stale.add(key);
  this.emit();
 }
 // One Pusher session per user/device membership. Switching Ionic tabs never
 // disconnects/reconnects or triggers a second API configuration request.
 connectRealtime():void{
  const uid=this.identity();
  if(!uid)return;
  const devices=this.peek<{items:{id:string}[]}>('devices');
  const ids=(devices?.items??[]).map(d=>d.id).sort();
  const key=ids.join('|');
  if(this.subscribedUid===uid&&this.subscribedIds===key)return;
  this.subscribedUid=uid;this.subscribedIds=key;
  this.realtime.connect(ids,()=>{
   // Legacy mode preserves manual refresh. Public monitoring refreshes one
   // shared list per debounced Pusher event (or fallback poll), not per page.
   this.markStale();
   if(this.auth.profile()?.publicMonitoring===true){
    void this.fetch<{items:Device[]}>('devices',()=>firstValueFrom(this.api.devices(true)),true)
     .catch(()=>{/* Retain the stale marker and retry on the next event/poll. */});
   }
  });
 }
 async clearOnLogout():Promise<void>{
  const uid=this.auth.profile()?.uid??this.currentUid;
  this.clearMemory();
  this.currentUid=null;
  // A pending persistence write must not recreate a just-cleared snapshot.
  await Promise.allSettled([...this.writes]);
  if(uid)await this.purge(uid);
 }
 async update<T>(key:ScreenKey,data:T):Promise<void>{
  const uid=this.identity();if(!uid)return;
  // A mutation-authoritative update must not be overwritten by an older GET.
  this.forget(key);
  const row:Snapshot<T>={key:this.storageKey(uid,key),uid,
   schema:SCHEMA,storedAt:Date.now(),data};
  this.entries.set(key,row);this.loaded.add(key);this.emit();
  if(key==='devices')this.reconcileMembership(uid,data);
  const write=this.save(row);this.writes.add(write);
  try{await write;}finally{this.writes.delete(write);}
 }
}
