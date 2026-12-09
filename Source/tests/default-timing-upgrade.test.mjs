import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadTs} from './helper.mjs';

const src=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src');
const {initialState,normalizeState,readState}=loadTs(path.join(src,'data/state.ts'));
const {QueueEngine}=loadTs(path.join(src,'background/engine.ts'));
const {STATE_KEY,DEFAULT_TIMING}=loadTs(path.join(src,'shared/config.ts'));

const legacy=()=>{const s=initialState();s.timing={stepDelayMs:5000,itemDelayMs:10000};delete s.timingPreset;return s;};

test('New install starts with 3s/5s, not 5s/10s',()=>{
  assert.deepEqual(initialState().timing,{stepDelayMs:3000,itemDelayMs:5000});
  assert.equal(initialState().timingPreset,'default-3-5');
  assert.deepEqual(DEFAULT_TIMING,{stepDelayMs:3000,itemDelayMs:5000});
});

test('Existing empty/Idle checkpoint with legacy 5s/10s defaults migrates once to 3s/5s',()=>{
  const before=legacy();
  const after=normalizeState(before);
  assert.deepEqual(after.timing,{stepDelayMs:3000,itemDelayMs:5000});
  assert.equal(after.timingPreset,'default-3-5');
  assert.equal(after.schemaVersion,before.schemaVersion);
  assert.deepEqual(normalizeState(after),after);
});

test('Never silently replace explicitly saved custom delay values, including custom 5s/10s',()=>{
  for(const timing of [{stepDelayMs:7000,itemDelayMs:12000},{stepDelayMs:5000,itemDelayMs:10000}]){
    const before={...legacy(),timing,timingPreset:'custom'};
    assert.deepEqual(normalizeState(before).timing,timing);
    assert.equal(normalizeState(before).timingPreset,'custom');
  }
  const manual={...legacy(),timing:{stepDelayMs:8000,itemDelayMs:16000}};
  assert.deepEqual(normalizeState(manual).timing,manual.timing);
  assert.equal(normalizeState(manual).timingPreset,'custom');
});

test('A saved Ready/Paused/Running batch retains legacy pacing and does not modify receipts',()=>{
  for(const status of ['Ready','Paused','Running']){
    const before=legacy();before.status=status;before.batchId='saved-batch';
    before.items=[{key:'old-item',status:'Pending'}];before.completionHistory={'123':{goodsId:'123',completedAt:'2026-11-01T00:00:00Z'}};
    const after=normalizeState(before);
    assert.deepEqual(after.timing,{stepDelayMs:5000,itemDelayMs:10000});
    assert.equal(after.timingPreset,'legacy-default');
    assert.deepEqual(after.completionHistory,before.completionHistory);
  }
});

test('readState persists timing migration in local Storage instead of repeating it on each reload',async()=>{
  const original=globalThis.chrome;
  let writes=0;
  const data={[STATE_KEY]:legacy()};
  globalThis.chrome={storage:{local:{get:async()=>structuredClone(data),set:async patch=>{Object.assign(data,structuredClone(patch));writes++;}}}};
  try {
    const state=await readState();
    assert.deepEqual(state.timing,{stepDelayMs:3000,itemDelayMs:5000});
    assert.deepEqual(data[STATE_KEY].timing,state.timing);
    assert.equal(writes,1);
    await readState();
    assert.equal(writes,1);
  }finally{globalThis.chrome=original;}
});

test('Queue Reset adopts new default only after clearing a saved legacy batch; SET_TIMING marks custom',async()=>{
  let stored=legacy();stored.status='Paused';stored.batchId='saved-batch';
  stored.items=[{key:'source:123',sourceKey:'s:123',status:'Paused',submitAttempted:false,submitConfirmed:false,sourceOrder:0,
    goodsId:'',productName:'Sample',imageSource:'URL',images:['https://example.test/test.jpg'],step:'preflight'}];
  // Must retain a consistent old batch while paused; tests cover RESET transition.
  const deps={read:async()=>structuredClone(stored),write:async state=>{stored=structuredClone(state);},now:()=>Date.UTC(2026,10,23),uuid:()=> 'uuid',
    prepareImage:async()=>{throw Error('not called');},ensureAnchor:async()=>{throw Error('not called');},
    openWork:async()=>{throw Error('not called');},workTabExists:async()=>false,send:async()=>{throw Error('not called');},
    closeWork:async()=> 'kept-open',lease:async f=>f(),delay:async()=>{}};
  const engine=new QueueEngine(deps);
  assert.equal((await engine.snapshot()).timingPreset,'legacy-default');
  assert.deepEqual((await engine.snapshot()).timing,{stepDelayMs:5000,itemDelayMs:10000});
  // Test reset without any recorded Submit attempt.
  const reset=await engine.command({type:'RESET_QUEUE'});
  assert.deepEqual(reset.timing,{stepDelayMs:3000,itemDelayMs:5000});
  assert.equal(reset.timingPreset,'default-3-5');
  const manual=await engine.command({type:'SET_TIMING',timing:{stepDelayMs:5000,itemDelayMs:10000}});
  assert.equal(manual.timingPreset,'custom');
  assert.deepEqual(normalizeState(manual).timing,{stepDelayMs:5000,itemDelayMs:10000});
});
