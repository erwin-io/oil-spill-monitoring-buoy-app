import {Injectable,inject} from '@angular/core';
import {NavigationEnd,Router} from '@angular/router';
import {Capacitor,registerPlugin} from '@capacitor/core';
import {App} from '@capacitor/app';

interface NativeStatusBar {
 // Keep the existing bridge method compatible with older native builds.
 setBusy(options:{busy:boolean}):Promise<void>;
}
const nativeBar=registerPlugin<NativeStatusBar>('BlueGuardStatusBar');

/** Current white-header monitoring pages. Other pages retain primary blue. */
export function usesLightStatusSurface(url:string):boolean{
 const path=url.split(/[?#]/,1)[0].replace(/\/$/,'');
 return path==='/tabs/overview'||path==='/tabs/readings'||
  /^\/tabs\/buoys\/[^/]+(?:\/(?:history|trends))?$/.test(path)||
  /^\/tabs\/alerts\/[^/]+$/.test(path);
}

/** One owner for system-bar contrast, including route changes and overlays.
 * Auth progress takes precedence over blue fullscreen modals and the route. */
@Injectable({providedIn:'root'})
export class AuthStatusBarService {
 private readonly router=inject(Router);
 private started=false;
 private busyCount=0;
 private readonly blueModals=new Set<Element>();
 private applied:boolean|undefined;
 private pending:Promise<void>=Promise.resolve();

 start():void{
  if(this.started||!Capacitor.isNativePlatform())return;
  this.started=true;
  this.router.events.subscribe(event=>{
   if(event instanceof NavigationEnd)void this.refresh();
  });
  if(typeof document!=='undefined'){
   document.addEventListener('ionModalWillPresent',this.modalPresented);
   document.addEventListener('ionModalDidDismiss',this.modalDismissed);
   document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible')void this.refresh(true);
   });
  }
  // Like SeeFix Reporter, use the native foreground event for Android resume.
  // Keep the document visibility/focus fallback for WebView transitions.
  void App.addListener('appStateChange',({isActive})=>{
   if(isActive)void this.refresh(true);
  }).catch(()=>{});
  if(typeof window!=='undefined')window.addEventListener('focus',()=>{void this.refresh(true);});
  void this.refresh();
 }
 private modalPresented=(event:Event):void=>{
  const modal=event.target;
  if(modal instanceof Element&&modal.matches('ion-modal.add-device-fullscreen,ion-modal.blueguard-settings-modal')){
   this.blueModals.add(modal);void this.refresh();
  }
 };
 private modalDismissed=(event:Event):void=>{
  const modal=event.target;
  if(modal instanceof Element&&this.blueModals.delete(modal))void this.refresh();
 };
 async setBusy(busy:boolean):Promise<void>{
  if(!Capacitor.isNativePlatform())return;
  this.busyCount=Math.max(0,this.busyCount+(busy?1:-1));
  await this.refresh();
 }
 private refresh(force=false):Promise<void>{
  // Serialize bridge calls, and calculate the current surface when each runs.
  // A late auth-overlay teardown must not restore blue over a white Home.
  this.pending=this.pending.then(async()=>{
   const light=this.busyCount>0||(!this.blueModals.size&&usesLightStatusSurface(this.router.url));
   if(!force&&this.applied===light)return;
   try{await nativeBar.setBusy({busy:light});this.applied=light;}
   catch{this.applied=undefined;/* Web/stale native builds must not block auth or navigation. */}
  });
  return this.pending;
 }
}
