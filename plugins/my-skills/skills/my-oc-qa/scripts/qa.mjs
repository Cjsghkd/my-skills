import * as fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { read, snapshot } from '../../my-oc-plan/scripts/flow.mjs';

// Results of standalone QA. Git ignores .flow, and the dot keeps .qa apart from run IDs:
//   .flow/qa.html          the page, opened once per project
//   .flow/qa-data.js       what the page reads every second
//   .flow/.qa/ID.json      one check: its criteria and every round of each
//   .flow/.qa/ID/C1-2/     captures and logs of round 2 of C1
const safeId=/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const need=(ok,message)=>{if(!ok) throw Error(message);};
const string=x=>typeof x==='string' && x.trim().length>0;
const now=()=>new Date().toISOString();
const folder=root=>join(root,'.flow','.qa');
const fromPage=(root,file)=>relative(join(root,'.flow'),file).replaceAll('\\','/');

// The page and list may read while a check is being written.
function write(file,text) {
  const tmp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,text);
  fs.renameSync(tmp,file);
}
function load(root,id) {
  need(safeId.test(id??''),'Invalid check ID');
  const file=join(folder(root),id+'.json');
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : undefined;
}
function all(root) {
  if(!fs.existsSync(folder(root))) return [];
  return fs.readdirSync(folder(root)).filter(name=>name.endsWith('.json')).map(name=>load(root,name.slice(0,-5)))
    .sort((a,b)=>b.updated.localeCompare(a.updated));
}
// shortcut: the last writer wins, add a lock when two devices are checked at the same time.
function save(root,check) {
  check.updated=now();
  write(join(folder(root),check.id+'.json'),JSON.stringify(check,null,2));
}
// The latest round decides, but only for the wording it checked. A verdict on other source is outdated.
function judged(check,source) {
  return {...check,criteria:check.criteria.map(c=>{
    const round=c.rounds.at(-1), state=c.dropped ? 'dropped' : round?.expect===c.expect ? round.result : 'waiting';
    return {...c,state,outdated:['pass','fail'].includes(state) && Boolean(source && round.revision) && round.revision!==source};
  })};
}
function publish(root,source) {
  // shortcut: the page lists the 20 latest checks, page through them when older ones are needed.
  write(join(root,'.flow','qa-data.js'),'qaData('+JSON.stringify({updated:now(),checks:all(root).slice(0,20).map(check=>judged(check,source))})+');\n');
}
function find(root,id,criterionId) {
  const check=load(root,id);
  need(check,'Unknown check '+id+'. Run start first');
  const criterion=check.criteria.find(c=>c.id===criterionId);
  need(criterion,'Unknown criterion '+criterionId+' in '+id);
  return {check,criterion};
}
function interrupt(round) {
  if(round?.result!=='checking') return false;
  Object.assign(round,{result:'unverified',reason:'확인이 중단됨',interrupted:true,running:false,ended:now()});
  return true;
}
// An app handed over without its repository can still be checked. Its passes never clear a run.
function revisionOf(root) {
  try {return snapshot(root);} catch {return null;}
}
function adb(...args) {
  const sdks=[process.env.ANDROID_HOME,process.env.ANDROID_SDK_ROOT,join(homedir(),'Library','Android','sdk'),join(homedir(),'Android','Sdk'),
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA,'Android','Sdk')].filter(Boolean);
  const name=process.platform==='win32' ? 'adb.exe' : 'adb';
  const file=sdks.map(sdk=>join(sdk,'platform-tools',name)).find(path=>fs.existsSync(path))??name;
  return execFileSync(file,args,{encoding:'utf8',windowsHide:true,timeout:20000,maxBuffer:12*1024*1024,stdio:['ignore','pipe','pipe']});
}
// What is really on the device. A typed build name can be older than the app, or newer.
export function installedApp(serial,name,run=adb) {
  const dump=run('-s',serial,'shell','dumpsys','package',name), value=key=>new RegExp('\\b'+key+'=(.+)').exec(dump)?.[1].trim();
  const installed=value('lastUpdateTime');
  need(installed,name+' is not installed on '+serial);
  return {version:value('versionName')+' ('+value('versionCode')?.split(' ')[0]+')',installed};
}

