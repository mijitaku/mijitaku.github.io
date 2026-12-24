import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{dispatchScheduled} from '../src/worker.mjs';
const event={scheduledTime:Date.parse('2026-12-24T00:00:00Z')};
const env={REPOSITORY:'mijitaku/mijitaku.github.io',SCHEDULED_PUBLICATION_ENABLED:'true',PUBLICATION_GITHUB_TOKEN:'test-only-credential'};
test('scheduled handler is present and disabled unless explicitly enabled',async()=>{
 assert.equal(typeof worker.scheduled,'function');
 for(const flag of [undefined,'false','TRUE']){
  const result=await dispatchScheduled(event,{...env,SCHEDULED_PUBLICATION_ENABLED:flag},{fetchImpl:()=>assert.fail('Must not send')});
  assert.equal(result.status,'disabled');
 }
 assert.equal((await worker.scheduled(event,{})).status,'disabled');
});
test('missing credential or a different repository fails before sending',async()=>{
 for(const changes of [{PUBLICATION_GITHUB_TOKEN:''},{PUBLICATION_GITHUB_TOKEN:undefined},{REPOSITORY:'wrong/repository'}]){
  await assert.rejects(dispatchScheduled(event,{...env,...changes},{fetchImpl:()=>assert.fail('Must not send')}));
 }
});
test('dispatch targets only official main without an immediate reservation',async()=>{
 const logs=[];
 const result=await dispatchScheduled(event,env,{log:s=>logs.push(s),fetchImpl:async(url,options)=>{
  assert.equal(url,'https://api.github.com/repos/mijitaku/mijitaku.github.io/actions/workflows/publish-reservations.yml/dispatches');
  assert.equal(options.method,'POST');assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer test-only-credential');
  assert.equal(options.headers['X-GitHub-Api-Version'],'2026-03-10');
  assert.deepEqual(JSON.parse(options.body),{ref:'main'});
  return Response.json({workflow_run_id:123});
 }});
 assert.deepEqual(result,{scheduledTime:event.scheduledTime,httpStatus:200,runId:123});
 assert.deepEqual(logs,[JSON.stringify(result)]);
 assert(!logs.join('').includes(env.PUBLICATION_GITHUB_TOKEN));
});
test('legacy no-content dispatch is accepted without inventing a run id',async()=>{
 const result=await dispatchScheduled(event,env,{log:()=>{},fetchImpl:async()=>new Response(null,{status:204})});
 assert.equal(result.runId,null);assert.equal(result.httpStatus,204);
});
test('rejected or invalid responses fail without logging their body or credentials',async()=>{
 for(const status of [302,401,403,422,500,200]){
  const logs=[];
  await assert.rejects(dispatchScheduled(event,env,{log:s=>logs.push(s),fetchImpl:async()=>new Response(env.PUBLICATION_GITHUB_TOKEN,{status})}),/^Error: Scheduled publication dispatch failed$/);
  assert(!logs.join('').includes(env.PUBLICATION_GITHUB_TOKEN));
  assert.equal(JSON.parse(logs[0]).httpStatus,status);
 }
});
test('timeouts abort the request, report failure and do not leak fetch errors',async()=>{
 let signal;const logs=[];
 await assert.rejects(dispatchScheduled(event,env,{timeoutMs:5,log:s=>logs.push(s),fetchImpl:async(_url,options)=>{
  signal=options.signal;
  return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(new Error(env.PUBLICATION_GITHUB_TOKEN)),{once:true}));
 }}),/^Error: Scheduled publication timed out$/);
 assert.equal(signal.aborted,true);assert(!logs.join('').includes(env.PUBLICATION_GITHUB_TOKEN));
});
