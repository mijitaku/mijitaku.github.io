import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanupPlan,revision} from '../scripts/test-official-publication.mjs';
const fixture=()=>{
 const issues=Array.from({length:14},(_,i)=>({id:i===0?'2026-12':`existing-${i}`,folder:`original-${i}`,pages:30,latest:i===0}));
 const job={revision,issueId:'2000-01',folder:`2000-01-${revision}`,pages:2,status:'published',createdBy:'official-workflow-test'};
 issues.unshift({id:job.issueId,folder:job.folder,pages:2,latest:false});return{data:{site:{title:'original'},issues},job};
};
test('cleanup removes only approved test and preserves all existing data',()=>{const {data,job}=fixture();const before=structuredClone(data);const next=cleanupPlan(data,job);assert.deepEqual(next.issues,before.issues.slice(1));assert.deepEqual(next.site,before.site);assert.deepEqual(data,before);assert.equal(cleanupPlan(next,job),null);});
test('cleanup refuses unverified or mismatched publications',()=>{for(const update of [{status:'processing'},{revision:'0'.repeat(32)},{folder:'wrong'},{createdBy:'someone-else'},{pages:1}]){const{data,job}=fixture();assert.throws(()=>cleanupPlan(data,{...job,...update}));}});
test('cleanup refuses cancelled control, latest changes and missing existing issues',()=>{for(const mutate of [d=>d.issues.push({id:'2000-02'}),d=>{d.issues[0].latest=true;},d=>d.issues.pop()]){const{data,job}=fixture();mutate(data);assert.throws(()=>cleanupPlan(data,job));}});
