import fs from 'node:fs/promises';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {dueJobs,publicationPlan,validateJob} from '../src/publication.mjs';
if(process.env.GITHUB_REPOSITORY!=='mijitaku/mijitaku.github.io')throw Error('Official repository required');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const root='publishing/jobs';
await fs.mkdir(root,{recursive:true});
const jobs=[];
for(const name of await fs.readdir(root)) if(/^[a-f0-9]{32}\.json$/.test(name)) {
  const j=validateJob(JSON.parse(await fs.readFile(`${root}/${name}`,'utf8')));
  if(name!==`${j.revision}.json`)throw Error('予約ファイルが一致しません'); jobs.push(j);
}
const context={window:{}};
vm.runInNewContext(await fs.readFile('site-data.js','utf8'),context,{timeout:1000});
let data=JSON.parse(JSON.stringify(context.window.MIJITAKU_SITE_DATA));
const paths=[];
for(const job of dueJobs(jobs,Date.now(),process.env.IMMEDIATE_REVISION||'')) {
  try {
    const plan=publicationPlan(data,job);
    const images=[];
    for(let p=1;p<=job.pages;p++) {
      const name=`p-${String(p).padStart(2,'0')}.webp`;
      const bytes=await fs.readFile(`publishing/staging/${job.revision}/${name}`);
      if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('WebPが不正です');
      images.push({name,bytes});
    }
    const folder=`viewer/issues/${plan.folder}`;await fs.mkdir(folder,{recursive:true});
    for(const {name,bytes} of images)await fs.writeFile(`${folder}/${name}`,bytes);
    data=plan.data;job.status='processing';job.folder=plan.folder;job.previous=plan.previous||null;job.catalogueUpdatedAt=new Date().toISOString();
    paths.push(folder);
  }catch(e){job.status='failed';job.error=e.message;}
  await fs.writeFile(`${root}/${job.revision}.json`,JSON.stringify(job,null,2)+'\n');paths.push(`${root}/${job.revision}.json`);
}
if(paths.length) {
  await fs.writeFile('site-data.js','window.MIJITAKU_SITE_DATA = '+JSON.stringify(data,null,2)+';\n');
  git('add','--','site-data.js',...paths);
  if(git('diff','--cached','--name-only')) {git('commit','-m','Apply due publication reservations');git('push','origin','HEAD:main');}
}

if(process.env.GITHUB_OUTPUT)await fs.appendFile(process.env.GITHUB_OUTPUT,`needs_deploy=${jobs.some(j=>j.status==='processing')}\n`);
