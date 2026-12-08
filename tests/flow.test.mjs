import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {example} from '../examples/demo.mjs';
import {init,snapshot,status,record,review,read} from '../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs';
import {execFileSync} from 'node:child_process';
import {setup} from '../plugins/my-skills/skills/my-oc-plan/scripts/setup.mjs';
const root=()=>fs.mkdtempSync(join(tmpdir(),'my-skills-check-'));
test('example, resume and stale code invalidate completion',()=>{
  const dir=root(),r=example(dir);
  assert.equal(r.done,true);assert.ok(fs.readFileSync(r.report,'utf8').includes('Hello, Mina!'));
  fs.appendFileSync(join(dir,'greet.mjs'),'// change');
  assert.equal(status(dir,'greeting').done,false);
  assert.throws(()=>record(dir,'greeting','finish',{summary:'stale',planKey:r.planKey,basedOn:r.revision}),/revision/);
  assert.throws(()=>record(dir,'greeting','verify',{summary:'skip',planKey:r.planKey,buildPassed:true,checks:[],basedOn:snapshot(dir)}),/implementation/);
});
test('one-sided, explicit split, arbiter, and correction',()=>{
  const dir=root(), base=example(dir,'verify').revision, vote=(vote)=>({id:'duplicate',vote,evidence:'fixture'});
  const add=(stage,session,other={})=>record(dir,'greeting',stage,{summary:'fixture',planKey:read(dir,'greeting').state.plan?.planKey,basedOn:base,session,...other});
  add('code-a','ra',{votes:[vote('accept')]});add('code-b','rb',{votes:[]});
  assert.equal(review(read(dir,'greeting').state,'code').issues[0].verdict,'peer-check');
  assert.throws(()=>add('code-judge','judge',{decisions:[vote('reject')]}));
  add('code-b','rb',{votes:[vote('unknown')]});
  assert.throws(()=>add('code-judge','judge',{decisions:[vote('reject')]}));
  add('code-b','rb',{votes:[vote('reject')]});
  assert.throws(()=>add('finish','main'));
  assert.throws(()=>add('code-judge','ra',{decisions:[vote('reject')]}),/independent/);
  add('code-judge','judge',{decisions:[vote('accept')]});
  assert.throws(()=>add('finish','main'));
  add('implementation','new-implement');
  assert.equal(status(dir,'greeting').stages.includes('code-b'),false);
});
test('missing UI verification stays incomplete and report escapes text',()=>{
  const dir=root();example(dir);
  const add=(stage,extra={})=>record(dir,'greeting',stage,{summary:'<script>bad()</script>',planKey:read(dir,'greeting').state.plan?.planKey,basedOn:snapshot(dir),...extra});
  const oldPlan=read(dir,'greeting').state.plan.planKey;
  add('plan',{ui:['C1']});assert.throws(()=>add('plan-a',{session:'p1',votes:[],planKey:oldPlan}),/Plan revision/);add('plan-a',{session:'p1',votes:[]});add('plan-b',{session:'p2',votes:[]});
  add('implementation',{session:'i2'});add('verify',{buildPassed:true,checks:[{id:'C1',result:'device-pending',evidence:'await device'}]});
  add('code-a',{session:'r1',votes:[]});add('code-b',{session:'r2',votes:[]});
  assert.throws(()=>add('finish'));add('device',{checks:[{id:'C1',result:'unverified',evidence:'device unavailable'}]});
  assert.throws(()=>add('finish'));assert.ok(!fs.readFileSync(status(dir,'greeting').report,'utf8').includes('<script>bad()'));
  add('device',{checks:[{id:'C1',result:'pass',evidence:'screen checked'}]});add('finish');assert.equal(status(dir,'greeting').done,true);
});
test('project roles are idempotent and refuse collisions',()=>{
  const dir=root();const data=setup(dir,true);
  assert.ok(data.every(i=>i.status==='installed'));
  assert.ok(setup(dir,true).every(i=>i.status==='ready'));
  const installed=fs.readFileSync(data[0].path,'utf8');
  fs.writeFileSync(data[0].path,installed.replace('description = "my-oc:', 'description = "my-oc-flow:'));
  const implementPath=data.find(r=>r.role==='implement').path;
  const legacyImplement=fs.readFileSync(implementPath,'utf8')
    .replace('description = "my-oc:', 'description = "my-oc-flow:')
    .replace('Implement the supplied acceptance criteria or agreed plan through the real entry points.', 'Implement the agreed plan through its real entry points.');
  fs.writeFileSync(implementPath,legacyImplement);
  assert.ok(setup(dir,true).every(i=>i.status==='ready'));
  fs.writeFileSync(data[0].path,'local settings');assert.throws(()=>setup(dir,true),/Conflicting/);
});

