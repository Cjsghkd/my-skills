import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { init, status as codexStatus } from '../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs';
import { focuses } from '../plugins/my-skills/skills/my-oc-review/scripts/review.mjs';
import { status as claudeStatus } from '../plugins/my-skills-claude/skills/my-oc-plan/scripts/flow.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const json = file => JSON.parse(readFileSync(file, 'utf8'));

test('both marketplace entries resolve self-contained packages at the release version', () => {
  const version = json(join(root, 'package.json')).version;
  const [codex] = json(join(root, '.agents/plugins/marketplace.json')).plugins;
  const [claude] = json(join(root, '.claude-plugin/marketplace.json')).plugins;
  const codexDir = resolve(root, codex.source.path);
  const claudeDir = resolve(root, claude.source);
  assert.notEqual(codexDir, claudeDir);
  for (const [entry, dir, manifest] of [
    [codex, codexDir, 'plugin.json'],
    [codex, codexDir, '.codex-plugin/plugin.json'],
    [claude, claudeDir, '.claude-plugin/plugin.json']
  ]) {
    const plugin = json(join(dir, manifest));
    assert.equal(plugin.name, entry.name);
    assert.equal(plugin.version, version);
    const skills = ['my-oc-plan', 'my-oc-qa', 'my-oc-review', 'my-oc-simple', 'my-pr'];
    assert.deepEqual(readdirSync(join(dir, 'skills')).sort(), skills);
    for (const skill of skills) {
      const instructions = readFileSync(join(dir, 'skills', skill, 'SKILL.md'), 'utf8');
      assert.ok(instructions.split('\n').includes('name: ' + skill));
    }
  }
  const roles = Object.keys(json(join(codexDir, 'skills/my-oc-plan/roles.json')));
  const names = roles.map(role => role.replaceAll('_', '-') + '.md').sort();
  assert.deepEqual(readdirSync(join(claudeDir, 'agents')).sort(), names);
  execFileSync(process.execPath, [join(root, 'scripts/sync-claude.mjs'), '--check']);
});

test('a standalone review opens reviewers, refuters and an arbiter that both hosts ship', () => {
  const skills = join(root, 'plugins/my-skills/skills');
  const roles = json(join(skills, 'my-oc-plan/roles.json'));
  const instructions = readFileSync(join(skills, 'my-oc-review/SKILL.md'), 'utf8');
  for (const role of ['code_review', 'plan_review', 'refute', 'arbiter']) {
    assert.ok(roles[role]?.model && roles[role].effort, role);
    assert.ok(instructions.includes('`' + role + '`'), role);
  }
  // Every role reads one rule file, so each focus and lens the script hands out is explained there.
  const rules = readFileSync(join(skills, 'my-oc-review/references/judging.md'), 'utf8');
  for (const name of [...Object.values(focuses).flat(), 'reproduce', 'defense', 'both', 'arbiter', 'asked', 'spread']) {
    assert.ok(rules.includes('`' + name + '`'), name);
  }
  for (const text of ['references/judging.md', 'scripts/review.mjs', 'record', 'continue', 'AskUserQuestion', 'mode <id>']) assert.ok(instructions.includes(text), text);
  // Codex passes the whole conversation and the parent model on unless the skill asks otherwise.
  for (const skill of ['my-oc-review', 'my-oc-simple', 'my-oc-plan']) {
    const text = readFileSync(join(skills, skill, 'SKILL.md'), 'utf8');
    for (const option of ['fork_turns', 'reasoning_effort', 'roles.json']) assert.ok(text.includes(option), skill + ' ' + option);
  }
});

test('run origin is visible to both hosts and pre-0.3 runs still open', t => {
  const dir = mkdtempSync(join(tmpdir(), 'my-oc-flow-origin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', dir]);
  for (const host of ['codex', 'claude', undefined]) {
    const id = host ?? 'legacy';
    init(dir, id, 'readable feature memo', host);
    assert.equal(claudeStatus(dir, id).host, host);
    assert.deepEqual(claudeStatus(dir, id), codexStatus(dir, id));
  }
  assert.throws(() => init(dir, 'bad', 'memo', 'typo'), /Unknown workflow host/);
});
