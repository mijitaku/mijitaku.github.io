import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';

const script=fileURLToPath(new URL('../scripts/publish.mjs',import.meta.url));
const verify=fileURLToPath(new URL('../scripts/verify-publication.mjs',import.meta.url));
const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const revision=n=>String(n).padStart(32,'0');
const image=Buffer.from('RIFFtestWEBP-page-content');
const job=(n,issueId,status='reserved',publishAt='2026-12-01T00:00:00Z')=>({version:1,revision:revision(n),issueId,pages:2,status,publishAt,kind:'new'});
async function fixture(t,jobs){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mijitaku-official-'));
 t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const repo=path.join(root,'repo'),remote=path.join(root,'remote.git'),output=path.join(root,'outputs');
 await fs.mkdir(repo);git(root,'init','--bare',remote);git(repo,'init','--initial-branch=main');
 git(repo,'config','user.name','Test');git(repo,'config','user.email','test@example.invalid');
 git(repo,'remote','add','origin',remote);
 const data={site:{title:'Existing title'},links:{keep:'existing'},issues:[{id:'2026-12',label:'2026年12月号',short:'12月号',folder:'2026-12',pages:50,latest:true}],members:[{name:'Existing member'}]};
 await fs.writeFile(path.join(repo,'site-data.js'),'window.MIJITAKU_SITE_DATA = '+JSON.stringify(data)+';\n');
 await fs.mkdir(path.join(repo,'publishing/jobs'),{recursive:true});
 for(const j of jobs){
  await fs.writeFile(path.join(repo,'publishing/jobs',j.revision+'.json'),JSON.stringify(j));
  const folder=path.join(repo,'publishing/staging',j.revision);await fs.mkdir(folder,{recursive:true});
  for(const name of ['p-01.webp','p-02.webp'])await fs.writeFile(path.join(folder,name),image);
 }
 git(repo,'add','.');git(repo,'commit','-m','Fixture');git(repo,'push','origin','main');
 const run=immediate=>execFileSync(process.execPath,[script],{cwd:repo,env:{...process.env,GITHUB_REPOSITORY:'mijitaku/mijitaku.github.io',GITHUB_OUTPUT:output,IMMEDIATE_REVISION:immediate||''},encoding:'utf8',stdio:['ignore','pipe','pipe']});
 const read=async n=>JSON.parse(await fs.readFile(path.join(repo,'publishing/jobs',revision(n)+'.json'),'utf8'));
 return {repo,output,run,read,data};
}
test('official publication copies both pages, preserves existing data and retries pending deployment',async t=>{
 const f=await fixture(t,[job(1,'2027-01'),job(2,'2027-02','cancelled'),job(3,'2027-03','reserved','2099-01-01T00:00:00Z')]);
 f.run();
 const published=await f.read(1);assert.equal(published.status,'processing');
 assert.equal((await f.read(2)).status,'cancelled');assert.equal((await f.read(3)).status,'reserved');
 for(const name of ['p-01.webp','p-02.webp'])assert.deepEqual(await fs.readFile(path.join(f.repo,'viewer/issues',published.folder,name)),image);
 const source=await fs.readFile(path.join(f.repo,'site-data.js'),'utf8');
 const data=JSON.parse(source.slice(source.indexOf('{'),source.lastIndexOf('}')+1));
 assert.deepEqual(data.site,f.data.site);assert.deepEqual(data.links,f.data.links);assert.deepEqual(data.members,f.data.members);
 assert.equal(data.issues.find(i=>i.latest).id,'2027-01');assert.equal(data.issues.length,2);
 assert.equal(await fs.readFile(f.output,'utf8'),'needs_deploy=true\n');
 const head=git(f.repo,'rev-parse','HEAD');await fs.writeFile(f.output,'');f.run();
 assert.equal(git(f.repo,'rev-parse','HEAD'),head);assert.equal(await fs.readFile(f.output,'utf8'),'needs_deploy=true\n');
});
async function verifyWithMock(f,corruptLastPage){
 const mock=path.join(path.dirname(f.repo),'mock-live.mjs');
 await fs.writeFile(mock,`import fs from 'node:fs/promises';\nimport path from 'node:path';\nglobalThis.fetch=async url=>{const u=new URL(url);if(u.origin!=='https://mijitaku.github.io')throw Error('Unexpected network target');const name=decodeURIComponent(u.pathname.slice(1));let body=await fs.readFile(path.join(process.cwd(),name));if(${corruptLastPage}&&name.endsWith('p-02.webp'))body=Buffer.from('wrong page');return new Response(body);};\n`);
 return spawnSync(process.execPath,['--import',mock,verify],{cwd:f.repo,env:{...process.env,GITHUB_REPOSITORY:'mijitaku/mijitaku.github.io',SITE_URL:'https://mijitaku.github.io/'},encoding:'utf8'});
}
test('official confirmation requires every live page to match before published',async t=>{
 const f=await fixture(t,[job(1,'2027-01')]);f.run();
 assert.notEqual((await verifyWithMock(f,true)).status,0);assert.equal((await f.read(1)).status,'processing');
 const result=await verifyWithMock(f,false);assert.equal(result.status,0,result.stderr);assert.equal((await f.read(1)).status,'published');
 await fs.writeFile(f.output,'');f.run();assert.equal(await fs.readFile(f.output,'utf8'),'needs_deploy=false\n');
});
test('manual official publication leaves another due reservation untouched',async t=>{
 const f=await fixture(t,[job(1,'2027-01'),job(2,'2027-02')]);f.run(revision(2));
 assert.equal((await f.read(1)).status,'reserved');assert.equal((await f.read(2)).status,'processing');
});
test('an empty official queue does not request a site deployment',async t=>{
 const f=await fixture(t,[]);f.run();assert.equal(await fs.readFile(f.output,'utf8'),'needs_deploy=false\n');
});
test('production scripts reject wrong repository or live-site origin before work',()=>{
 for(const scriptPath of [script,verify]){
  const r=spawnSync(process.execPath,[scriptPath],{env:{...process.env,GITHUB_REPOSITORY:'mijitaku-training/mijitaku-training.github.io',SITE_URL:'https://mijitaku.github.io/'},encoding:'utf8'});
  assert.notEqual(r.status,0);assert.match(r.stderr,/Official repository required/);
 }
 const r=spawnSync(process.execPath,[verify],{env:{...process.env,GITHUB_REPOSITORY:'mijitaku/mijitaku.github.io',SITE_URL:'https://mijitaku-training.github.io/'},encoding:'utf8'});
 assert.notEqual(r.status,0);assert.match(r.stderr,/Official site required/);
});
