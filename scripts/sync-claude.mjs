import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'plugins/my-skills/skills/my-oc-plan');
const target = join(root, 'plugins/my-skills-claude');
const check = process.argv.includes('--check');
const sharedFiles = [
  'references/workflow.md', 'references/records.md', 'references/device.md', 'references/notion.md',
  'scripts/android.mjs', 'scripts/changes.mjs', 'scripts/flow.mjs', 'scripts/report.mjs', 'scripts/routes.mjs'
];

function publish(relative, content) {
  const dest = join(target, relative);
  if (existsSync(dest) && readFileSync(dest).equals(content)) return;
  if (check) throw Error('Run npm run sync:claude to refresh ' + relative);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, content);
}

for (const file of sharedFiles) {
  publish(join('skills/my-oc-plan', file), readFileSync(join(source, file)));
}

for (const relative of [
  'skills/my-oc-review/SKILL.md', 'skills/my-oc-review/references/judging.md', 'skills/my-oc-review/scripts/review.mjs',
  'skills/my-oc-qa/SKILL.md', 'skills/my-oc-qa/page.html', 'skills/my-oc-qa/references/device.md', 'skills/my-oc-qa/scripts/android.mjs', 'skills/my-oc-qa/scripts/qa.mjs',
  'skills/my-pr/SKILL.md', 'skills/my-pr/references/prepare.md', 'skills/my-pr/references/release.md'
]) {
  publish(relative, readFileSync(join(root, 'plugins/my-skills', relative)));
}

// Role instructions are shared. These are Claude Code's model aliases and effort defaults.
const profiles = {
  survey: ['sonnet', 'medium', 'Trace existing behavior and available checks for a feature memo.'],
  criteria: ['sonnet', 'medium', 'Resolve ambiguous acceptance criteria before design.'],
  design: ['sonnet', 'high', 'Design an implementation and falsifiable checks independently.'],
  plan_review: ['sonnet', 'medium', 'Review a proposed plan against the memo before implementation.'],
  implement: ['sonnet', 'medium', 'Implement the supplied acceptance criteria, agreed plan or reviewed fix.'],
  verify: ['haiku', 'low', 'Run the build and criterion checks on the specified revision.'],
  code_review: ['sonnet', 'high', 'Review the actual diff and its callers independently.'],
  device: ['haiku', 'low', 'Replay or record the device check for an affected UI action.'],
  visual: ['sonnet', 'medium', 'Assess a specific visual criterion using captured evidence.'],
  refute: ['sonnet', 'high', 'Try to break review findings through one assigned lens.'],
  arbiter: ['opus', 'high', 'Decide an explicit accept–reject split on a single finding.']
};
const roles = JSON.parse(readFileSync(join(source, 'roles.json'), 'utf8'));
for (const [key, { instruction }] of Object.entries(roles)) {
  const [model, effort, description] = profiles[key];
  const name = key.replaceAll('_', '-');
  const body = [
    '---', 'name: ' + name, 'description: ' + description,
    'model: ' + model, 'effort: ' + effort, '---', '', instruction, '',
    'Return your findings and evidence to the coordinating conversation. It writes the stage record.', ''
  ].join('\n');
  publish('agents/' + name + '.md', Buffer.from(body));
}
