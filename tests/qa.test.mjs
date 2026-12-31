import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {begin,installedApp,list,record,start} from '../plugins/my-skills/skills/my-oc-qa/scripts/qa.mjs';
import {execute,readRoute} from '../plugins/my-skills/skills/my-oc-qa/scripts/android.mjs';
import * as flow from '../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs';

const drafts={id:'drafts',title:'초안 저장',build:'debug 1.4.0',device:'emulator-5554',
  criteria:[{id:'C1',expect:'저장 버튼이 보인다'},{id:'C2',expect:'다시 열면 초안이 남는다'}]};
function project(t) {
  const dir=fs.mkdtempSync(join(tmpdir(),'my-skills-qa-page-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  execFileSync('git',['init','-q',dir]);
  fs.writeFileSync(join(dir,'app.txt'),'one\n');
  return dir;
}
// What the open page receives.
function shown(dir) {
  let data;
  new Function('qaData',fs.readFileSync(join(dir,'.flow','qa-data.js'),'utf8'))(x=>{data=x;});
  return data;
}
const criterion=(dir,id)=>shown(dir).checks[0].criteria.find(c=>c.id===id);
function shots(round,label='화면') {
  const file=join(round.dir,'shot.png');fs.writeFileSync(file,'png');
  return [{label,file}];
}
// One whole round without a device.
function check(dir,id,criterionId,result='pass',more={},probe) {
  const round=begin(dir,id,criterionId,probe);
  record(dir,id,criterionId,{result,actual:'화면을 봤다',shots:shots(round),...more});
  return round;
}

test('one page per project is created once and follows every later check',t=>{
  const dir=project(t);
  const first=start(dir,drafts);
  assert.equal(first.created,true);assert.equal(first.page,join(dir,'.flow','qa.html'));
  assert.equal(execFileSync('git',['-C',dir,'status','--porcelain'],{encoding:'utf8'}).trim(),'?? app.txt');
  assert.deepEqual(shown(dir).checks[0].criteria.map(c=>c.rounds.length),[0,0]);
  const page=fs.readFileSync(first.page,'utf8');
  const second=start(dir,{...drafts,id:'profile',title:'프로필'});
  assert.equal(second.created,false);assert.equal(second.page,first.page);
  assert.equal(fs.readFileSync(first.page,'utf8'),page);
  assert.deepEqual(shown(dir).checks.map(c=>c.title),['프로필','초안 저장']);
});
test('checking again adds a round and keeps the failed one',t=>{
  const dir=project(t);start(dir,drafts);
  const one=begin(dir,'drafts','C2');
  assert.equal(one.round,1);assert.equal(criterion(dir,'C2').rounds[0].result,'checking');
  fs.writeFileSync(join(one.dir,'empty.png'),'png');
  record(dir,'drafts','C2',{result:'fail',actual:'빈 목록이 보인다',notes:'목록에서 다시 열었다',shots:[{label:'다시 열기',file:join(one.dir,'empty.png')}]});
  start(dir,{id:'drafts',build:'debug 1.4.1'});
  const two=begin(dir,'drafts','C2');
  assert.equal(two.round,2);assert.notEqual(two.dir,one.dir);
  record(dir,'drafts','C2',{result:'pass',actual:'장보기가 보인다',shots:shots(two)});
  const [failed,passed]=criterion(dir,'C2').rounds;
  assert.equal(failed.result,'fail');assert.equal(failed.actual,'빈 목록이 보인다');assert.equal(failed.stop.step,1);
  assert.ok(fs.existsSync(join(dir,'.flow',failed.steps[0].shot)));
  assert.equal(passed.result,'pass');assert.ok(passed.ended);
  assert.deepEqual([failed.build,passed.build,passed.device],['debug 1.4.0','debug 1.4.1','emulator-5554']);
  assert.equal(criterion(dir,'C1').rounds.length,0);
});
test('a round without evidence, a reason or a start is refused',t=>{
  const dir=project(t);start(dir,drafts);
  assert.throws(()=>record(dir,'drafts','C1',{result:'pass',actual:'보인다'}),/begin/);
  assert.throws(()=>begin(dir,'drafts','C9'),/C9/);
  begin(dir,'drafts','C1');
  assert.throws(()=>record(dir,'drafts','C1',{result:'pass'}),/actual/);
  assert.throws(()=>record(dir,'drafts','C1',{result:'unverified',actual:'?'}),/reason/);
  assert.throws(()=>record(dir,'drafts','C1',{result:'device-pending',actual:'?'}),/result/);
  assert.throws(()=>record(dir,'drafts','C1',{result:'pass',actual:'보인다',shots:[{label:'화면',file:join(dir,'app.txt')}]}),/under/);
  record(dir,'drafts','C1',{result:'unverified',reason:'기기가 없다'});
  assert.throws(()=>record(dir,'drafts','C1',{result:'pass',actual:'보인다'}),/begin/);
});
test('check input is validated and criteria are added to the same check',t=>{
  const dir=project(t);
  assert.throws(()=>start(dir,{...drafts,id:'../x'}),/ID/);
  assert.throws(()=>start(dir,{id:'drafts',title:'초안'}),/criteria/);
  assert.throws(()=>start(dir,{id:'drafts',criteria:drafts.criteria}),/title/);
  assert.throws(()=>start(dir,{...drafts,criteria:[{id:'c1',expect:'a'},{id:'C1',expect:'b'}]}),/unique/);
  assert.ok(!fs.existsSync(join(dir,'.flow')));
  start(dir,drafts);
  assert.throws(()=>start(dir,{...drafts,criteria:[{id:'c1',expect:'저장 버튼이 보인다'}]}),/C1/);
  assert.throws(()=>start(dir,{id:'drafts',drop:['C9']}),/C9/);
  start(dir,{...drafts,criteria:[{id:'C3',expect:'빈 글은 저장되지 않는다'}]});
  assert.deepEqual(shown(dir).checks[0].criteria.map(c=>c.id),['C1','C2','C3']);
});
test('a round left open is closed as unverified, and its late result still counts',t=>{
  const dir=project(t);start(dir,drafts);const open=begin(dir,'drafts','C1');
  start(dir,{...drafts,id:'profile',title:'프로필'});
  const round=()=>shown(dir).checks.find(c=>c.id==='drafts').criteria[0].rounds[0];
  assert.equal(round().result,'unverified');assert.match(round().reason,/중단/);
  record(dir,'drafts','C1',{result:'pass',actual:'보인다',shots:shots(open)});
  assert.equal(round().result,'pass');assert.equal(round().reason,undefined);
});

const route={id:'restore',text:['open "demo.test" --relaunch','press "label=\\"저장\\""','wait "text" "저장됨" 5000','open "demo.test" --relaunch','wait "text" "장보기" 5000',''].join('\n')};
// Runs the steps of the file it is given, like agent-device does.
const device=(failAt,each=()=>{})=>({
  async replay(file) {
    let step=0;
    for(const line of fs.readFileSync(file,'utf8').split('\n').filter(x=>x && !/^(#|context )/.test(x))) {
      if(++step===failAt) throw Object.assign(Error('Replay failed at step '+step+' (wait): timed out'),{output:'Screen: empty list'});
      const shot=/^screenshot (.+)$/.exec(line);
      if(shot) {fs.writeFileSync(JSON.parse(shot[1]),'png');await each();}
    }
  },
  capture(file) {fs.writeFileSync(file,'png');}, close() {}
});
test('a replay into a round shows its progress and leaves the verdict open',async t=>{
  const dir=project(t);start(dir,drafts);
  const round=begin(dir,'drafts','C2'), now=()=>criterion(dir,'C2').rounds[0], seen=[];
  const wait=async()=>{await new Promise(done=>setTimeout(done,700));seen.push([now().running,now().steps.filter(s=>s.shot).length]);};
  const run=await execute(route,device(undefined,wait),round.dir);
  assert.equal(run.status,'pass');assert.deepEqual(seen,[[true,1],[true,2]]);
  assert.equal(now().result,'checking');assert.equal(now().running,false);assert.equal(now().method,'replay');
  assert.deepEqual(now().steps.map(s=>s.label),['앱 열기',"'저장' 누르기",'앱 다시 열기']);
  for(const step of now().steps) assert.ok(fs.existsSync(join(dir,'.flow',step.shot)));
  record(dir,'drafts','C2',{result:'pass',actual:'장보기가 보인다'});
  await assert.rejects(execute(route,device(),round.dir),/begin/);
});
test('a stopped replay cannot be passed without new captures',async t=>{
  const dir=project(t);start(dir,drafts);
  const round=begin(dir,'drafts','C2');
  const run=await execute(route,device(8),round.dir);
  assert.equal(run.status,'blocked-or-failed');
  const now=()=>criterion(dir,'C2').rounds[0];
  assert.deepEqual([now().stop.step,now().stop.label],[3,'앱 다시 열기']);
  assert.match(now().log,/empty list/);assert.equal(basename(now().steps[2].shot),'screen.png');
  assert.throws(()=>record(dir,'drafts','C2',{result:'pass',actual:'장보기가 보인다'}),/capture/);
  fs.writeFileSync(join(round.dir,'list.png'),'png');
  record(dir,'drafts','C2',{result:'pass',actual:'장보기가 보인다',shots:[{label:'목록',file:join(round.dir,'list.png')}]});
  assert.equal(now().stop,undefined);assert.deepEqual(now().steps.map(s=>s.label),['목록']);
});

test('after an edit by any means, results from the earlier code are marked until they are checked again',t=>{
  const dir=project(t);start(dir,drafts);
  check(dir,'drafts','C1');check(dir,'drafts','C2','fail');
  const states=()=>shown(dir).checks[0].criteria.map(c=>[c.state,c.outdated]);
  assert.deepEqual(states(),[['pass',false],['fail',false]]);
  fs.writeFileSync(join(dir,'app.txt'),'fixed by hand\n');
  start(dir,{id:'drafts'});
  assert.deepEqual(states(),[['pass',true],['fail',true]]);
  check(dir,'drafts','C2');
  assert.deepEqual(states(),[['pass',true],['pass',false]]);
  check(dir,'drafts','C1');
  assert.deepEqual(states(),[['pass',false],['pass',false]]);
});
test('the last check can be found again with what is left to check',t=>{
  const dir=project(t);
  assert.deepEqual(list(dir),[]);
  start(dir,drafts);check(dir,'drafts','C1');
  check(dir,'drafts','C2','fail',{fix:'다시 열 때 저장소를 읽지 않는다(추정)'});
  start(dir,{...drafts,id:'profile',title:'프로필'});check(dir,'profile','C1');
  fs.writeFileSync(join(dir,'app.txt'),'fixed\n');
  const [latest,older]=list(dir);
  assert.equal(latest.id,'profile');assert.deepEqual(latest.criteria.map(c=>[c.state,c.outdated]),[['pass',true],['waiting',false]]);
  assert.equal(older.criteria[1].fix,'다시 열 때 저장소를 읽지 않는다(추정)');assert.equal(older.criteria[1].rounds,1);
  assert.equal(criterion(dir,'C1').rounds[0].fix,undefined);
});
test('a criterion can be reworded or dropped midway and its rounds keep the wording they checked',t=>{
  const dir=project(t);start(dir,drafts);check(dir,'drafts','C1');check(dir,'drafts','C2');
  start(dir,{id:'drafts',criteria:[{id:'C2',expect:'다시 열면 초안 두 개가 남는다'}],drop:['C1']});
  assert.deepEqual([criterion(dir,'C1').state,criterion(dir,'C2').state],['dropped','waiting']);
  assert.equal(criterion(dir,'C2').rounds[0].expect,'다시 열면 초안이 남는다');
  assert.throws(()=>begin(dir,'drafts','C1'),/dropped/);
  check(dir,'drafts','C2');
  assert.deepEqual([criterion(dir,'C2').state,criterion(dir,'C2').rounds[1].expect],['pass','다시 열면 초안 두 개가 남는다']);
  start(dir,{id:'drafts',criteria:[drafts.criteria[0]]});
  assert.equal(criterion(dir,'C1').state,'pass');
});
test('a pass needs a capture or the reason there is none',async t=>{
  const dir=project(t);start(dir,drafts);begin(dir,'drafts','C1');
  assert.throws(()=>record(dir,'drafts','C1',{result:'pass',actual:'봤다'}),/capture/);
  record(dir,'drafts','C1',{result:'pass',actual:'봤다',noCapture:'캡처가 막힌 화면'});
  assert.equal(criterion(dir,'C1').rounds[0].noCapture,'캡처가 막힌 화면');
  await execute(route,device(),begin(dir,'drafts','C2').dir);
  record(dir,'drafts','C2',{result:'pass',actual:'장보기가 보인다'});
  assert.equal(criterion(dir,'C2').state,'pass');
});
test('each round reads the installed app and tells what stayed the same as the round before',t=>{
  const dir=project(t);
  assert.throws(()=>start(dir,{...drafts,app:'demo; reboot'}),/app/);
  assert.throws(()=>start(dir,{...drafts,app:'demo.test',device:undefined}),/device/);
  start(dir,{...drafts,app:'demo.test'});
  let installed='2026-12-31 10:00:00';
  const probe=(serial,name)=>{assert.deepEqual([serial,name],['emulator-5554','demo.test']);return {version:'1.0 (1)',installed};};
  const again=()=>check(dir,'drafts','C1','fail',{},probe);
  const first=again();
  assert.deepEqual([first.app.version,first.unchanged],['1.0 (1)',[]]);
  assert.deepEqual(again().unchanged,['code','app']);
  fs.writeFileSync(join(dir,'app.txt'),'fixed\n');
  start(dir,{id:'drafts'});
  assert.deepEqual(again().unchanged,['app']);
  assert.equal(criterion(dir,'C1').rounds[2].build,undefined);
  installed='2026-12-31 11:00:00';
  assert.deepEqual(again().unchanged,['code']);
  assert.deepEqual(criterion(dir,'C1').rounds.map(r=>r.app.installed.slice(11,13)),['10','10','10','11']);
  const offline=begin(dir,'drafts','C1',()=>{throw Error('device offline');});
  assert.equal(offline.app,undefined);assert.match(offline.appError,/offline/);
});
test('starting again before anything was checked replaces the empty round',async t=>{
  const dir=project(t);start(dir,drafts);check(dir,'drafts','C2','fail');
  assert.equal(begin(dir,'drafts','C2').round,2);
  const second=begin(dir,'drafts','C2');
  assert.equal(second.round,2);assert.equal(criterion(dir,'C2').rounds.length,2);
  await execute(route,device(8),second.dir);
  assert.equal(begin(dir,'drafts','C2').round,3);
  assert.match(criterion(dir,'C2').rounds[1].reason,/중단/);
});
test('the installed version and time are read from the device',()=>{
  const dump='Packages:\n  Package [demo.test] (1a2b):\n    versionCode=101 minSdk=24 targetSdk=36\n    versionName=1.0.1\n    lastUpdateTime=2026-12-31 10:00:00\nHidden system packages:\n    versionCode=1 minSdk=24\n    versionName=0.1\n';
  assert.deepEqual(installedApp('S9','demo.test',()=>dump),{version:'1.0.1 (101)',installed:'2026-12-31 10:00:00'});
  assert.throws(()=>installedApp('S9','demo.test',()=>'Unable to find package: demo.test'),/not installed/);
});
test('the steps of a failed round can be replayed in the next one',async t=>{
  const dir=project(t);start(dir,drafts);
  const first=begin(dir,'drafts','C2');assert.equal(first.route,undefined);
  await execute(route,device(8),first.dir);
  record(dir,'drafts','C2',{result:'fail',actual:'빈 목록'});
  fs.writeFileSync(join(dir,'app.txt'),'fixed\n');start(dir,{id:'drafts'});
  const second=begin(dir,'drafts','C2');
  assert.equal((await execute(readRoute(second.route),device(),second.dir)).status,'pass');
  record(dir,'drafts','C2',{result:'pass',actual:'장보기가 보인다'});
  start(dir,{id:'drafts',criteria:[{id:'C2',expect:'두 개가 남는다'}]});
  assert.equal(begin(dir,'drafts','C2').route,undefined);
});

function finishedRun(dir) {
  flow.init(dir,'title','제목 바꾸기\n나머지는 그대로','claude','simple');
  const add=(stage,data={})=>flow.record(dir,'title',stage,{summary:stage,planKey:flow.status(dir,'title').planKey,basedOn:flow.status(dir,'title').revision,...data});
  add('criteria',{items:[{id:'C1',expect:'저장된다'},{id:'C2',expect:'제목이 보인다'}],ui:['C2']});
  fs.writeFileSync(join(dir,'app.txt'),'two\n');
  add('implementation',{session:'one'});
  add('verify',{buildPassed:true,checks:[{id:'C1',result:'pass',evidence:'test'},{id:'C2',result:'device-pending',evidence:'device'}]});
  add('finish');
}
test('a pass clears the device criterion of that run only for the source it ran on',t=>{
  const dir=project(t);finishedRun(dir);
  const pending=()=>flow.list(dir)[0].pendingUi;
  const started=start(dir,{run:'title'});
  assert.equal(started.id,'title');assert.equal(shown(dir).checks[0].title,'제목 바꾸기');
  assert.deepEqual(started.criteria,[{id:'C2',expect:'제목이 보인다'}]);
  const round=begin(dir,'title','C2');assert.deepEqual(pending(),['C2']);
  record(dir,'title','C2',{result:'pass',actual:'제목이 보인다',shots:shots(round)});
  assert.deepEqual(pending(),[]);
  const status=flow.status(dir,'title');
  assert.deepEqual(status.pendingUi,[]);
  assert.doesNotMatch(fs.readFileSync(status.report,'utf8'),/구현·검증 완료 · 기기 확인 필요/);
  check(dir,'title','C2','fail');
  assert.deepEqual(pending(),['C2']);
  check(dir,'title','C2');
  assert.deepEqual(pending(),[]);
  fs.writeFileSync(join(dir,'app.txt'),'three\n');
  assert.deepEqual(pending(),['C2']);
});
test('a pass for another wording does not clear the run',t=>{
  const dir=project(t);finishedRun(dir);
  start(dir,{id:'title',title:'제목',criteria:[{id:'C2',expect:'제목이 굵게 보인다'}]});check(dir,'title','C2');
  start(dir,{run:'title',criteria:[{id:'C2',expect:'제목이 보인다'}]});
  assert.deepEqual(flow.list(dir)[0].pendingUi,['C2']);
  check(dir,'title','C2');
  assert.deepEqual(flow.list(dir)[0].pendingUi,[]);
});
test('code edited during a round is not covered by its pass',t=>{
  const dir=project(t);finishedRun(dir);start(dir,{run:'title'});const round=begin(dir,'title','C2');
  fs.writeFileSync(join(dir,'app.txt'),'edited meanwhile\n');
  record(dir,'title','C2',{result:'pass',actual:'제목이 보인다',shots:shots(round)});
  assert.deepEqual(flow.list(dir)[0].pendingUi,['C2']);
});
test('the CLI starts, begins and records from the project root',t=>{
  const dir=project(t), cli=fileURLToPath(new URL('../plugins/my-skills/skills/my-oc-qa/scripts/qa.mjs',import.meta.url));
  const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}));
  const input=join(dir,'input.json');fs.writeFileSync(input,'\uFEFF'+JSON.stringify(drafts));
  assert.match(run('start',input).url,/^file:.*qa\.html$/);
  const round=run('begin','drafts','C1');assert.ok(fs.statSync(round.dir).isDirectory());
  fs.writeFileSync(input,JSON.stringify({result:'pass',actual:'보인다',shots:shots(round)}));
  assert.equal(run('record','drafts','C1',input).result,'pass');
  assert.equal(run('list')[0].criteria[0].state,'pass');
  assert.throws(()=>run('begin','drafts'),/qa\.mjs list/);
});
test('the page needs no network and never turns results into markup',()=>{
  const page=fs.readFileSync(new URL('../plugins/my-skills/skills/my-oc-qa/page.html',import.meta.url),'utf8');
  assert.doesNotMatch(page,/https?:|innerHTML|insertAdjacentHTML|document\.write/);
});
