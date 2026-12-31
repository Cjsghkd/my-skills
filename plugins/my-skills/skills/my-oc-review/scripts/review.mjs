import * as fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { branchOf, context, outsideBuild, snapshot } from '../../my-oc-plan/scripts/flow.mjs';

// Standalone reviews. The script decides what comes next and counts verdicts, so no step or finding is dropped.
//   .flow/.review/review-1.json            every round: reviewers, findings and verdicts
//   .flow/.review/review-1/round-1.patch   what that round looks at
//   .flow/.review/objects                  reviewed sources, to compare with later fixes
export const focuses={basic:['requirements','risks'],precise:['requirements','failures','lifecycle','security']};
const severities=['high','medium','low'];
const fields=['title','where','condition','cause','impact','fix'];
const perRefuter=8, preciseLines=400;
const sensitive=new Set(['auth','login','logout','signin','signup','oauth','password','credential','credentials','payment','payments','pay','billing',
  'purchase','purchases','checkout','refund','security','crypto','encryption','database','db','dao','migration','migrations','datastore','storage','preferences','keychain']);

const need=(ok,message)=>{if(!ok) throw Error(message);};
const string=x=>typeof x==='string' && x.trim().length>0;
const now=()=>new Date().toISOString();
const folder=root=>join(root,'.flow','.review');
const store=root=>join(folder(root),'objects');

function load(root,id) {
  need(/^review-\d+$/.test(id??''),'Invalid review ID');
  const file=join(folder(root),id+'.json');
  need(fs.existsSync(file),'Unknown review '+id);
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function save(root,review) {
  review.updated=now();
  const file=join(folder(root),review.id+'.json'), tmp=file+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(review,null,2));
  fs.renameSync(tmp,file);
}
function git(root,args,options={}) {
  return execFileSync('git',['--no-pager','-C',root,'-c','core.quotepath=false',...args],
    {encoding:'utf8',maxBuffer:128*1024*1024,stdio:['pipe','pipe','pipe'],...options});
}
function commit(root,name) {
  try {return git(root,['rev-parse','--verify','--quiet',name+'^{commit}']).trim();} catch {return undefined;}
}
function difference(root,from,to) {
  return git(root,['diff','--no-ext-diff','--no-textconv',from,to,'--','.',...outsideBuild.map(path=>path.startsWith(':(glob)') ? ':(exclude,glob)'+path.slice(7) : ':(exclude)'+path)],
    {env:{...process.env,GIT_OBJECT_DIRECTORY:store(root)}});
}

// What to review when the user named nothing: local edits first, then the branch.
function changes(root,tree,base) {
  if(base) {
    need(commit(root,base),'Unknown base '+base);
    return {target:'base',base,text:difference(root,commit(root,base),tree)};
  }
  const head=commit(root,'HEAD')??git(root,['hash-object','-t','tree','--stdin'],{input:''}).trim();
  const local=difference(root,head,tree);
  if(local) return {target:'local',base:'HEAD',text:local};
  for(const name of ['origin/HEAD','origin/main','origin/master','main','master']) {
    const main=commit(root,name);
    if(!main || main===head) continue;
    const text=difference(root,git(root,['merge-base',main,head]).trim(),tree);
    if(text) return {target:'branch',base:name,text};
  }
  return {target:'local',text:''};
}
// Changed files, with added and removed lines counted in code only.
function measure(patch) {
  const files=[];let lines=0, counted=false;
  for(const line of patch.split('\n')) {
    if(line.startsWith('diff --git ')) {
      const file=line.slice(line.lastIndexOf(' b/')+3);
      files.push(file);
      counted=!/\.(md|txt|json|lock|svg)$|(^|\/)[^/]*lock\.\w+$/i.test(file);
    } else if(counted && /^[+-]/.test(line) && !/^(\+\+\+|---) /.test(line)) lines++;
  }
  return {files,lines};
}
function recommend(files,lines) {
  const file=files.find(path=>path.replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().split(/[^a-z0-9]+/).some(word=>sensitive.has(word)));
  if(file) return {mode:'precise',why:'로그인·결제·저장 관련 파일: '+file};
  if(lines>=preciseLines) return {mode:'precise',why:'코드 '+lines+'줄 변경'};
  return {mode:'basic',why:'코드 '+lines+'줄 변경'};
}

