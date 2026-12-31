import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { example } from '../examples/demo.mjs';
import { saveDiff } from '../plugins/my-skills/skills/my-oc-plan/scripts/changes.mjs';

test('report diff includes the new file on an unborn branch',()=>{
  const root=mkdtempSync(join(tmpdir(),'my-skills-patch-'));
  example(root,'verify');
  const result=saveDiff(root,'greeting',['greet.mjs']);
  assert.match(readFileSync(join(root,'.flow','greeting',result),'utf8'),/new file mode/);
  assert.throws(()=>saveDiff(root,'greeting',['../outside']),/Invalid/);
});
test('the simple example finishes without review records',()=>{
  const run=example(undefined,'finish','simple');
  assert.equal(run.done,true);
  assert.deepEqual(run.stages,['criteria','implementation','verify','finish']);
});
test('marketplace resolves both manifests and the skill entry point',()=>{
  const base=new URL('../',import.meta.url);
  const json=name=>JSON.parse(readFileSync(new URL(name,base),'utf8'));
  const [plugin]=json('.agents/plugins/marketplace.json').plugins;
  const dir=plugin.source.path+'/';
  assert.equal(plugin.name,'my-skills');
  const portable=json(dir+'plugin.json'),codex=json(dir+'.codex-plugin/plugin.json');
  assert.equal(portable.version,codex.version);assert.equal(portable.name,codex.name);
  assert.match(readFileSync(new URL(dir+'skills/my-oc-plan/SKILL.md',base),'utf8'),/^name: my-oc-plan$/m);
});
test('every skill has a guide in both languages and no guide has a broken link',()=>{
  const root=fileURLToPath(new URL('../',import.meta.url)), skills=readdirSync(join(root,'plugins/my-skills/skills'));
  // GitHub's heading anchors
  const anchors=file=>[...readFileSync(file,'utf8').matchAll(/^#+ (.+)$/gm)].map(([,title])=>title.toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replaceAll(' ','-'));
  for(const name of ['README.md','README.ko.md']) for(const doc of [name,...skills.map(skill=>join('docs',skill,name))]) {
    const file=join(root,doc);
    assert.ok(existsSync(file),doc+' is missing');
    if(doc===name) for(const skill of skills) assert.ok(readFileSync(file,'utf8').includes(`(docs/${skill}/${name})`),`${doc} does not link ${skill}`);
    for(const [,link] of readFileSync(file,'utf8').matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
      const [path,anchor]=link.split('#'), target=path ? join(dirname(file),path) : file;
      assert.ok(existsSync(target),`${doc}: ${link}`);
      if(anchor) assert.ok(anchors(target).includes(decodeURIComponent(anchor)),`${doc}: ${link}`);
    }
  }
});