test('simple starts at criteria and still requires both reviews and device evidence', t => {
  const dir = root();
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  execFileSync('git', ['init', '-q', dir]);
  init(dir, 'title', 'Update the visible title', 'codex', 'simple');
  const current = () => status(dir, 'title');
  const add = (stage, data = {}) => record(dir, 'title', stage, {
    summary: stage, planKey: current().planKey, basedOn: snapshot(dir), ...data
  });
  const items = [{id:'title', expect:'The new title is visible'}];
  assert.throws(() => add('implementation', {session:'implement-1'}));
  assert.throws(() => add('criteria', {items, ui:['unknown']}));
  add('criteria', {items, ui:['title']});
  for (const stage of ['survey', 'design-a', 'design-b', 'plan', 'plan-a', 'plan-b', 'plan-judge']) {
    assert.throws(() => add(stage, {session:stage, votes:[], ui:[]}));
  }
  assert.deepEqual(current().ui, ['title']);
  const firstKey = current().planKey;
  add('criteria', {items, ui:['title']});
  assert.notEqual(firstKey, current().planKey);
  assert.throws(() => add('implementation', {session:'implement-1', planKey:firstKey}));
  add('implementation', {session:'implement-1'});
  assert.throws(() => add('finish'));
  add('verify', {buildPassed:false, checks:[]});
  assert.throws(() => add('code-a', {session:'review-1', votes:[]}));
  add('verify', {buildPassed:true, checks:[{id:'title', result:'device-pending', evidence:'needs a device'}]});
  add('code-a', {session:'review-1', votes:[]});
  assert.throws(() => add('code-b', {session:'review-1', votes:[]}));
  assert.throws(() => add('finish'));
  add('code-b', {session:'review-2', votes:[]});
  assert.throws(() => add('finish'));
  add('device', {checks:[{id:'title', result:'unverified', evidence:'unavailable'}]});
  assert.throws(() => add('finish'));
  add('device', {checks:[{id:'title', result:'pass', evidence:'title displayed on device'}]});
  add('finish');
  assert.equal(current().done, true);
  assert.deepEqual(current().stages, ['criteria','implementation','verify','code-a','code-b','device','finish']);
  fs.writeFileSync(join(dir, 'new.txt'), 'edited');
  assert.equal(current().done, false);
  assert.throws(() => add('finish'));
});

test('an existing plan run with no mode resumes after verification', t => {
  const dir = root();
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const run = example(dir, 'verify');
  const memo = join(dir, '.flow', 'greeting', 'memo.json');
  const metadata = JSON.parse(fs.readFileSync(memo, 'utf8'));
  delete metadata.mode;
  fs.writeFileSync(memo, JSON.stringify(metadata));
  const resumed = status(dir, 'greeting');
  assert.equal(resumed.mode, 'plan');
  assert.equal(resumed.planKey, run.planKey);
  const data = {summary:'reviewed', planKey:run.planKey, basedOn:run.revision};
  record(dir, 'greeting', 'code-a', {...data, session:'first', votes:[]});
  record(dir, 'greeting', 'code-b', {...data, session:'second', votes:[]});
  record(dir, 'greeting', 'finish', data);
  assert.equal(status(dir, 'greeting').done, true);
});