export function start(root,input={}) {
  need(input.mode===undefined || focuses[input.mode],'Unknown mode '+input.mode);
  const ignore=join(root,'.flow','.gitignore');
  const tree=()=>{
    fs.mkdirSync(folder(root),{recursive:true});
    if(!fs.existsSync(ignore)) fs.writeFileSync(ignore,'*\n',{flag:'wx'});
    return snapshot(root,store(root));
  };
  let review, revision, found, previous;
  if(input.continue) {
    review=load(root,input.continue);
    const last=review.rounds.at(-1);
    need(next(last).step==='report',review.id+' is not finished. Follow its status first');
    revision=tree();
    need(revision!==last.revision,'The source has not changed since '+review.id);
    found={text:difference(root,last.revision,revision)};
    previous=last.findings.filter(f=>['adopted','unverified'].includes(outcome(last,f)));
  } else {
    need([input.run,input.base,input.patch,input.design].filter(Boolean).length<2,'Give one of run, base, patch or design');
    revision=tree();
    if(input.run) {
      const run=context(root,input.run,'code-review');
      const {memo,criteria,unmet,verification,changed,diff}=run;
      need(diff,'Run '+input.run+' has no recorded diff. Give base instead');
      found={target:'run',run:input.run,memo,criteria,unmet,verification,changedSinceRun:changed,text:fs.readFileSync(diff,'utf8')};
    } else if(input.patch || input.design) found={target:input.design ? 'design' : 'patch',text:fs.readFileSync(resolve(root,input.patch??input.design),'utf8')};
    else found=changes(root,revision,input.base);
    need(found.text.trim(),'Nothing to review. Name a base, a patch or a design');
    const {text,...about}=found, count=fs.readdirSync(folder(root)).filter(name=>/^review-\d+\.json$/.test(name)).length;
    review={id:'review-'+(count+1),branch:branchOf(root),created:now(),...about,memo:about.memo??input.memo,rounds:[]};
    previous=[];
  }
  const {files,lines}=review.target==='design' ? {files:[],lines:0} : measure(found.text);
  const number=review.rounds.length+1;
  const dir=join(folder(root),review.id);
  fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(join(dir,'round-'+number+'.patch'),found.text,{flag:'wx'});
  review.rounds.push({started:now(),revision,mode:input.mode,recommended:recommend(files,lines),files,lines,previous,findings:[],resolved:[],verdicts:[],searched:[]});
  save(root,review);
  return view(root,review);
}

// The user picks the mode of every round.
export function pick(root,id,mode) {
  const review=load(root,id), round=review.rounds.at(-1);
  need(focuses[mode],'Give a mode: '+Object.keys(focuses).join(' or '));
  need(!round.mode,id+' already runs in '+round.mode+' mode');
  need(snapshot(root)===round.revision,'The source changed since the review started. Start a new one');
  round.mode=mode;
  save(root,review);
  return view(root,review);
}

// A low finding gets one refuter with both questions. The others get one refuter per question.
const lensesOf=finding=>finding.severity==='low' ? ['both'] : ['reproduce','defense'];
function outcome(round,finding) {
  const given=round.verdicts.filter(v=>v.id===finding.id), judge=given.find(v=>v.lens==='arbiter');
  if(!lensesOf(finding).every(lens=>given.some(v=>v.lens===lens))) return 'waiting';
  const verdicts=judge ? [judge] : given, rejects=verdicts.filter(v=>v.verdict==='reject');
  if(verdicts.some(v=>v.verdict==='unknown')) return 'unverified';
  if(!rejects.length) return 'adopted';
  // It does happen, and the memo asked for it: the user decides, not an arbiter.
  if(rejects.every(v=>v.asked)) return 'decide';
  return rejects.length===verdicts.length ? 'rejected' : 'split';
}
function next(round,target) {
  if(!round.mode) return {step:'mode',options:Object.keys(focuses)};
  if(!round.reviewers) return {step:'review',open:focuses[round.mode].map(focus=>({role:target==='design' ? 'plan_review' : 'code_review',focus}))};
  const of=state=>round.findings.filter(f=>outcome(round,f)===state);
  const waiting=of('waiting');
  if(waiting.length) {
    const open=[];
    for(const own of [['reproduce','both'],['defense']]) {
      const judge=waiting.flatMap(f=>lensesOf(f).filter(lens=>own.includes(lens) && !round.verdicts.some(v=>v.id===f.id && v.lens===lens)).map(lens=>({id:f.id,lens})));
      for(let i=0;i<judge.length;i+=perRefuter) open.push({role:'refute',judge:judge.slice(i,i+perRefuter)});
    }
    return {step:'refute',open};
  }
  const split=of('split');
  if(split.length) return {step:'arbiter',open:split.map(f=>({role:'arbiter',judge:[{id:f.id,lens:'arbiter'}]}))};
  const copied=of('adopted').filter(f=>f.spread && !round.searched.includes(f.id)).map(f=>f.id);
  return copied.length ? {step:'duplicates',ids:copied,open:[{role:'code_review'}]} : {step:'report'};
}

