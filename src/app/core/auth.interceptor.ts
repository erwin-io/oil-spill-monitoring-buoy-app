import {inject} from '@angular/core';import {HttpInterceptorFn} from '@angular/common/http';import {from,switchMap} from 'rxjs';import {AuthService} from './auth.service';import {environment} from '../../environments/environment';
export const authInterceptor:HttpInterceptorFn=(req,next)=>{
 // Only the configured API origin and version prefixes receive Firebase tokens.
 const v1=environment.api.replace(/\/$/,'');
 const v2=v1.replace(/\/api\/v1$/,'/api/v2');
 if(!(req.url.startsWith(v1+'/')||req.url.startsWith(v2+'/'))||req.url.endsWith('/auth/bootstrap'))return next(req);
 const auth=inject(AuthService);return from(auth.token()).pipe(switchMap(t=>next(req.clone({setHeaders:{Authorization:`Bearer ${t}`}}))));
};
