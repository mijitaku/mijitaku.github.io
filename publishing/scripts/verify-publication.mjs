import fs from 'node:fs/promises';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {validateJob} from '../src/publication.mjs';
if(process.env.GITHUB_REPOSITORY!=='mijitaku/mijitaku.github.io')throw Error('Official repository required');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const site=new URL(process.env.SITE_URL);
if(site.href!=='https://mijitaku.github.io/')throw Error('Official site required');
const hash=b=>createHash('sha256').update(b).digest('hex');
const root='publishing/jobs',changed=[];let pending=false;
await fs.mkdir(root,{recursive:true});
async function live(path) {const u=new URL(path,site);u.searchParams.set('publication-check',Date.now());const r=await fetch(u);if(!r.ok)throw Error('未反映');return r;}
for(const name of await fs.readdir(root)) {
 if(!/^[a-f0-9]{32}\.json$/.test(name))continue;
 const j=validateJob(JSON.parse(await fs.readFile(`${root}/${name}`,'utf8')));
 if(name!==`${j.revision}.json`)throw Error('予約ファイルが一致しません');
 if(j.status!=='processing')continue;
 if(j.folder!==`${j.issueId}-${j.revision}`)throw Error('公開先が一致しません');
 try {
  const context={window:{}};vm.runInNewContext(await (await live('site-data.js')).text(),context,{timeout:1000});
  const current=context.window.MIJITAKU_SITE_DATA.issues.find(i=>i.id===j.issueId);
  if(current?.folder!==j.folder||current.pages!==j.pages)throw Error('未反映');
  for(let n=1;n<=j.pages;n++) {
   const path=`viewer/issues/${j.folder}/p-${String(n).padStart(2,'0')}.webp`;
   if(hash(Buffer.from(await (await live(path)).arrayBuffer()))!==hash(await fs.readFile(path)))throw Error('未反映');
  }
  j.status='published';j.publishedAt=new Date().toISOString();await fs.writeFile(`${root}/${name}`,JSON.stringify(j,null,2)+'\n');changed.push(`${root}/${name}`);
 }catch {pending=true;}
}
if(changed.length) {git('add','--',...changed);git('commit','-m','Confirm live publication pages');git('push','origin','HEAD:main');}
if(pending) {
 console.log('公開反映待ちです。次の自動実行で再配置して誌面を確認します。');
 process.exitCode=1;
}