function complete(finding) {
  for(const field of fields) need(string(finding[field]),(finding.id??finding.title??'A finding')+' needs '+field);
  need(severities.includes(finding.severity),finding.title+' needs severity '+severities.join(', '));
  return finding;
}
const newId=review=>{let last=Math.max(0,...review.rounds.flatMap(r=>r.findings).map(f=>+f.id.slice(1)));return ()=>'R'+ ++last;};
const own=({id,from,severity,title,where,condition,cause,impact,fix,spread,of})=>({id,from,severity,title,where,condition,cause,impact,fix,spread:Boolean(spread),of});

function recordReviews(review,round,{reviewers=[],findings=[],resolved=[]}) {
  const wanted=focuses[round.mode], sessions=reviewers.map(r=>r.session).filter(Boolean);
  for(const focus of wanted) need(reviewers.filter(r=>r.focus===focus).length===1,'Give one reviewer for '+focus);
  need(reviewers.length===wanted.length,'Unknown reviewer focus');
  need(sessions.length && new Set(sessions).size===sessions.length,'Each reviewer needs its own session');
  const reported=[];
  for(const {focus,session,count,reason} of reviewers) {
    if(!session) {need(string(reason),'Give a session or a reason for '+focus);continue;}
    need(Number.isInteger(count) && count>=0,'Give the count of findings from '+focus);
    for(let i=1;i<=count;i++) reported.push(focus+'#'+i);
  }
  const from=findings.flatMap(f=>f.from??[]), known=new Map(round.previous.map(f=>[f.id,f])), create=newId(review);
  for(const name of reported) need(from.filter(x=>x===name).length===1,'Put '+name+' in the from of exactly one finding');
  for(const name of from) need(reported.includes(name),'No reviewer reported '+name);
  const kept=findings.map(f=>{
    need(f.id===undefined || known.has(f.id),'Unknown earlier finding '+f.id);
    need(f.id || f.from?.length,'A new finding needs from');
    return own(complete({...known.get(f.id),...f}));
  });
  for(const id of known.keys()) need(kept.filter(f=>f.id===id).length+resolved.filter(r=>r.id===id).length===1,'Say once whether '+id+' is resolved or still a finding');
  for(const r of resolved) need(known.has(r.id) && string(r.evidence),'A resolved finding needs an earlier id and evidence');
  for(const f of kept) f.id??=create();
  Object.assign(round,{reviewers:reviewers.map(({focus,session,count,reason})=>({focus,session,count,reason})),findings:kept,
    resolved:resolved.map(r=>({...known.get(r.id),evidence:r.evidence}))});
}
function recordVerdicts(review,round,{judges=[]}) {
  need(judges.length,'Give judges');
  const reviewers=[...round.reviewers.map(r=>r.session),...(round.searchers??[])].filter(Boolean);
  const wanted=next(round).open.flatMap(x=>x.judge);
  for(const {session,verdicts=[]} of judges) {
    need(verdicts.length,'Each judge needs verdicts');
    need(session || verdicts.every(v=>v.verdict==='unknown'),'Only an unknown verdict may lack a session');
    need(!reviewers.includes(session),session+' reviewed this change. Use an independent session');
    for(const {id,lens,verdict,reason,where,asked} of verdicts) {
      need(wanted.some(w=>w.id===id && w.lens===lens) && !round.verdicts.some(v=>v.id===id && v.lens===lens),'No '+lens+' verdict is open: '+id+' '+lens);
      need(!session || !round.verdicts.some(v=>v.id===id && v.session===session),session+' already judged '+id+'. Use an independent session');
      need(['accept','reject','unknown'].includes(verdict),'Unknown verdict '+verdict);
      need(string(reason) && (verdict==='unknown' || string(where)),id+' '+lens+' needs reason and where');
      need(!asked || (verdict==='reject' && review.memo),'asked goes with a reject and needs a memo that asked for it');
      round.verdicts.push({id,lens,session,verdict,reason,where,asked:asked || undefined});
    }
  }
}
function recordDuplicates(review,round,{session,findings=[]}) {
  const {ids}=next(round), create=newId(review);
  need(string(session),'Give the session that searched');
  const added=findings.map(f=>{
    need(ids.includes(f.of),'Set of to one of '+ids.join(', '));
    return own(complete({...f,id:undefined,from:[],spread:false}));
  });
  for(const f of added) f.id=create();
  round.findings.push(...added);
  round.searched.push(...ids);
  (round.searchers??=[]).push(session);
}
export function record(root,id,stage,input) {
  const review=load(root,id), round=review.rounds.at(-1), {step}=next(round);
  const stages={review:['reviews',recordReviews],refute:['verdicts',recordVerdicts],arbiter:['verdicts',recordVerdicts],duplicates:['duplicates',recordDuplicates]};
  need(step!=='mode','Ask the user for the mode of '+id+' first');
  need(stages[step],id+' is finished. Report it');
  need(stage===stages[step][0],'Record '+stages[step][0]+' next');
  need(snapshot(root)===round.revision,'The source changed during the review. Start a new one');
  stages[step][1](review,round,input);
  if(next(round).step==='report') round.ended=now();
  save(root,review);
  return view(root,review);
}

