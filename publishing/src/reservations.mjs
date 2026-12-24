import {validateJob} from './publication.mjs';
const utf8 = s => btoa(Array.from(new TextEncoder().encode(s), b=>String.fromCharCode(b)).join(''));
const decode = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
async function gh(env, token, path, method='GET', body) {
  const r = await fetch(`https://api.github.com/repos/${env.REPOSITORY}/${path}`,{method,headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','User-Agent':'mijitaku-editor','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  if (!r.ok) throw Error(`GitHubへの保存または取得に失敗しました (${r.status})`);
  return r.status===204 ? null : r.json();
}
async function snapshot(env,token) {
  const ref = await gh(env,token,'git/ref/heads/main');
  const commit = await gh(env,token,`git/commits/${ref.object.sha}`);
  const tree = await gh(env,token,`git/trees/${commit.tree.sha}?recursive=1`);
  if (tree.truncated) throw Error('リポジトリが大きすぎるため一覧を確認できません');
  return {head:ref.object.sha,tree:commit.tree.sha,entries:tree.tree};
}
async function readJob(env,token,entry) { const b=await gh(env,token,`git/blobs/${entry.sha}`); const j=validateJob(JSON.parse(decode(b.content))); if(entry.path!==`publishing/jobs/${j.revision}.json`) throw Error('予約ファイルが一致しません'); return j; }
async function commit(env,token,snap,files,message) {
  const tree=await gh(env,token,'git/trees','POST',{base_tree:snap.tree,tree:files});
  const c=await gh(env,token,'git/commits','POST',{message,tree:tree.sha,parents:[snap.head]});
  await gh(env,token,'git/refs/heads/main','PATCH',{sha:c.sha,force:false});
}
const textFile=(path,value)=>({path,mode:'100644',type:'blob',content:JSON.stringify(value,null,2)+'\n'});
export async function listReservations(env,token) {
  const snap=await snapshot(env,token), jobs=[];
  for(const e of snap.entries.filter(e=>/^publishing\/jobs\/[a-f0-9]{32}\.json$/.test(e.path))) jobs.push(await readJob(env,token,e));
  return jobs.sort((a,b)=>b.publishAt.localeCompare(a.publishAt));
}
export async function saveReservation(env,token,input,login) {
  if (!Array.isArray(input.images) || input.images.length<1 || input.images.length>300) throw Error('WebPを1〜300ページ選んでください');
  const job=validateJob({version:1,revision:input.revision,issueId:input.issueId,pages:input.images.length,publishAt:input.publishAt,status:'reserved',kind:input.kind||'new',...(input.kind==='replace'?{expectedFolder:input.expectedFolder}:{}),createdBy:login,createdAt:new Date().toISOString()});
  if(Date.parse(job.publishAt)<=Date.now()) throw Error('予約日時は未来を指定してください');
  const snap=await snapshot(env,token);
  const existing=snap.entries.find(e=>e.path===`publishing/jobs/${job.revision}.json`);
  if(existing) return {job:await readJob(env,token,existing),alreadySaved:true};
  const files=[];
  for(let i=0;i<input.images.length;i++) {
    const image=input.images[i];
    if(!image || !/^[a-f0-9]{40}$/.test(image.sha))throw Error('画像の保存情報が不正です');
    files.push({path:`publishing/staging/${job.revision}/p-${String(i+1).padStart(2,'0')}.webp`,mode:'100644',type:'blob',sha:image.sha});
  }
  files.push(textFile(`publishing/jobs/${job.revision}.json`,job));
  await commit(env,token,snap,files,`Reserve ${job.issueId} (${job.revision})`);
  return {job,alreadySaved:false};
}
export async function changeReservation(env,token,revision,action,publishAt) {
  const snap=await snapshot(env,token),entry=snap.entries.find(e=>e.path===`publishing/jobs/${revision}.json`);
  if(!entry) throw Error('予約が見つかりません');
  const job=await readJob(env,token,entry);
  if(action==='publish-now') {
    if(!['reserved','processing'].includes(job.status)) throw Error('この予約は公開処理を実行できません');
    await gh(env,token,'actions/workflows/publish-reservations.yml/dispatches','POST',{ref:'main',inputs:{revision}});
    return {queued:true};
  }
  if(job.status!=='reserved') throw Error('公開処理が始まった予約は変更できません');
  if(action==='cancel') job.status='cancelled';
  else if(action==='reschedule'&&Date.parse(publishAt)>Date.now()) job.publishAt=new Date(publishAt).toISOString();
  else throw Error('日時または操作が不正です');
  await commit(env,token,snap,[textFile(entry.path,job)],`Update reservation ${revision}: ${action}`);
  return {job};
}

export async function uploadImage(env,token,content) {
 if(typeof content!=='string'||content.length>14*1024*1024||! /^[A-Za-z0-9+/]*={0,2}$/.test(content))throw Error('画像は1枚10MB以下にしてください');
 const bytes=atob(content);if(bytes.slice(0,4)!=='RIFF'||bytes.slice(8,12)!=='WEBP')throw Error('WebPではありません');
 return {sha:(await gh(env,token,'git/blobs','POST',{content,encoding:'base64'})).sha,size:bytes.length};
}
