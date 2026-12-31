import * as fs from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { render } from './report.mjs';

export const stages = ['survey','criteria','design-a','design-b','plan','plan-a','plan-b','plan-judge','implementation','verify','code-a','code-b','code-judge','device','finish'];
const safeId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const need = (ok, msg) => { if (!ok) throw Error(msg); };
const string = x => typeof x === 'string' && x.trim().length > 0;
const rows = (xs, validate) => Array.isArray(xs) && xs.every(validate);
const unique = xs => new Set(xs).size === xs.length;

// Route publication changes verification recipes, not the build under review.
export const outsideBuild = ['.flow', ':(glob)docs/flows/*/*.ad', ':(glob)docs/flows/*/*.android.json', ':(glob)docs/flows/*/*.flow.md'];

// The Git tree of the working files. Staging or committing the same content keeps it.
// A temporary index and object directory leave the user's repository untouched.
// Pass store to keep the objects, so two trees can be compared later.
export function snapshot(root,store) {
  const tmp=fs.mkdtempSync(join(tmpdir(),'my-oc-revision-'));
  const env={...process.env};
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.safecrlf=false',...args],{env,encoding:'utf8',maxBuffer:128*1024*1024,stdio:['ignore','pipe','pipe']});
  try {
    const [prefix,...paths]=git('rev-parse','--show-prefix','--git-path','index','--git-path','objects').split('\n');
    need(!prefix,'Run from the target Git root.');
    const [index,objects]=paths.map(path=>resolve(root,path));
    store??=join(tmp,'objects');
    fs.mkdirSync(join(store,'info'),{recursive:true});
    fs.writeFileSync(join(store,'info','alternates'),objects.replaceAll('\\','/')+'\n');
    // Copying the index keeps its stat cache, so Git reads only changed files. Git compares cached
    // times with the index time to catch edits made within the same second, so keep that too.
    if(fs.existsSync(index)) {
      const time=Math.floor(fs.statSync(index).mtimeMs/1000);
      fs.copyFileSync(index,join(tmp,'index'));
      fs.utimesSync(join(tmp,'index'),time,time);
    }
    Object.assign(env,{GIT_INDEX_FILE:join(tmp,'index'),GIT_OBJECT_DIRECTORY:store});
    git('add','-A');
    git('rm','-r','-f','-q','--cached','--ignore-unmatch','--',...outsideBuild);
    const dirty=git('diff-files','--ignore-submodules=none').split('\n').find(line=>line.startsWith(':160000'));
    need(!dirty,'Commit or isolate dirty submodule '+dirty?.split('\t')[1]+' before validation.');
    return git('write-tree','--missing-ok').trim();
  } finally {fs.rmSync(tmp,{recursive:true,force:true});}
}
// Runs without a version field recorded this HEAD-based hash.
function legacySnapshot(root) {
  const git = (...args) => execFileSync('git', ['-C',root,...args], {maxBuffer:128*1024*1024, stdio:['ignore','pipe','pipe']});
  need(!git('rev-parse','--show-prefix').toString().trim(), 'Run from the target Git root.');
  const parts = ['--','.',':(exclude).flow',':(exclude).flow/**',
    ':(exclude,glob)docs/flows/*/*.ad', ':(exclude,glob)docs/flows/*/*.android.json', ':(exclude,glob)docs/flows/*/*.flow.md'];
  // HEAD covers clean tracked files. Read bytes only for changed or untracked paths.
  const hash = createHash('sha256');
  try { hash.update(git('rev-parse','--verify','--quiet','HEAD^{tree}')); }
  catch (error) { if(error.status!==1) throw error; hash.update('unborn'); }
  const entries = git('--no-optional-locks','status','--porcelain=v1','-z','--no-renames','--untracked-files=all','--ignore-submodules=none',...parts).toString().split('\0').filter(Boolean);
  const buffer=Buffer.allocUnsafe(64*1024);
  for (const entry of entries.sort()) {
    const p=entry.slice(3), full=join(root,p);
    const st=fs.lstatSync(full,{throwIfNoEntry:false});
    hash.update(entry+'\0');
    if (!st) hash.update('deleted');
    else if (st.isSymbolicLink()) hash.update('link:'+fs.readlinkSync(full));
    else if (st.isFile()) {
      const file=fs.openSync(full,'r'), contents=createHash('sha256');
      try { let n; while((n=fs.readSync(file,buffer))>0) contents.update(buffer.subarray(0,n)); }
      finally { fs.closeSync(file); }
      hash.update(String(st.mode & 0o111)).update(contents.digest());
    }
    else if (st.isDirectory()) {
      hash.update(execFileSync('git',['-C',full,'rev-parse','HEAD']));
      need(!execFileSync('git',['-C',full,'status','--porcelain']).length, 'Commit or isolate dirty submodule '+p+' before validation.');
    }
    hash.update('\0');
  }
  return hash.digest('hex');
}
const revisionOf=(root,meta)=>meta.version ? snapshot(root) : legacySnapshot(root);
// Simple runs end after verify. Legacy ones continue through review and device checks.
export const stopsAtVerify=meta=>meta.mode==='simple' && Boolean(meta.version);
export const branchOf=root=>execFileSync('git',['-C',root,'branch','--show-current'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
export function directory(root,id) {
  need(safeId.test(id) && typeof id === 'string','Invalid run ID');
  return join(root,'.flow',id);
}
export function init(root,id,memo,host,mode='plan') {
  if (host !== undefined) need(['codex', 'claude'].includes(host), 'Unknown workflow host');
  need(['plan','simple'].includes(mode),'Unknown workflow mode');
  need(string(memo),'Empty memo');
  const before = snapshot(root);
  const dir = directory(root,id);
  fs.mkdirSync(join(root,'.flow'),{recursive:true});
  const ignore = join(root,'.flow','.gitignore');
  if (!fs.existsSync(ignore)) fs.writeFileSync(ignore,'*\n',{flag:'wx'});
  fs.mkdirSync(dir); // Refuse to replace an existing run.
  for (const name of ['events','inputs','evidence']) fs.mkdirSync(join(dir,name));
  fs.writeFileSync(join(dir,'memo.json'),JSON.stringify({version:2,id,memo,host,mode,branch:branchOf(root),started:new Date().toISOString(),before},null,2),{flag:'wx'});
  return dir;
}
export function review(state,group) {
  const a=state[group+'-a']?.votes, b=state[group+'-b']?.votes;
  if (!a || !b) return {ready:false, issues:[], pending:['second independent review']};
  const ids = [...new Set([...a,...b].map(v=>v.id))].sort();
  const issues = ids.map(id=>{
    const left=a.find(v=>v.id===id),right=b.find(v=>v.id===id);
    let verdict='peer-check';
    if(left && right) {
      verdict=left.vote===right.vote ? left.vote : [left.vote,right.vote].includes('unknown') ? 'unknown' : 'split';
      if(verdict==='split') verdict=state[group+'-judge']?.decisions.find(v=>v.id===id)?.vote ?? 'split';
    }
    return {id,verdict,left,right};
  });
  return {ready:issues.every(i=>i.verdict==='reject'),issues,pending:issues.filter(i=>i.verdict!=='reject').map(i=>i.id+': '+i.verdict)};
}
function fold(events) {
  const state={};
  for (const e of events) {
    if (['criteria','plan','implementation','verify'].includes(e.stage) || (e.stage.startsWith('plan-') && e.stage!=='plan-judge')) {
      let start=stages.indexOf(e.stage)+1;
      if(e.stage==='plan-a'||e.stage==='plan-b') start=stages.indexOf('plan-judge');
      for(const k of stages.slice(start)) delete state[k];
    }
    if(e.stage==='code-a'||e.stage==='code-b') {delete state['code-judge'];delete state.finish;}
    if(e.stage==='device'||e.stage==='code-judge') delete state.finish;
    state[e.stage]=e.data;
  }
  return state;
}
export function read(root,id) {
  const dir=directory(root,id);
  const meta=JSON.parse(fs.readFileSync(join(dir,'memo.json'),'utf8'));
  meta.mode ??= 'plan';
  const files=fs.readdirSync(join(dir,'events')).filter(x=>/^\d{6}\.json$/.test(x)).sort();
  const events=files.map(x=>JSON.parse(fs.readFileSync(join(dir,'events',x),'utf8')));
  return {dir,meta,events,state:fold(events)};
}
export function verificationScope(run) {
  return run.meta.mode==='simple' ? run.state.criteria : run.state.plan;
}
// my-oc-qa keeps its own results. Its latest round of a criterion counts, and only for the source it ran on.
function passedInQa(run,revision) {
  const base=join(dirname(run.dir),'.qa'), latest=new Map();
  if(!fs.existsSync(base)) return [];
  for(const name of fs.readdirSync(base).filter(x=>x.endsWith('.json'))) {
    const check=JSON.parse(fs.readFileSync(join(base,name),'utf8'));
    if(check.run!==run.meta.id) continue;
    for(const {id,rounds} of check.criteria) {
      const round=rounds.at(-1);
      if(round && run.state.criteria.items.some(c=>c.id===id && c.expect===round.expect) && !(latest.get(id)?.started>round.started)) latest.set(id,round);
    }
  }
  return [...latest].filter(([,round])=>round.result==='pass' && round.revision===revision).map(([id])=>id);
}
export function pendingUi(run,revision) {
  const checks=[...(run.state.verify?.checks??[]),...(run.state.device?.checks??[])], ui=verificationScope(run)?.ui??[];
  const passed=ui.length ? passedInQa(run,revision) : [];
  return ui.filter(id=>!passed.includes(id) && !checks.some(c=>c.id===id && c.result==='pass'));
}
// Criteria outside the device checks that verification did not pass.
function unmet({state}) {
  return state.criteria.items.map(c=>c.id).filter(id=>!state.criteria.ui.includes(id) && !state.verify.checks.some(c=>c.id===id && c.result==='pass'));
}
function validChecks(cs,ids,pendingUI=[]) {
  return rows(cs,c=>c && ids.includes(c.id) && (['pass','fail','unverified'].includes(c.result) || (c.result==='device-pending' && pendingUI.includes(c.id))) && string(c.evidence)) && unique(cs.map(c=>c.id));
}
function eligible({meta,state},ui) {
  const {verify,device,criteria}=state, untilVerify=stopsAtVerify(meta);
  if(!verify?.buildPassed || !(untilVerify || review(state,'code').ready)) return false;
  const all=[...verify.checks.filter(c=>c.result!=='device-pending'),...(device?.checks??[])];
  const required=untilVerify ? criteria.items.filter(c=>!ui.includes(c.id)) : criteria.items;
  return required.every(c=>all.some(x=>x.id===c.id && x.result==='pass')) &&
    all.every(x=>x.result==='pass') &&
    (untilVerify || ui.every(id=>device?.checks.some(x=>x.id===id && x.result==='pass')));
}
function requireVerification(state,revision) {
  const verify=state.verify;
  need(verify,'Requires verify');
  need(verify.buildPassed && !verify.checks.some(x=>x.result==='fail') && verify.revision===revision,
    'Verify a successful build and checks for this revision first');
}
export function context(root,id,step) {
  need(['plan-review','verify','code-review','device'].includes(step),'Unknown context step');
  const {dir,meta,state}=read(root,id);
  const scope=verificationScope({meta,state});
  if(step==='plan-review') need(meta.mode==='plan','Plan review is unavailable in simple mode');
  need(scope,'Record the plan or simple criteria first');
  const revision=revisionOf(root,meta);
  // A verified simple run stays readable after later edits, finished or not; its results are not recorded back.
  const standalone=stopsAtVerify(meta) && step!=='verify';
  if(step==='verify') need(state.implementation?.revision===revision,'Record the current implementation first');
  if(standalone) need(state.verify && (step==='code-review' || state.verify.buildPassed),'Verify a successful build first');
  else if(step!=='plan-review' && step!=='verify') requireVerification(state,revision);
  if(step==='device') need(scope.ui.length,'No device checks planned');
  const diff=state.implementation?.diff;
  return {
    id, step, host:meta.host??'codex', mode:meta.mode, root:resolve(root),
    memo:meta.memo, criteria:state.criteria.items, ui:scope.ui,
    plan:state.plan?.summary, planKey:scope.planKey, revision,
    implementation:step==='plan-review' ? undefined : state.implementation?.summary,
    diff:step!=='plan-review' && diff ? join(dir,diff) : undefined,
    changed:standalone ? state.verify.revision!==revision : undefined,
    unmet:standalone ? unmet({state}) : undefined,
    verification:step==='device' || standalone ? state.verify.summary : undefined,
    evidenceDir:step==='verify' || (step==='device' && !standalone) ? join(dir,'evidence') : undefined,
    // Only the coordinator uses previous votes to resume the same reviewers.
    reviews:standalone ? undefined : step==='plan-review' ? [state['plan-a']??null,state['plan-b']??null] :
      step==='code-review' ? [state['code-a']??null,state['code-b']??null] : undefined
  };
}
function validate(run,stage,d,revision) {
  const t=run.state;
  need(stages.includes(stage) && d && string(d.summary),'Unknown stage or empty summary');
  const simple=run.meta.mode==='simple';
  if (simple) need(stage==='criteria' || stages.indexOf(stage)>=stages.indexOf('implementation'),'Stage unavailable in simple mode: '+stage);
  if (stopsAtVerify(run.meta)) need(['criteria','implementation','verify','finish'].includes(stage),'Simple mode ends after verify. Use my-oc-review or my-oc-qa separately.');
  const has=(...keys)=>need(keys.every(k=>t[k]),'Requires '+keys.join(', '));
  const ids=t.criteria?.items.map(c=>c.id)??[];
  const scope=verificationScope(run);
  if (stages.indexOf(stage)>stages.indexOf('plan')) need(scope && d.planKey===scope.planKey,'Plan revision or criteria changed; obtain fresh results for status.planKey.');
  // Existing plan review inputs may omit these fields. Context-based reviews supply both.
  const planReview=['plan-a','plan-b','plan-judge'].includes(stage);
  const boundPlanReview=planReview && (d.planKey!==undefined || d.basedOn!==undefined);
  if(boundPlanReview) need(t.plan && d.planKey===t.plan.planKey,'Plan revision changed; obtain fresh results for the current plan.');
  if((planReview && d.basedOn!==undefined) || ['verify','code-a','code-b','code-judge','device','finish'].includes(stage)) need(d.basedOn===revision,'The inspected source revision differs. Run status and recheck changed inputs.');
  if(stage==='survey') need(!t.criteria,'Survey is frozen after criteria; put new facts in a revised plan or criteria.');
  const session=()=>need(string(d.session),'Provide the actual originating session identifier');
  if (d.usage) need(['input','cached','output'].every(k=>d.usage[k]===undefined || (Number.isSafeInteger(d.usage[k])&&d.usage[k]>=0)), 'Invalid token counts');
  if(stage==='criteria') {
    if (!simple) has('survey');
    need(rows(d.items,c=>c && typeof c.id==='string' && safeId.test(c.id) && string(c.expect)) && d.items.length && unique(d.items.map(c=>c.id)),'Provide unique acceptance criteria');
  }
  if(stage.startsWith('design-')) {has('criteria');session();need(!t.plan,'Design pair is frozen; record updated criteria to reopen design');}
  if(stage==='plan') has('design-a','design-b');
  if(stage==='plan' || (simple && stage==='criteria')) {
    const criterionIds=stage==='criteria' ? d.items.map(c=>c.id) : ids;
    need(rows(d.ui,id=>criterionIds.includes(id)) && unique(d.ui),'List UI criterion IDs');
  }
  const pair=/^(plan|code)-(a|b)$/.exec(stage);
  if(pair) {
    session();has(pair[1]==='plan'?'plan':'verify');
    need(rows(d.votes,v=>v && typeof v.id==='string' && safeId.test(v.id) && ['accept','reject','unknown'].includes(v.vote) && string(v.evidence)) && unique(d.votes.map(v=>v.id)),'Provide issue votes and evidence');
    if(t[stage]) need(t[stage].votes.every(v=>d.votes.some(n=>n.id===v.id)), 'Keep existing issue IDs during peer follow-up');
  }
  if(stage.endsWith('-judge')) {
    session();const group=stage.split('-')[0];
    const clean={...t};delete clean[stage];
    const split=review(clean,group).issues.filter(v=>v.verdict==='split').map(v=>v.id);
    need(split.length && rows(d.decisions,v=>v && split.includes(v.id) && ['accept','reject','unknown'].includes(v.vote) && string(v.evidence)) && unique(d.decisions.map(v=>v.id)) && d.decisions.length===split.length,'Decide only explicit disagreements and cite evidence');
  }
  if(stage==='implementation') {
    if (!simple) {
      has('plan-a','plan-b');need(review(t,'plan').ready,'Resolve plan review first');
    }
    session();
    if (d.diff !== undefined) need(typeof d.diff==='string' && /^evidence\/[\w./-]+$/.test(d.diff) && !d.diff.split('/').includes('..'),'Invalid local diff path');
  }
  if(stage==='verify') {
    has('implementation');need(t.implementation.revision===revision,'Source changed; record the implementation/fix first');
    need(typeof d.buildPassed==='boolean' && validChecks(d.checks,ids,scope.ui) && ids.every(id=>scope.ui.includes(id) || d.checks.some(c=>c.id===id)),'Provide build and all non-UI check results');
  }
  if(['code-a','code-b','code-judge','device','finish'].includes(stage)) {
    requireVerification(t,revision);
  }
  if(stage==='device') {
    need(scope.ui.length && validChecks(d.checks,scope.ui) && scope.ui.every(id=>d.checks.some(c=>c.id===id)),'Account for each planned UI check, including unavailable devices');
  }
  if(stage==='finish') need(eligible(run,scope.ui),'Open issues, failed or unverified criteria remain. Deliver the incomplete report or recheck.');
  if(d.session && (pair || stage.startsWith('design-') || stage.endsWith('-judge') || stage==='implementation')) {
    const previous=run.events.filter(e=>e.data.session===d.session);
    need(previous.every(e=>e.stage===stage) && !(stage==='implementation' && previous.length),'Use an independent session for each role and a fresh one for each fix');
    if(t[stage] && pair) need(t[stage].session===d.session, 'Use the same reviewer for a peer follow-up');
  }
}
export function record(root,id,stage,data) {
  const run=read(root,id);
  const revision=revisionOf(root,run.meta);
  validate(run,stage,data,revision);
  const issueKey=stage==='plan' || (stage==='criteria' && run.meta.mode==='simple');
  const event={stage,at:new Date().toISOString(),data:{...data,revision,...(issueKey?{planKey:randomUUID()}:{})}};
  const base=join(run.dir,'events');
  const tmp=join(base,randomUUID()+'.tmp');
  fs.writeFileSync(tmp,JSON.stringify(event,null,2),{flag:'wx'});
  try {fs.linkSync(tmp,join(base,String(run.events.length+1).padStart(6,'0')+'.json'));} finally {fs.unlinkSync(tmp);}
  const next=read(root,id);
  render(next,revision);
  return stage;
}
export function status(root,id) {
  const run=read(root,id),rev=revisionOf(root,run.meta);
  const current=run.state.verify?.revision===rev;
  const scope=verificationScope(run);
  render(run,rev);
  return {id,host:run.meta.host,mode:run.meta.mode,stopsAt:stopsAtVerify(run.meta) ? 'verify' : undefined,planKey:scope?.planKey,done:Boolean(run.state.finish && current),revision:rev,verifiedRevision:run.state.verify?.revision,
    stages:Object.keys(run.state),planReview:run.meta.mode==='simple' ? null : review(run.state,'plan'),codeReview:stopsAtVerify(run.meta) ? null : review(run.state,'code'),
    criteria:run.state.criteria?.items,ui:scope?.ui,pendingUi:pendingUi(run,rev),report:join(run.dir,'report','index.html')};
}
// Finished runs and verified simple runs of the current branch, latest first. Standalone review and QA pick one to read.
export function list(root) {
  const base=join(root,'.flow');
  if(!fs.existsSync(base)) return [];
  const branch=branchOf(root), revision=snapshot(root);
  return fs.readdirSync(base).filter(id=>safeId.test(id) && fs.existsSync(join(base,id,'memo.json')))
    .map(id=>read(root,id)).filter(run=>run.meta.version && run.meta.branch===branch && (run.state.finish || stopsAtVerify(run.meta) && run.state.verify))
    .map(run=>({id:run.meta.id,mode:run.meta.mode,memo:run.meta.memo.trim().split('\n')[0],
      updated:run.events.at(-1).at,finished:run.state.finish ? run.events.findLast(e=>e.stage==='finish').at : null,
      changed:run.state.verify.revision!==revision,unmet:stopsAtVerify(run.meta) ? unmet(run) : [],pendingUi:pendingUi(run,revision)}))
    .sort((a,b)=>b.updated.localeCompare(a.updated));
}
if(process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [cmd,id,arg,file,mode]=process.argv.slice(2),root=process.cwd();
    let result;
    if(cmd==='init') result=init(root,id,fs.readFileSync(arg,'utf8').replace(/^\uFEFF/,''),file,mode);
    else if(cmd==='record') result=record(root,id,arg,JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')));
    else if(cmd==='context') result=context(root,id,arg);
    else if(cmd==='list') result=list(root);
    else if(cmd==='status'||cmd==='report') result=status(root,id);
    else throw Error('flow.mjs init ID MEMO_FILE [codex|claude] [plan|simple] | record ID STAGE JSON_FILE | context ID STEP | list | status ID | report ID');
    console.log(JSON.stringify(result,null,2));
  } catch(e) {console.error(e.message);process.exitCode=1;}
}