export function start(root,input) {
  const run=input.run===undefined ? undefined : read(root,input.run);
  const id=input.id??input.run, previous=load(root,id);
  const ui=run && (run.meta.mode==='simple' ? run.state.criteria : run.state.plan)?.ui;
  const criteria=input.criteria??(ui ? run.state.criteria.items.filter(c=>ui.includes(c.id)) : []), drop=input.drop??[];
  need(Array.isArray(criteria) && (criteria.length || previous) && criteria.every(c=>safeId.test(c?.id??'') && string(c.expect)),'Provide criteria as [{id, expect}]');
  need(new Set(criteria.map(c=>c.id.toLowerCase())).size===criteria.length,'Provide unique criteria');
  const title=input.title??run?.meta.memo.trim().split('\n')[0]??previous?.title;
  need(string(title),'Provide a title');
  // The build name is not carried over. It belongs to the build that was checked then.
  const check={...previous,id,title,run:input.run??previous?.run,build:input.build,app:input.app??previous?.app,device:input.device??previous?.device,criteria:previous?.criteria??[]};
  need(check.app===undefined || /^[A-Za-z]\w*(?:\.\w+)+$/.test(check.app),'Provide app as an Android package name');
  need(check.app===undefined || /^\w[\w.:-]*$/.test(check.device??''),'Provide the device serial with app');
  for(const {id:criterionId,expect} of criteria) {
    const known=check.criteria.find(c=>c.id.toLowerCase()===criterionId.toLowerCase());
    need(!known || known.id===criterionId,criterionId+' differs only in case from '+known?.id);
    if(!known) check.criteria.push({id:criterionId,expect,rounds:[]});
    // A run only adds criteria, so that wording changed during QA stays.
    else if(input.criteria) {known.expect=expect;delete known.dropped;}
  }
  need(Array.isArray(drop),'Provide drop as criterion IDs');
  for(const criterionId of drop) {
    const known=check.criteria.find(c=>c.id===criterionId);
    need(known,'Unknown criterion '+criterionId+' in '+id);
    known.dropped=true;
  }
  fs.mkdirSync(folder(root),{recursive:true});
  const ignore=join(root,'.flow','.gitignore'), page=join(root,'.flow','qa.html');
  if(!fs.existsSync(ignore)) fs.writeFileSync(ignore,'*\n');
  for(const other of all(root)) {
    if(other.id!==id && other.criteria.map(c=>interrupt(c.rounds.at(-1))).some(Boolean)) save(root,other);
  }
  for(const criterion of check.criteria) interrupt(criterion.rounds.at(-1));
  save(root,check);
  publish(root,revisionOf(root));
  const created=!fs.existsSync(page), latest=fs.readFileSync(new URL('../page.html',import.meta.url),'utf8');
  if(created || fs.readFileSync(page,'utf8')!==latest) write(page,latest);
  return {id,page,url:pathToFileURL(page).href,created,criteria:check.criteria.filter(c=>!c.dropped).map(({id,expect})=>({id,expect}))};
}
export function begin(root,id,criterionId,probe=installedApp) {
  const {check,criterion}=find(root,id,criterionId), {expect,rounds}=criterion;
  need(!criterion.dropped,criterionId+' was dropped from '+id+'. Pass it to start in criteria to check it again');
  interrupt(rounds.at(-1));
  // Nothing was checked in it, for example because the new build still had to be installed.
  if(rounds.at(-1)?.interrupted && !rounds.at(-1).steps.length) rounds.pop();
  const prior=rounds.at(-1);
  let app, appError;
  if(check.app) {try {app=probe(check.device,check.app);} catch(e) {appError=e.message.trim();}}
  const revision=revisionOf(root);
  // Checking again without a new build looks at the old app. Web or server fixes leave it the same, so this only informs.
  const unchanged=[
    ...(revision && prior?.revision===revision ? ['code'] : []),
    ...(app && prior?.device===check.device && prior.app?.installed===app.installed ? ['app'] : [])];
  const route=rounds.findLast(r=>r.route && r.expect===expect)?.route, file=route && resolve(root,'.flow',route);
  const dir=join(folder(root),id,criterionId+'-'+(rounds.length+1));
  fs.mkdirSync(dir,{recursive:true});
  rounds.push({result:'checking',expect,revision,build:check.build,app,device:check.device,unchanged,steps:[],started:now()});
  save(root,check);
  publish(root,revision);
  return {round:rounds.length,dir:resolve(dir),expect,app,appError,unchanged,route:file && fs.existsSync(file) ? file : undefined};
}
export function record(root,id,criterionId,data) {
  const {check,criterion}=find(root,id,criterionId);
  const round=criterion.rounds.at(-1), dir=join(folder(root),id,criterionId+'-'+criterion.rounds.length);
  need(round && (round.result==='checking' || round.interrupted),'Run begin for a new round of '+criterionId+' first');
  need(['pass','fail','unverified'].includes(data?.result),'result is pass, fail or unverified');
  need(data.result==='unverified' ? string(data.reason) : string(data.actual),data.result==='unverified' ? 'Give the reason it stays unverified' : 'Describe the observed outcome in actual');
  const steps=(data.shots??[]).map(({label,file})=>{
    const inside=relative(resolve(dir),resolve(root,file));
    need(string(label) && inside && !inside.startsWith('..') && !isAbsolute(inside) && fs.existsSync(resolve(root,file)),'Save each capture under '+dir+' and give it a label');
    return {label,shot:fromPage(root,resolve(root,file))};
  });
  need(data.result!=='pass' || !round.stop || steps.length,'The last replay stopped. Add the captures that show the pass');
  need(data.result!=='pass' || steps.length || round.steps.some(step=>step.shot) || string(data.noCapture),'Add the captures that show the pass, or tell in noCapture why there are none');
  if(steps.length) {
    round.steps=steps;
    round.method='manual';
    delete round.stop;
    if(data.result==='fail') round.stop={step:steps.length,label:steps.at(-1).label};
  }
  delete round.interrupted;
  Object.assign(round,{result:data.result,actual:data.actual,reason:data.reason,noCapture:data.noCapture,fix:data.fix,notes:data.notes,running:false,ended:now()});
  save(root,check);
  publish(root,revisionOf(root));
  return {id,criterion:criterionId,round:criterion.rounds.length,result:data.result};
}
// Finds a check again from another conversation. Newest first.
export function list(root) {
  const source=revisionOf(root);
  return all(root).slice(0,5).map(check=>judged(check,source)).map(({id,title,run,app,device,updated,criteria})=>({id,title,run,app,device,updated,
    criteria:criteria.map(({id,expect,state,outdated,rounds})=>{
      const {actual,reason,fix}=rounds.at(-1)??{};
      return {id,expect,state,outdated,rounds:rounds.length,actual,reason,fix};
    })}));
}
// Shows a replay on the page when its evidence directory belongs to a round. The verdict stays with record.
export function follow(out) {
  const match=/^(.+)[\\/]\.flow[\\/]\.qa[\\/]([\w-]+)[\\/]([\w-]+)-(\d+)$/.exec(resolve(out));
  if(!match) return undefined;
  const [,root,id,criterionId,number]=match;
  const open=()=>{
    const {check,criterion}=find(root,id,criterionId), round=criterion.rounds[number-1];
    need(round?.result==='checking' && +number===criterion.rounds.length,'Run begin for a new round of '+criterionId+' first');
    return {check,round};
  };
  open();
  return (dir,run,running)=>{
    const {check,round}=open(), log=join(dir,'replay.log');
    Object.assign(round,{method:run.mode,running,route:fromPage(root,join(dir,'route.ad')),
      steps:run.steps.map(step=>({...step,shot:step.shot && fromPage(root,join(dir,step.shot))})),
      stop:run.stopped && {step:run.stopped,label:run.steps[run.stopped-1].label},
      log:fs.existsSync(log) ? fs.readFileSync(log,'utf8').slice(0,3000) : undefined});
    save(root,check);
    publish(root,round.revision);
  };
}

if(process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [command,...args]=process.argv.slice(2), root=process.cwd();
    const json=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    let result;
    if(command==='list' && !args.length) result=list(root);
    else if(command==='start' && args.length===1) result=start(root,json(args[0]));
    else if(command==='begin' && args.length===2) result=begin(root,...args);
    else if(command==='record' && args.length===3) result=record(root,args[0],args[1],json(args[2]));
    else throw Error('qa.mjs list | start CHECK.json | begin CHECK_ID CRITERION_ID | record CHECK_ID CRITERION_ID RESULT.json');
    console.log(JSON.stringify(result,null,2));
  } catch(e) {console.error(e.message);process.exitCode=1;}
}
