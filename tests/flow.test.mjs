import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {example} from '../examples/demo.mjs';
import {context,init,list,snapshot,status,record,review,read} from '../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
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

// Runs started before the version field keep their original completion rules and revisions.
function makeLegacy(dir, id) {
  const file = join(dir, '.flow', id, 'memo.json');
  const {version, branch, ...legacy} = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify(legacy));
}

test('a legacy simple run still requires both reviews and device evidence', t => {
  const dir = root();
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  execFileSync('git', ['init', '-q', dir]);
  init(dir, 'title', 'Update the visible title', 'codex', 'simple');
  makeLegacy(dir, 'title');
  const current = () => status(dir, 'title');
  const add = (stage, data = {}) => record(dir, 'title', stage, {
    summary: stage, planKey: current().planKey, basedOn: current().revision, ...data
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
  assert.throws(() => context(dir, 'title', 'plan-review'), /simple mode/);
  assert.throws(() => context(dir, 'title', 'verify'), /implementation/);
  add('implementation', {session:'implement-1'});
  const verify = context(dir, 'title', 'verify');
  assert.deepEqual(verify.criteria, items);
  assert.equal(verify.planKey, current().planKey);
  assert.equal(verify.evidenceDir, join(dir, '.flow', 'title', 'evidence'));
  assert.throws(() => add('finish'));
  add('verify', {buildPassed:false, checks:[]});
  assert.throws(() => add('code-a', {session:'review-1', votes:[]}));
  assert.throws(() => context(dir, 'title', 'code-review'), /successful build/);
  add('verify', {planKey:verify.planKey, basedOn:verify.revision, buildPassed:true,
    checks:[{id:'title', result:'device-pending', evidence:'needs a device'}]});
  const run = read(dir, 'title');
  fs.rmSync(join(run.dir, 'report'), {recursive:true});
  const reviewContext = context(dir, 'title', 'code-review');
  const device = context(dir, 'title', 'device');
  assert.deepEqual(device.ui, ['title']);
  assert.equal(device.revision, reviewContext.revision);
  assert.equal(read(dir, 'title').events.length, run.events.length);
  assert.equal(fs.existsSync(join(run.dir, 'report')), false);
  add('code-a', {planKey:reviewContext.planKey, basedOn:reviewContext.revision, session:'review-1', votes:[]});
  assert.equal(context(dir, 'title', 'code-review').reviews[0].session, 'review-1');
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
  assert.throws(() => context(dir, 'title', 'device'), /for this revision/);
  assert.throws(() => add('device', {planKey:device.planKey, basedOn:device.revision}), /inspected source revision/);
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
  const planContext = context(dir, 'greeting', 'plan-review');
  assert.equal(planContext.planKey, run.planKey);
  assert.ok(planContext.plan);
  assert.equal(planContext.reviews.length, 2);
  const data = {summary:'reviewed', planKey:run.planKey, basedOn:run.revision};
  record(dir, 'greeting', 'code-a', {...data, session:'first', votes:[]});
  record(dir, 'greeting', 'code-b', {...data, session:'second', votes:[]});
  record(dir, 'greeting', 'finish', data);
  assert.equal(status(dir, 'greeting').done, true);
});

function repository(t) {
  const dir = root();
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], {encoding:'utf8', stdio:['ignore','pipe','pipe']}).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.com');
  fs.writeFileSync(join(dir, 'app.txt'), 'one\n');
  fs.writeFileSync(join(dir, 'old.txt'), 'remove me\n');
  git('add', '.'); git('commit', '-qm', 'initial');
  return {dir, git, write:(name, text) => fs.writeFileSync(join(dir, name), text)};
}

// Implements and verifies one simple run. C2 needs a device.
function verified({dir, write}, id, text='two\n') {
  init(dir, id, 'Change the title\nKeep the rest', 'codex', 'simple');
  const add = (stage, data={}) => record(dir, id, stage, {
    summary:stage, planKey:status(dir, id).planKey, basedOn:status(dir, id).revision, ...data});
  add('criteria', {items:[{id:'C1', expect:'saved'}, {id:'C2', expect:'visible'}], ui:['C2']});
  write('app.txt', text);
  add('implementation', {session:'implement-'+id});
  add('verify', {buildPassed:true, checks:[
    {id:'C1', result:'pass', evidence:'unit test'}, {id:'C2', result:'device-pending', evidence:'needs a device'}]});
  return add;
}

test('staging or committing the same files keeps the source revision', t => {
  const {dir, git, write} = repository(t);
  const start = snapshot(dir);
  write('app.txt', 'two\n'); write('new.txt', 'new\n'); fs.unlinkSync(join(dir, 'old.txt'));
  const edited = snapshot(dir);
  assert.notEqual(edited, start);
  git('add', 'app.txt');
  assert.equal(snapshot(dir), edited);
  git('add', '-A'); git('commit', '-qm', 'same content');
  assert.equal(snapshot(dir), edited);
  write('app.txt', 'three\n');
  assert.notEqual(snapshot(dir), edited);
});

// Git trusts cached file times unless the index is as old as the edit, so a copied index must keep its time.
test('a same-size edit within the second of the commit changes the source revision', async t => {
  const {dir, git, write} = repository(t);
  const nextSecond = () => new Promise(done => setTimeout(done, 1010 - Date.now() % 1000));
  await nextSecond();
  write('app.txt', 'aaa\n'); git('commit', '-qam', 'aaa'); write('app.txt', 'bbb\n');
  await nextSecond();
  const edited = snapshot(dir);
  git('commit', '-qam', 'bbb');
  assert.equal(git('show', 'HEAD:app.txt'), 'bbb');
  assert.equal(snapshot(dir), edited);
});

