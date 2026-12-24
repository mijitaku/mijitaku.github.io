import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker,{seal,open} from '../src/worker.mjs';
test('session encrypted, authenticated, expiring',async()=>{const s=await seal({token:'test-private-token',exp:Date.now()+10000},'test-key');assert(!s.includes('test-private-token'));assert.equal((await open(s,'test-key')).token,'test-private-token');assert.equal(await open(s,'wrong-key'),null);assert.equal(await open(await seal({exp:0},'test-key'),'test-key'),null);});
test('missing configuration fails closed',async()=>assert.equal((await worker.fetch(new Request('https://example.com/api/me'),{})).status,503));
test('callback rejects missing state before exchange',async()=>assert.equal((await worker.fetch(new Request('https://example.com/auth/callback?code=no'),{GITHUB_CLIENT_ID:'id',GITHUB_CLIENT_SECRET:'secret',SESSION_SECRET:'secret',REPOSITORY:'mijitaku/mijitaku.github.io'})).status,400));

test('official editor rejects training repository configuration before API use',async()=>assert.equal((await worker.fetch(new Request('https://example.com/api/me'),{GITHUB_CLIENT_ID:'id',GITHUB_CLIENT_SECRET:'secret',SESSION_SECRET:'secret',REPOSITORY:'mijitaku-training/mijitaku-training.github.io'})).status,503));
