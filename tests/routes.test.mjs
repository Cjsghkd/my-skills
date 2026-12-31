import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { confirm, learn } from '../plugins/my-skills/skills/my-oc-plan/scripts/routes.mjs';
import { execute, prepare } from '../plugins/my-skills/skills/my-oc-plan/scripts/android.mjs';
import { execute as replayInClaude } from '../plugins/my-skills-claude/skills/my-oc-plan/scripts/android.mjs';
import { snapshot } from '../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs';

const text = ['open "demo.test" --relaunch', 'press "label=\\"Open\\""', 'wait "text" "Drafts" 5000', ''].join('\n');
const route = {id: 'open-drafts', text};
const startingFrom = state => ({...route, text: '# Start: ' + state + '\n' + text});

function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), 'my-skills-routes-'));
  t.after(() => fs.rmSync(root, {recursive: true, force: true}));
  execFileSync('git', ['init', '-q', root]);
  const evidence = join(root, '.flow', 'demo', 'evidence');
  const target = join(root, 'docs', 'flows', 'home', 'open-drafts.ad');
  const driver = {
    replay() {}, capture(file) { fs.writeFileSync(file, ''); }, close() {}
  };
  return {root, target, driver, evidence,
    learn: (candidate = route) => learn(root, 'home', candidate, evidence, 'device-1', driver),
    confirm: (first, serial = 'device-1') => confirm(root, first.dir, evidence, serial, driver)};
}

test('a new action needs two successful runs, persists locally and can replay independently', async t => {
  const f = fixture(t);
  const before = snapshot(f.root);
  const first = await f.learn();
  assert.equal(first.status, 'pass');
  assert.ok(!fs.existsSync(join(f.root, 'docs')));
  const replay = f.driver.replay;
  f.driver.replay = () => { throw Error('device disconnected'); };
  assert.equal((await f.confirm(first)).status, 'blocked-or-failed');
  assert.ok(!fs.existsSync(join(f.root, 'docs')));
  f.driver.replay = replay;
  const second = await f.confirm(first);
  assert.equal(second.saved, f.target);
  assert.notEqual(second.dir, first.dir);
  const saved = {id: route.id, text: fs.readFileSync(f.target, 'utf8')};
  assert.equal(saved.text, prepare(text));
  assert.equal(snapshot(f.root), before);
  assert.equal((await execute(saved, f.driver, f.evidence)).status, 'pass');
  assert.equal((await replayInClaude(saved, f.driver, f.evidence)).status, 'pass');
  fs.writeFileSync(join(f.root, 'docs', 'flows', 'home', 'product.md'), 'edited');
  assert.notEqual(snapshot(f.root), before);
});

test('changed candidate, device or source cannot promote a first pass', async t => {
  const f = fixture(t);
  const first = await f.learn();
  await assert.rejects(f.confirm(first, 'device-2'), /same device/);
  fs.writeFileSync(join(f.root, 'app.txt'), 'new build');
  await assert.rejects(f.confirm(first), /revision changed/);
  fs.appendFileSync(join(first.dir, 'candidate.ad'), ' ');
  await assert.rejects(f.confirm(first), /unchanged candidate/);
  await assert.rejects(f.learn({...route, id: '../invalid'}));
  assert.ok(!fs.existsSync(f.target));
});

test('failed learning and stale confirmations preserve an already verified action', async t => {
  const f = fixture(t);
  const first = await f.learn();
  await f.confirm(first);
  const original = fs.readFileSync(f.target, 'utf8');
  const replay = f.driver.replay;
  f.driver.replay = () => { throw Error('no longer available'); };
  const failed = await f.learn();
  assert.equal(failed.status, 'blocked-or-failed');
  assert.ok(!fs.existsSync(join(failed.dir, 'learn.json')));
  assert.equal(fs.readFileSync(f.target, 'utf8'), original);
  f.driver.replay = replay;
  const pending = await f.learn(startingFrom('old fixture'));
  const corrected = await f.learn(startingFrom('current fixture'));
  await f.confirm(corrected);
  await assert.rejects(f.confirm(pending), /saved route changed/);
  assert.match(fs.readFileSync(f.target, 'utf8'), /^# Start: current fixture\n/);
});

test('a source change during the first device run cannot produce a confirmation receipt', async t => {
  const f = fixture(t);
  const capture = f.driver.capture;
  f.driver.capture = file => {
    fs.writeFileSync(join(f.root, 'app.txt'), 'changed while learning');
    return capture(file);
  };
  await assert.rejects(f.learn(), /revision changed/);
  const [attempt] = fs.readdirSync(f.evidence);
  assert.ok(fs.existsSync(join(f.evidence, attempt, 'result.json')));
  assert.ok(!fs.existsSync(join(f.evidence, attempt, 'learn.json')));
  assert.ok(!fs.existsSync(f.target));
});

test('standalone QA saves a route without a run, and committing it keeps the revision', async t => {
  const f = fixture(t);
  const outside = fs.mkdtempSync(join(tmpdir(), 'my-skills-qa-'));
  t.after(() => fs.rmSync(outside, {recursive: true, force: true}));
  const first = await learn(f.root, 'home', route, outside, 'device-1', f.driver);
  const saved = await confirm(f.root, first.dir, outside, 'device-1', f.driver);
  assert.equal(saved.saved, f.target);
  const git = (...args) => execFileSync('git', ['-C', f.root, '-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {encoding: 'utf8'});
  assert.equal(git('status', '--porcelain', '--untracked-files=all').trim(), '?? docs/flows/home/open-drafts.ad');
  const before = snapshot(f.root);
  git('add', '.'); git('commit', '-qm', 'route');
  assert.equal(snapshot(f.root), before);
});
