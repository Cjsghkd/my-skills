import * as fs from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { follow } from './qa.mjs';

function requireThat(ok,message) { if(!ok) throw Error(message); }
const supported=new Set(['context','open','press','click','longpress','fill','scroll','swipe','back','keyboard','alert','wait','is']);
// Inspection leaves local paths in a recording, and the runner closes the session itself.
const dropped=new Set(['close','screenshot','snapshot','get']);
const targeted=new Set(['press','click','longpress','fill']);
const secret=/passw|passcode|pwd|비밀번호|암호/i;

// .ad tokens: double quotes hold JSON strings, single quotes are literal.
function words(line) {
  return [...line.matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\S+/g)].map(([token])=>{
    if(token[0]==='"') {try {return JSON.parse(token);} catch {return token;}}
    return token[0]==="'" ? token.slice(1,-1).replaceAll("\\'","'") : token;
  });
}
const isSelector=word=>/(?:^|\s)(?:id|role|text|label|value)=/.test(word??'');
function provesOutcome(name,args) {
  if(name==='is') return isSelector(args[1]);
  return name==='wait' && (isSelector(args[0]) || ['text','absent'].includes(args[0]) && Boolean(args[1]));
}
// Turns a recording into a route: one app, a visible outcome, and a wait before every action.
// agent-device resolves a press once, so without the wait it can act on the screen being left.
export function prepare(source) {
  const out=[];
  let notes=[], app, last;
  for(const line of source.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)) {
    if(line.startsWith('#')) {notes.push(line);continue;}
    const [name,...args]=words(line);
    const evidence=notes.filter(note=>note.startsWith('# agent-device:'));
    const comments=notes.filter(note=>!evidence.includes(note));
    notes=[];
    if(dropped.has(name) || name==='context' && out.some(x=>x.startsWith('context '))) {out.push(...comments);continue;}
    requireThat(supported.has(name),'Unsupported route command: '+name);
    if(name==='context') {out.push(...comments,line);continue;}
    if(name==='open') {
      app??=args[0];
      requireThat(/^[A-Za-z]\w*(?:\.\w+)+$/.test(args[0]??'') && args[0]===app,'Keep one app package per route');
    }
    requireThat(last || name==='open' && args.includes('--relaunch'),'Start with open PACKAGE --relaunch');
    out.push(...comments);
    if(targeted.has(name)) {
      requireThat(isSelector(args[0]),'Target '+name+' with an id, label or role selector instead of a ref or coordinates');
      requireThat(name!=='fill' || !secret.test(args[0]+evidence.join()) || /^\$\{\w+\}$/.test(args[1]??''),'Record this password field again with fill --record-as NAME');
      if(last.name!=='wait' || last.args[0]!==args[0]) out.push('wait '+JSON.stringify(args[0])+' 10000');
    }
    out.push(...evidence,line);
    last={name,args};
  }
  requireThat(last,'Start with open PACKAGE --relaunch');
  requireThat(provesOutcome(last.name,last.args),'Finish with a product assertion: wait text "..." or wait SELECTOR');
  return out.join('\n')+'\n';
}
const directions={up:'위로',down:'아래로',left:'왼쪽으로',right:'오른쪽으로'};
function targetName(selector,evidence) {
  const recorded=/target-v1 (\{.*\})/.exec(evidence.join())?.[1];
  const label=recorded && JSON.parse(recorded).label;
  const [,text]=/(?:label|text|value)="((?:[^"\\]|\\.)*)"/.exec(selector)??[];
  const name=label||text||/id="?(?:[^"\s]*\/)?([^"\s]+)/.exec(selector)?.[1];
  if(name) return "'"+String(name).slice(0,40)+"'";
  return /role="?(edittext|text-field)/.test(selector) ? '입력칸' : /role="?button/.test(selector) ? '버튼' : '화면 요소';
}
function describe(name,args,evidence,first) {
  if(name==='open') return first ? '앱 열기' : '앱 다시 열기';
  if(targeted.has(name)) {
    const target=targetName(args[0],evidence);
    if(name==='fill') return target+"에 '"+args[1]+"' 입력";
    return target+(name==='longpress' ? ' 길게 누르기' : ' 누르기');
  }
  if(name==='scroll') return (directions[args[0]]??'화면')+' 스크롤';
  return {swipe:'화면 밀기',back:'뒤로가기',keyboard:'키보드 조작',alert:'알림창 처리'}[name];
}
const captureName=step=>'step-'+step+'.png';
// A copy of the route that also captures the screen each action led to, once its waits have passed.
// numbers[n-1] is the route step behind step n of the copy; agent-device counts neither comments nor context.
function withCaptures(route,dir) {
  const lines=[], steps=[], numbers=[];
  let notes=[], count=0, waited;
  for(const line of route.trim().split('\n')) {
    if(/^(#|context )/.test(line)) {notes.push(line);continue;}
    const [name,...args]=words(line);
    if(name!=='wait' && name!=='is') {
      // Without a wait of its own the action may still be animating, and the capture would show the screen being left.
      if(steps.length && !waited) {lines.push('wait 1000');numbers.push(count);}
      if(steps.length) {lines.push('screenshot '+JSON.stringify(join(dir,captureName(steps.length))));numbers.push(count);}
      steps.push({label:describe(name,args,notes.filter(note=>note.startsWith('# agent-device:')),!steps.length)});
    }
    lines.push(...notes,line);numbers.push(++count);notes=[];
    waited=name==='wait' || name==='is';
  }
  return {script:lines.join('\n')+'\n',steps,numbers};
}
export function readRoute(path) {
  requireThat(path.endsWith('.ad'),'Expected an agent-device .ad route. Record '+basename(path)+' again with agent-device.');
  return {id:basename(path,'.ad'),text:fs.readFileSync(path,'utf8')};
}
export function agentDriver(serial) {
  requireThat(typeof serial==='string' && /^\w[\w.:-]*$/.test(serial),'An explicit device serial is required');
  const windows=process.platform==='win32';
  const command=args=>['agent-device',windows?args.map(x=>'"'+x+'"'):args,{shell:windows,windowsHide:true,encoding:'utf8',
    timeout:240000,maxBuffer:12*1024*1024,env:{...process.env,AGENT_DEVICE_NO_UPDATE_NOTIFIER:'1'}}];
  const agent=args=>{const [file,list,options]=command(args);return execFileSync(file,list,{...options,stdio:['ignore','pipe','pipe']});};
  let version='not found';
  try {version=agent(['--version']).trim();} catch { /* Reported below. */ }
  // 0.22 moved replay to a separate plugin.
  requireThat(/^0\.21\./.test(version),'agent-device 0.21.47 is required (current: '+version+'). With the user\'s approval run: npm install -g agent-device@0.21.47');
  // Replay starts its own daemon. A shared state directory lets the capture and close reach it.
  let state;
  const failure=e=>{
    const output=(String(e.stderr??'')+String(e.stdout??'')).trim() || e.message;
    return Object.assign(Error(output.split('\n')[0]),{output});
  };
  const run=(...args)=>{
    try {return agent([...args,'--state-dir',state]);}
    catch(e) {throw failure(e);}
  };
  const session=['--session','my-oc-qa'];
  return {
    // Without the test keyboard, back closes the on-screen keyboard instead of the screen.
    // Runs in the background so that execute can report the captures as they appear.
    async replay(file) {
      state=fs.mkdtempSync(join(tmpdir(),'my-oc-qa-'));
      const replaying=promisify(execFile)(...command(['replay',file,'--platform','android','--serial',serial,'--test-ime','--timeout','180000',...session,'--state-dir',state]));
      replaying.child.stdin.end();
      try {await replaying;} catch(e) {throw failure(e);}
    },
    capture:file=>run('screenshot',file,...session),
    close() {
      try {run('close',...session);}
      catch(e) {if(!e.output.includes('SESSION_NOT_FOUND')) throw e;}
      finally {run('daemon','stop');fs.rmSync(state,{recursive:true,force:true});}
    }
  };
}
export async function execute(route,driver,out,mode='replay') {
  requireThat(/^[\w-]{1,79}$/.test(route.id??''),'Invalid scenario ID');
  const text=prepare(route.text);
  const report=follow(out);
  fs.mkdirSync(out,{recursive:true});
  const dir=fs.mkdtempSync(join(out,route.id+'-'));
  const {script,steps,numbers}=withCaptures(text,dir);
  const started=new Date();
  const result={id:route.id,mode,status:'unverified',started:started.toISOString(),steps};
  fs.writeFileSync(join(dir,'route.ad'),text);
  fs.writeFileSync(join(dir,'run.ad'),script);
  const collect=()=>{
    let found=false;
    steps.forEach((step,i)=>{
      const file=!step.shot && fs.statSync(join(dir,captureName(i+1)),{throwIfNoEntry:false});
      if(file) {Object.assign(step,{shot:captureName(i+1),ms:Math.round(file.mtimeMs-started)});found=true;}
    });
    return found;
  };
  report?.(dir,result,true);
  const timer=setInterval(()=>{
    // The report after the run surfaces a write that keeps failing. Throwing here would leave the device open.
    try {if(collect()) report?.(dir,result,true);} catch { /* Retried with the next capture. */ }
  },300);
  try {
    await driver.replay(join(dir,'run.ad'));
    result.status='pass';
  } catch(e) {
    result.status='blocked-or-failed';result.reason=e.message;
    const step=/failed at step (\d+)/.exec(e.message);
    if(step) result.step=numbers[step[1]-1]??+step[1];
    fs.writeFileSync(join(dir,'replay.log'),e.output??e.message);
  } finally {clearInterval(timer);}
  collect();
  const open=steps.findIndex(step=>!step.shot), last=result.status==='pass' || open<0 ? steps.length-1 : open;
  if(result.status!=='pass') result.stopped=last+1;
  try {
    await driver.capture(join(dir,'screen.png'));result.capture='screen.png';
    Object.assign(steps[last],{shot:'screen.png',ms:Date.now()-started});
  }
  catch(e) {result.captureError=e.message;}
  try {await driver.close();}
  catch(e) {result.closeError=e.message;}
  result.ended=new Date().toISOString();
  fs.writeFileSync(join(dir,'result.json'),JSON.stringify(result,null,2));
  report?.(dir,result,false);
  return {dir,...result};
}
export async function runAndroid(args) {
  try {
    const [mode,serial,source,evidence]=args;
    requireThat(mode==='replay' && args.length===4,'android.mjs replay SERIAL ROUTE.ad EVIDENCE_DIR');
    const result=await execute(readRoute(source),agentDriver(serial),resolve(evidence));
    console.log(JSON.stringify(result,null,2));
    if(result.status!=='pass') process.exitCode=1;
  } catch(e) {console.error(e.message);process.exitCode=1;}
}

if(process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  await runAndroid(process.argv.slice(2));
}