test('reading the source revision leaves the index and object store alone', t => {
  const {dir, git, write} = repository(t);
  write('app.txt', 'staged\n'); git('add', 'app.txt'); write('app.txt', 'two\n'); write('new.txt', 'new\n');
  const state = () => [fs.readFileSync(join(dir, '.git', 'index')).toString('hex'), git('count-objects')];
  const before = state();
  snapshot(dir);
  assert.deepEqual(state(), before);
});

test('a nested repository contributes its commit and must be clean', t => {
  const {dir, git} = repository(t);
  const nested = join(dir, 'nested');
  const inside = (...args) => execFileSync('git', ['-C', nested, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {stdio:'pipe'});
  git('init', '-q', 'nested');
  fs.writeFileSync(join(nested, 'lib.txt'), 'one'); inside('add', '.'); inside('commit', '-qm', 'one');
  const first = snapshot(dir);
  fs.writeFileSync(join(nested, 'lib.txt'), 'two');
  assert.throws(() => snapshot(dir), /dirty submodule nested/);
  inside('commit', '-qam', 'two');
  assert.notEqual(snapshot(dir), first);
});

test('simple finishes after verification and leaves the device criterion open', t => {
  const repo = repository(t), {dir, git} = repo, add = verified(repo, 'title');
  for (const stage of ['code-a', 'code-b', 'code-judge', 'device']) {
    assert.throws(() => add(stage, {session:stage, votes:[], checks:[{id:'C2', result:'pass', evidence:'screen'}]}), /ends after verify/);
  }
  add('finish');
  const done = status(dir, 'title');
  assert.equal(done.done, true);
  assert.equal(done.stopsAt, 'verify');
  assert.equal(done.codeReview, null);
  assert.deepEqual(done.pendingUi, ['C2']);
  assert.match(fs.readFileSync(done.report, 'utf8'), /구현·검증 완료 · 기기 확인 필요/);
  git('commit', '-qam', 'title');
  assert.equal(status(dir, 'title').done, true);
});

test('simple cannot finish with a failed or unverified check', t => {
  const repo = repository(t), add = verified(repo, 'title');
  for (const result of ['fail', 'unverified']) {
    add('verify', {buildPassed:true, checks:[{id:'C1', result, evidence:'unit test'}]});
    assert.throws(() => add('finish'));
  }
  add('verify', {buildPassed:false, checks:[{id:'C1', result:'pass', evidence:'unit test'}]});
  assert.throws(() => add('finish'));
});

test('list returns verified runs of the current branch, latest first', t => {
  const repo = repository(t), {dir, git} = repo;
  assert.deepEqual(list(dir), []);
  assert.equal(fs.existsSync(join(dir, '.flow')), false);
  verified(repo, 'first')('finish');
  verified(repo, 'second', 'three\n')('finish');
  init(dir, 'started', 'not implemented yet', 'codex', 'simple');
  init(dir, 'legacy', 'before versions', 'codex', 'simple'); makeLegacy(dir, 'legacy');
  fs.mkdirSync(join(dir, '.flow', 'other-tool'));
  const [second, first, ...rest] = list(dir);
  assert.deepEqual(rest, []);
  assert.equal(second.id, 'second'); assert.equal(first.id, 'first');
  assert.equal(second.mode, 'simple'); assert.equal(second.memo, 'Change the title');
  assert.deepEqual(second.pendingUi, ['C2']);
  assert.equal(second.changed, false); assert.equal(first.changed, true);
  const cli = fileURLToPath(new URL('../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs', import.meta.url));
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, [cli, 'list'], {cwd:dir, encoding:'utf8'})), list(dir));
  git('switch', '-qc', 'other');
  assert.deepEqual(list(dir), []);
});

test('a simple run that could not finish still reaches a standalone review and QA', t => {
  const repo = repository(t), {dir} = repo, add = verified(repo, 'title');
  assert.deepEqual(list(dir)[0].unmet, []);
  for (const result of ['unverified', 'fail']) {
    add('verify', {buildPassed:true, checks:[{id:'C1', result, evidence:'an unrelated test fails'}]});
    const [run] = list(dir);
    assert.equal(run.id, 'title'); assert.equal(run.finished, null);
    assert.deepEqual(run.unmet, ['C1']); assert.deepEqual(run.pendingUi, ['C2']);
    for (const step of ['code-review', 'device']) assert.deepEqual(context(dir, 'title', step).unmet, ['C1']);
  }
  add('verify', {buildPassed:false, checks:[{id:'C1', result:'unverified', evidence:'build failed'}]});
  assert.match(context(dir, 'title', 'code-review').memo, /^Change the title/);
  assert.throws(() => context(dir, 'title', 'device'), /successful build/);
  add('implementation', {session:'again'});
  assert.deepEqual(list(dir), []);
});

test('a standalone review or QA reads a simple run after commits and later edits', t => {
  const repo = repository(t), {dir, git, write} = repo;
  verified(repo, 'title')('finish');
  git('commit', '-qam', 'title');
  for (const step of ['code-review', 'device']) {
    const data = context(dir, 'title', step);
    assert.equal(data.changed, false);
    assert.equal(data.verification, 'verify');
    assert.deepEqual(data.ui, ['C2']);
    assert.equal(data.evidenceDir, undefined);
    assert.equal(data.reviews, undefined);
  }
  write('app.txt', 'edited later\n');
  assert.equal(context(dir, 'title', 'code-review').changed, true);
  assert.equal(read(dir, 'title').state.finish.summary, 'finish');
});