function view(root,review) {
  const {rounds,...about}=review, round=rounds.at(-1), step=next(round,review.target);
  const listed=state=>round.findings.filter(f=>outcome(round,f)===state)
    .map(f=>({...f,verdicts:round.verdicts.filter(v=>v.id===f.id).map(({id,...v})=>v)}))
    .sort((a,b)=>severities.indexOf(a.severity)-severities.indexOf(b.severity));
  const missing=(round.reviewers??[]).filter(r=>!r.session).map(r=>r.focus);
  const sessions=lens=>new Set(round.verdicts.filter(v=>v.session && (v.lens==='arbiter')===lens).map(v=>v.session)).size;
  return {...about,round:rounds.length,mode:round.mode,recommended:round.recommended,files:round.files,lines:round.lines,
    patch:join(folder(root),review.id,'round-'+rounds.length+'.patch'),previous:round.previous,next:step,
    complete:step.step==='report' && !missing.length && round.verdicts.every(v=>v.session),missing,
    waiting:[...listed('waiting'),...listed('split')],adopted:listed('adopted'),decide:listed('decide'),unverified:listed('unverified'),rejected:listed('rejected'),resolved:round.resolved,
    sessions:{reviewers:(round.reviewers??[]).filter(r=>r.session).length,refuters:sessions(false),arbiters:sessions(true)}};
}
export const status=(root,id)=>view(root,load(root,id));

// Reviews of the current branch, latest first.
export function list(root) {
  if(!fs.existsSync(folder(root))) return [];
  const branch=branchOf(root), revision=snapshot(root);
  return fs.readdirSync(folder(root)).filter(name=>/^review-\d+\.json$/.test(name)).map(name=>load(root,name.slice(0,-5)))
    .filter(review=>review.branch===branch).sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,5)
    .map(review=>{
      const {id,round,target,run,updated,complete,next,adopted,unverified}=view(root,review);
      return {id,round,target,run,updated,next:next.step,complete,changed:review.rounds.at(-1).revision!==revision,open:[...adopted,...unverified].map(f=>f.id)};
    });
}

if(process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [command,...args]=process.argv.slice(2), root=process.cwd();
    const json=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
    let result;
    if(command==='list' && !args.length) result=list(root);
    else if(command==='start' && args.length<2) result=start(root,args.length ? json(args[0]) : {});
    else if(command==='mode' && args.length===2) result=pick(root,...args);
    else if(command==='record' && args.length===3) result=record(root,args[0],args[1],json(args[2]));
    else if(command==='status' && args.length===1) result=status(root,args[0]);
    else throw Error('review.mjs list | start [INPUT.json] | mode ID basic|precise | record ID reviews|verdicts|duplicates RESULT.json | status ID');
    console.log(JSON.stringify(result,null,2));
  } catch(e) {console.error(e.message);process.exitCode=1;}
}
