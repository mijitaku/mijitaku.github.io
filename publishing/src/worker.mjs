import {listReservations,saveReservation,changeReservation,uploadImage} from './reservations.mjs';
const OFFICIAL_REPOSITORY='mijitaku/mijitaku.github.io';
const enc=new TextEncoder();
const cookie=(name,value,age)=>`${name}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${age}`;
const cookies=r=>Object.fromEntries((r.headers.get('Cookie')||'').split(';').map(x=>x.trim().split('=')));
const b64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const un64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
async function key(secret){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode(secret)), 'AES-GCM',false,['encrypt','decrypt']);}
export async function seal(data,secret){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(secret),enc.encode(JSON.stringify(data)))));}
export async function open(value,secret){try{const [iv,data]=value.split('.');const result=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(iv)},await key(secret),un64(data))));return result.exp>Date.now()?result:null;}catch{return null;}}
const json=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store',...headers}});
async function gh(path,token){const r=await fetch('https://api.github.com'+path,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','User-Agent':'mijitaku-editor','X-GitHub-Api-Version':'2022-11-28'}});if(!r.ok)throw new Error('GitHub permission check failed');return r.json();}
async function identity(token,env){const [user,repo]=await Promise.all([gh('/user',token),gh('/repos/'+env.REPOSITORY,token)]);if(!repo.permissions?.push)throw new Error('Write permission required');return {login:user.login,repository:env.REPOSITORY};}
// Background credentials are separate from editor login sessions.
export async function dispatchScheduled(controller,env,{fetchImpl=fetch,log=console.log,timeoutMs=10000}={}){
 if(env.SCHEDULED_PUBLICATION_ENABLED!=='true')return {status:'disabled'};
 if(env.REPOSITORY!==OFFICIAL_REPOSITORY)throw new Error('Scheduled publication repository mismatch');
 if(typeof env.PUBLICATION_GITHUB_TOKEN!=='string'||!env.PUBLICATION_GITHUB_TOKEN.trim())throw new Error('Scheduled publication credential missing');
 const abort=new AbortController();
 const timer=setTimeout(()=>abort.abort(),timeoutMs);
 const record={scheduledTime:controller.scheduledTime,httpStatus:null,runId:null};
 try{
  const response=await fetchImpl('https://api.github.com/repos/mijitaku/mijitaku.github.io/actions/workflows/publish-reservations.yml/dispatches',{
   method:'POST',redirect:'error',signal:abort.signal,
   headers:{Authorization:`Bearer ${env.PUBLICATION_GITHUB_TOKEN}`,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'mijitaku-official-scheduler','X-GitHub-Api-Version':'2026-03-10'},
   body:JSON.stringify({ref:'main'})
  });
  record.httpStatus=response.status;
  if(!response.ok)throw new Error('Dispatch rejected');
  if(response.status!==204){
   const body=await response.json();
   if(!Number.isSafeInteger(body.workflow_run_id)||body.workflow_run_id<1)throw new Error('Invalid dispatch response');
   record.runId=body.workflow_run_id;
  }
  log(JSON.stringify(record));
  return record;
 }catch{
  log(JSON.stringify(record));
  // Never propagate upstream response bodies, URLs, headers or credentials.
  throw new Error(abort.signal.aborted?'Scheduled publication timed out':'Scheduled publication dispatch failed');
 }finally{clearTimeout(timer);}
}
export default {async scheduled(controller,env){return dispatchScheduled(controller,env);},async fetch(request,env){
 const url=new URL(request.url),origin=url.origin;
 if(url.pathname==='/health')return json({service:'mijitaku-editor-official',configured:!!(env.GITHUB_CLIENT_ID&&env.GITHUB_CLIENT_SECRET&&env.SESSION_SECRET&&env.REPOSITORY===OFFICIAL_REPOSITORY),enabled:env.PUBLICATION_ENABLED==='true'});
 if(env.REPOSITORY!==OFFICIAL_REPOSITORY)return json({error:'公開先の設定が一致しません。'},503);
 if(!env.GITHUB_CLIENT_ID||!env.GITHUB_CLIENT_SECRET||!env.SESSION_SECRET||!env.REPOSITORY)return json({error:'GitHub連携の設定待ちです。'},503);
 if(url.pathname==='/auth/login'){
  const state=b64(crypto.getRandomValues(new Uint8Array(32)));
  const target=new URL('https://github.com/login/oauth/authorize');target.searchParams.set('client_id',env.GITHUB_CLIENT_ID);target.searchParams.set('redirect_uri',origin+'/auth/callback');target.searchParams.set('state',state);
  return new Response(null,{status:302,headers:{Location:target.href,'Cache-Control':'no-store','Set-Cookie':cookie('__Host-login',state,600)}});
 }
 if(url.pathname==='/auth/callback'){
  if(!url.searchParams.get('state')||url.searchParams.get('state')!==cookies(request)['__Host-login'])return json({error:'ログインを最初からやり直してください。'},400);
  const r=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:env.GITHUB_CLIENT_ID,client_secret:env.GITHUB_CLIENT_SECRET,code:url.searchParams.get('code'),redirect_uri:origin+'/auth/callback'})});
  const t=await r.json();if(!r.ok||!t.access_token)return json({error:'GitHubとの連携に失敗しました。'},401);
  try{await identity(t.access_token,env);}catch{return json({error:'このサイトを編集する権限がありません。'},403);}
  const ttl=Math.min(Number(t.expires_in)||3600,3600);
  const session=await seal({token:t.access_token,exp:Date.now()+ttl*1000},env.SESSION_SECRET);
  const headers=new Headers({Location:'/', 'Cache-Control':'no-store'});headers.append('Set-Cookie',cookie('__Host-session',session,ttl));headers.append('Set-Cookie',cookie('__Host-login','',0));return new Response(null,{status:302,headers});
 }
 if(url.pathname==='/auth/logout'&&request.method==='POST'){
  if(request.headers.get('Origin')!==origin)return json({error:'Forbidden'},403);
  return json({ok:true},200,{'Set-Cookie':cookie('__Host-session','',0)});
 }
 const session=await open(cookies(request)['__Host-session']||'',env.SESSION_SECRET);
 if(url.pathname==='/api/me'){
  if(!session)return json({error:'ログインが必要です。'},401);
  try{return json(await identity(session.token,env));}catch{return json({error:'権限を確認できません。再ログインしてください。'},403);}
 }
 if(url.pathname.startsWith('/api/')) {
  if(!session)return json({error:'ログインが必要です。'},401);
  let user;try{user=await identity(session.token,env);}catch{return json({error:'編集権限を確認できません。'},403);}
  if(request.method==='GET'&&url.pathname==='/api/reservations') {
   try{return json({enabled:env.PUBLICATION_ENABLED==='true',jobs:await listReservations(env,session.token)});}catch(e){return json({error:e.message},502);}
  }
  if(request.method==='POST') {
   if(request.headers.get('Origin')!==origin)return json({error:'Forbidden'},403);
   if(env.PUBLICATION_ENABLED!=='true')return json({error:'公開機能は動作確認中です。'},503);
   if(!(request.headers.get('Content-Type')||'').startsWith('application/json'))return json({error:'JSON required'},415);
   let body='',size=0;const decoder=new TextDecoder();
   for await(const chunk of request.body||[]) {size+=chunk.length;if(size>25*1024*1024)return json({error:'画像の保存上限を超えました。'},413);body+=decoder.decode(chunk,{stream:true});}
   body+=decoder.decode();
   try {
    const input=JSON.parse(body||'{}');
    if(url.pathname==='/api/uploads') {
     if(!/^[a-f0-9]{32}$/.test(input.revision)||!Number.isInteger(input.page)||input.page<1||input.page>300)throw Error('画像番号が不正です');
     const image=await uploadImage(env,session.token,input.content);
     return json({receipt:await seal({...image,revision:input.revision,page:input.page,login:user.login,repository:env.REPOSITORY,exp:Date.now()+3600000},env.SESSION_SECRET)});
    }
    if(url.pathname==='/api/reservations') {
     if(!Array.isArray(input.images)||input.images.length>300)throw Error('画像がありません');
     let size=0;const images=[];
     for(let i=0;i<input.images.length;i++) {
      const image=await open(input.images[i],env.SESSION_SECRET);
      if(!image||image.revision!==input.revision||image.page!==i+1||image.login!==user.login||image.repository!==env.REPOSITORY)throw Error('画像の保存情報が期限切れです。再度読み込んでください');
      size+=image.size;if(size>150*1024*1024)throw Error('画像は合計150MB以下にしてください');images.push(image);
     }
     return json(await saveReservation(env,session.token,{...input,images},user.login));
    }
    const match=url.pathname.match(/^\/api\/reservations\/([a-f0-9]{32})\/(cancel|publish-now|reschedule)$/);
    if(match)return json(await changeReservation(env,session.token,match[1],match[2],input.publishAt));
   }catch(e){return json({error:e.message},409);}
  }
  return json({error:'Not found'},404);
 }
 if(env.ASSETS)return env.ASSETS.fetch(request);
 return json({error:'編集画面の配置待ちです。'},503);
}};
