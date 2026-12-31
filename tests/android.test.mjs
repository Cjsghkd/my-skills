import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import {delimiter,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {execute,prepare} from '../plugins/my-skills/skills/my-oc-plan/scripts/android.mjs';

const cli=fileURLToPath(new URL('../plugins/my-skills/skills/my-oc-qa/scripts/android.mjs',import.meta.url));
const open='open "demo.test" --relaunch', done='wait "text" "Drafts" 5000';
const script=(...lines)=>lines.join('\n')+'\n';
const target=(id,label)=>'# agent-device:target-v1 '+JSON.stringify({id,label});
const temp=t=>{const dir=fs.mkdtempSync(join(tmpdir(),'my-skills-device-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};

test('every selector action waits for its target, and preparing again changes nothing',()=>{
  const press='press "id=\\"demo.test:id/open\\""', evidence=target('demo.test:id/open','Open');
  const ready=prepare(script('context platform=android',open,evidence,press,'back',done,'close'));
  assert.equal(ready,script('context platform=android',open,'wait "id=\\"demo.test:id/open\\"" 10000',evidence,press,'back',done));
  assert.equal(prepare(ready),ready);
});
test('recordings joined around a restart become one route',()=>{
  const part=script('context platform=android',open,done,'close');
  assert.equal(prepare('\uFEFF# Start: one saved draft\r\n'+part+part),script('# Start: one saved draft','context platform=android',open,done,open,done));
});
test('inspection commands and their local paths stay out of the route',()=>{
  assert.equal(prepare(script(open,target('demo.test:id/title','Home'),'get "text" "id=\\"demo.test:id/title\\""','screenshot "/Users/me/shot.png"',done)),script(open,done));
});
test('routes that cannot prove a product outcome or replay safely are rejected',()=>{
  const reject=(pattern,...lines)=>assert.throws(()=>prepare(script(...lines)),pattern);
  reject(/--relaunch/,'open "demo.test"',done);
  reject(/--relaunch/,done);
  reject(/product assertion/,open,done,'press "label=\\"Open\\""');
  reject(/product assertion/,open,'wait 1000');
  reject(/product assertion/,open,'wait stable');
  reject(/selector/,open,'press 540 570',done);
  reject(/selector/,open,'press @e18',done);
  reject(/one app/,open,'open "other.app" --relaunch',done);
  reject(/Unsupported.*settings/,open,'settings wifi off',done);
  reject(/Unsupported.*type/,open,'type "hello"',done);
});
test('a literal password never reaches a saved route',()=>{
  const field=[target('demo.test:id/password','비밀번호'),'fill "id=\\"demo.test:id/password\\"" '];
  assert.throws(()=>prepare(script(open,field[0],field[1]+'"secret-1"',done)),error=>/--record-as/.test(error.message)&&!error.message.includes('secret-1'));
  assert.throws(()=>prepare(script(open,'fill "label=\\"비밀번호\\"" "secret-1"',done)),/--record-as/);
  assert.match(prepare(script(open,field[0],field[1]+'"${PASSWORD}"',done)),/\$\{PASSWORD\}/);
  assert.match(prepare(script(open,'fill "label=\\"닉네임\\"" "안녕하세요 달라"',done)),/안녕하세요 달라/);
});
test('a run keeps its capture and closes the device session after success and failure',async t=>{
  const dir=temp(t), calls=[];
  const driver={replay(file){calls.push('replay');assert.match(fs.readFileSync(file,'utf8'),/demo\.test/);},
    capture(file){calls.push('capture');fs.writeFileSync(file,'png');},close(){calls.push('close');}};
  const route={id:'drafts',text:script(open,done)};
  const ok=await execute(route,driver,dir);
  assert.equal(ok.status,'pass');assert.ok(fs.existsSync(join(ok.dir,'screen.png')));
  driver.replay=()=>{throw Object.assign(Error('Replay failed at step 2 (wait): timed out'),{output:'Screen: Home'});};
  const bad=await execute(route,driver,dir);
  assert.equal(bad.status,'blocked-or-failed');assert.equal(bad.step,2);
  assert.match(fs.readFileSync(join(bad.dir,'replay.log'),'utf8'),/Screen: Home/);
  assert.equal(JSON.parse(fs.readFileSync(join(bad.dir,'result.json'),'utf8')).status,'blocked-or-failed');
  assert.deepEqual(calls,['replay','capture','close','capture','close']);
});
test('a run captures the screen each step led to without touching the saved route',async t=>{
  const dir=temp(t);
  const text=script('context platform=android',open,target('demo.test:id/open','열기'),'press "id=\\"demo.test:id/open\\""','fill "id=\\"demo.test:id/body\\"" "장보기"','scroll down','back',done);
  const run=failAt=>execute({id:'drafts',text},{replay(file){
    const lines=fs.readFileSync(file,'utf8').trim().split('\n').filter(x=>!/^(#|context )/.test(x));
    lines.forEach((line,i)=>{
      if(i+1===failAt) throw Error('Replay failed at step '+failAt+' (x): timed out');
      const shot=/^screenshot (.+)$/.exec(line);if(shot) fs.writeFileSync(JSON.parse(shot[1]),'png');
    });
    this.lines=lines.map(x=>x.split(' ')[0]);
  },capture(file){fs.writeFileSync(file,'png');},close(){}},dir);
  const ok=await run();
  assert.deepEqual(ok.steps.map(s=>s.label),['앱 열기',"'열기' 누르기","'body'에 '장보기' 입력",'아래로 스크롤','뒤로가기']);
  assert.deepEqual(ok.steps.map(s=>s.shot),['step-1.png','step-2.png','step-3.png','step-4.png','screen.png']);
  assert.equal(fs.readFileSync(join(ok.dir,'route.ad'),'utf8'),prepare(text));
  // The evidence comment has to stay directly above its press.
  assert.match(fs.readFileSync(join(ok.dir,'run.ad'),'utf8'),/screenshot .*step-1\.png"\n# agent-device:target-v1 .*\npress /);
  // A capture right after back or a scroll would still show the screen being left.
  const names=fs.readFileSync(join(ok.dir,'run.ad'),'utf8').trim().split('\n').filter(x=>!/^(#|context )/.test(x)).map(x=>/^wait \d+$/.test(x) ? x : x.split(' ')[0]);
  assert.deepEqual(names,['open','wait','screenshot','press','wait','screenshot','fill','wait 1000','screenshot','scroll','wait 1000','screenshot','back','wait']);
  // open, wait, [capture], press, wait: step 5 of the run is step 4 of the route.
  const bad=await run(5);
  assert.equal(bad.step,4);assert.equal(bad.stopped,2);
  assert.deepEqual(bad.steps.map(s=>s.shot),['step-1.png','screen.png',undefined,undefined,undefined]);
});
test('a target known only by its role gets a readable step name',async t=>{
  const text=script(open,'fill "role=\\"edittext\\" editable=true" "커피"','press "role=\\"button\\""','press "role=\\"image\\""',done);
  const run=await execute({id:'search',text},{replay(){},capture(){},close(){}},temp(t));
  assert.deepEqual(run.steps.map(s=>s.label),['앱 열기',"입력칸에 '커피' 입력",'버튼 누르기','화면 요소 누르기']);
});
test('the CLI drives one pinned agent-device session on the chosen device',{skip:process.platform==='win32'},t=>{
  const dir=temp(t), bin=join(dir,'bin'), log=join(dir,'calls.jsonl'), route=join(dir,'drafts.ad');
  fs.mkdirSync(bin);fs.writeFileSync(route,script(open,done));
  const run=(source=route,env={})=>spawnSync(process.execPath,[cli,'replay','device-1',source,join(dir,'evidence')],{encoding:'utf8',env:{...process.env,PATH:[bin,dirname(process.execPath)].join(delimiter),...env}});
  const missing=run(route,{PATH:join(dir,'empty')});
  assert.equal(missing.status,1);assert.match(missing.stderr,/npm install -g agent-device@0\.21\.47/);
  fs.writeFileSync(join(bin,'agent-device'),`#!${process.execPath}
const fs=require('fs'),args=process.argv.slice(2);
if(args[0]==='--version'){console.log(process.env.FAKE_VERSION||'0.21.47');process.exit();}
fs.appendFileSync(${JSON.stringify(log)},JSON.stringify(args)+'\\n');
if(args[0]==='screenshot')fs.writeFileSync(args[1],'png');
if(args[0]==='replay'&&process.env.FAKE_FAIL){console.error('Error (REPLAY_DIVERGENCE): Replay failed at step 2 (wait): timed out\\nScreen: Home');process.exit(1);}
`,{mode:0o755});
  const wrong=run(route,{FAKE_VERSION:'0.22.8'});
  assert.equal(wrong.status,1);assert.match(wrong.stderr,/0\.22\.8/);assert.ok(!fs.existsSync(log));
  const temporary=join(dir,'tmp');fs.mkdirSync(temporary);
  const rejected=join(dir,'unsafe.ad');fs.writeFileSync(rejected,script(open,'press 1 2',done));
  assert.match(run(rejected,{TMPDIR:temporary}).stderr,/selector/);assert.deepEqual(fs.readdirSync(temporary),[]);
  const passed=run();
  assert.equal(passed.status,0,passed.stderr);assert.equal(JSON.parse(passed.stdout).status,'pass');
  const calls=fs.readFileSync(log,'utf8').trim().split('\n').map(JSON.parse);
  assert.deepEqual(calls.map(args=>args[0]),['replay','screenshot','close','daemon']);
  for(const flag of ['--test-ime','--serial','device-1']) assert.ok(calls[0].includes(flag),flag);
  const state=args=>args[args.indexOf('--state-dir')+1];
  assert.equal(new Set(calls.map(state)).size,1);assert.ok(!fs.existsSync(state(calls[0])));
  const failed=run(route,{FAKE_FAIL:'1'});
  assert.equal(failed.status,1);assert.equal(JSON.parse(failed.stdout).step,2);
  fs.writeFileSync(join(dir,'old.android.json'),'{}');
  assert.match(run(join(dir,'old.android.json')).stderr,/Record .*again/);
});
