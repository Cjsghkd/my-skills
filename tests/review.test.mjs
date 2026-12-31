import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {list,pick,record,start,status} from '../plugins/my-skills/skills/my-oc-review/scripts/review.mjs';
import * as flow from '../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs';

function project(t) {
  const dir=fs.mkdtempSync(join(tmpdir(),'my-skills-review-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',['-C',dir,'-c','user.name=Test','-c','user.email=test@example.com',...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
  const write=(name,text)=>{fs.mkdirSync(dirname(join(dir,name)),{recursive:true});fs.writeFileSync(join(dir,name),text);};
  git('init','-q','-b','main');write('app.txt','one\n');git('add','.');git('commit','-qm','start');
  return {dir,git,write};
}
// Starts a review and answers the mode question with the recommendation.
function open(dir,input) {
  const {id,recommended}=start(dir,input);
  return pick(dir,id,recommended.mode);
}
function changed(t,input) {
  const repo=project(t);repo.write('app.txt','two\n');
  return {...repo,review:open(repo.dir,input)};
}
const finding=(from,more={})=>({from:[from].flat(),severity:'high',title:'Title is lost',where:'app.txt:1',condition:'on reopen',cause:'not saved',impact:'the title disappears',fix:'save it',...more});
const focuses=review=>review.next.open.map(x=>x.focus);
function reviews(dir,review,findings=[],more={}) {
  const count=focus=>findings.flatMap(f=>f.from).filter(from=>from.startsWith(focus+'#')).length;
  return record(dir,review.id,'reviews',{reviewers:focuses(review).map(focus=>({focus,session:'review-'+focus,count:count(focus)})),findings,...more});
}
// Opens every session the script asks for and answers with say(id, lens).
let sessions=0;
function judge(dir,state,say=()=>'accept') {
  return record(dir,state.id,'verdicts',{judges:state.next.open.map(({judge})=>({session:'judge-'+ ++sessions,verdicts:judge.map(({id,lens})=>{
    const answer=say(id,lens);
    return {id,lens,reason:'read the code',where:'app.txt:1',...(typeof answer==='string' ? {verdict:answer} : answer)};
  })}))});
}
const ids=xs=>xs.map(x=>x.id);

test('a review takes local changes, then the branch, and leaves the repository alone',t=>{
  const {dir,git,write}=project(t);
  assert.throws(()=>start(dir),/Nothing to review/);
  write('app.txt','two\n');write('new.txt','new\n');write('docs/flows/a/b.ad','route\n');
  const before=git('count-objects'), first=open(dir);
  assert.equal(first.target,'local');assert.equal(first.mode,'basic');assert.deepEqual(first.files,['app.txt','new.txt']);
  assert.match(fs.readFileSync(first.patch,'utf8'),/\+two/);
  assert.deepEqual(focuses(first),['requirements','risks']);
  assert.equal(git('count-objects'),before);assert.doesNotMatch(git('status','--porcelain'),/flow\/|\.flow/);
  git('switch','-qc','work');git('add','.');git('commit','-qm','work');
  const second=open(dir);
  assert.equal(second.target,'branch');assert.deepEqual(second.files,['app.txt','new.txt']);assert.notEqual(second.id,first.id);
  assert.equal(start(dir,{base:'HEAD~1'}).target,'base');
});

test('every round asks for a mode and recommends one from the change',t=>{
  const {dir,write}=project(t), lines=n=>Array.from({length:n},(_,i)=>'line '+i).join('\n')+'\n';
  write('README.md',lines(500));
  const small=start(dir);
  assert.equal(small.next.step,'mode');assert.equal(small.mode,undefined);assert.equal(small.complete,false);
  assert.equal(small.recommended.mode,'basic');
  assert.throws(()=>record(dir,small.id,'reviews',{reviewers:[],findings:[]}),/mode/);
  assert.equal(list(dir)[0].next,'mode');assert.equal(status(dir,small.id).next.step,'mode');
  assert.throws(()=>pick(dir,small.id,'deep'),/mode/);assert.throws(()=>pick(dir,small.id),/mode/);
  write('big.kt',lines(400));
  assert.throws(()=>pick(dir,small.id,'basic'),/changed/);
  const big=start(dir);
  assert.equal(big.recommended.mode,'precise');assert.match(big.recommended.why,/400/);
  const picked=pick(dir,big.id,'basic');
  assert.equal(picked.mode,'basic');assert.deepEqual(focuses(picked),['requirements','risks']);
  assert.throws(()=>pick(dir,big.id,'precise'),/already/);
  fs.rmSync(join(dir,'big.kt'));write('src/SocialLoginScreen.kt','a\n');
  const login=start(dir);
  assert.equal(login.recommended.mode,'precise');assert.match(login.recommended.why,/SocialLoginScreen/);
  assert.deepEqual(focuses(pick(dir,login.id,'precise')),['requirements','failures','lifecycle','security']);
});

test('a mode the user already named is not asked again',t=>{
  const {dir,write}=project(t);write('app.txt','two\n');
  const review=start(dir,{mode:'precise'});
  assert.equal(review.mode,'precise');assert.equal(review.next.step,'review');assert.equal(review.recommended.mode,'basic');
  assert.throws(()=>start(dir,{mode:'deep'}),/mode/);
});

test('a simple run brings its memo, criteria and recorded diff',t=>{
  const {dir,write}=project(t);
  flow.init(dir,'title','Keep the title\nExactly as typed','codex','simple');
  const add=(stage,data)=>flow.record(dir,'title',stage,{summary:stage,planKey:flow.status(dir,'title').planKey,basedOn:flow.status(dir,'title').revision,...data});
  add('criteria',{items:[{id:'C1',expect:'saved'},{id:'C2',expect:'unrelated test'}],ui:[]});
  write('app.txt','two\n');fs.writeFileSync(join(dir,'.flow','title','evidence','changes.txt'),'diff --git a/app.txt b/app.txt\n+two\n');
  add('implementation',{session:'i',diff:'evidence/changes.txt'});
  add('verify',{buildPassed:true,checks:[{id:'C1',result:'pass',evidence:'test'},{id:'C2',result:'unverified',evidence:'fails before'}]});
  const review=open(dir,{run:'title'});
  assert.equal(review.target,'run');assert.match(review.memo,/^Keep the title/);
  assert.deepEqual(review.unmet,['C2']);assert.equal(review.criteria.length,2);assert.match(fs.readFileSync(review.patch,'utf8'),/\+two/);
  assert.deepEqual(flow.list(dir).map(r=>r.id),['title']);
});

test('every finding a reviewer reported reaches the refuters',t=>{
  const {dir,review}=changed(t);
  const send=(findings,counts=[2,1],more={})=>record(dir,review.id,'reviews',{reviewers:[{focus:'requirements',session:'a',count:counts[0]},{focus:'risks',session:'b',count:counts[1]}],findings,...more});
  assert.throws(()=>send([finding(['requirements#1','risks#1'])]),/requirements#2/);
  assert.throws(()=>send([finding(['requirements#1','requirements#2','risks#1']),finding([])]),/from/);
  assert.throws(()=>send([finding(['requirements#1','requirements#2','risks#1','risks#2'])]),/risks#2/);
  assert.throws(()=>send([finding(['requirements#1','requirements#2','risks#1'],{impact:''})]),/impact/);
  assert.throws(()=>record(dir,review.id,'reviews',{reviewers:[{focus:'requirements',session:'a',count:0}],findings:[]}),/risks/);
  assert.throws(()=>record(dir,review.id,'reviews',{reviewers:[{focus:'requirements',session:'a',count:0},{focus:'risks',session:'a',count:0}],findings:[]}),/session/);
  const state=send([finding(['requirements#1','risks#1']),finding('requirements#2',{severity:'low'})]);
  assert.equal(state.next.step,'refute');
  assert.deepEqual(state.next.open.map(x=>x.judge),[[{id:'R1',lens:'reproduce'},{id:'R2',lens:'both'}],[{id:'R1',lens:'defense'}]]);
});

test('no findings end the review after the reviewers',t=>{
  const {dir,review}=changed(t), state=reviews(dir,review);
  assert.equal(state.next.step,'report');assert.equal(state.complete,true);
});

test('verdicts decide each finding and only a split opens an arbiter',t=>{
  const {dir,review}=changed(t,{memo:'Show the count on the home screen'});
  let state=reviews(dir,review,[1,2,3,4,5,6].map(n=>finding('requirements#'+n,{severity:n===6 ? 'low' : n===2 ? 'medium' : 'high'})));
  const answers={R1:['accept','accept'],R2:['reject','reject'],R3:['accept','reject'],R4:['accept','unknown'],R5:['accept',{verdict:'reject',asked:true}],R6:['accept']};
  state=judge(dir,state,(id,lens)=>answers[id][lens==='defense' ? 1 : 0]);
  assert.equal(state.next.step,'arbiter');assert.deepEqual(state.next.open.map(x=>x.judge),[[{id:'R3',lens:'arbiter'}]]);
  assert.equal(state.complete,false);
  state=judge(dir,state,()=>'accept');
  assert.equal(state.next.step,'report');assert.equal(state.complete,true);
  assert.deepEqual(ids(state.adopted),['R1','R3','R6']);assert.deepEqual(ids(state.rejected),['R2']);
  assert.deepEqual(ids(state.unverified),['R4']);assert.deepEqual(ids(state.decide),['R5']);
  assert.deepEqual(state.sessions,{reviewers:2,refuters:2,arbiters:1});
  assert.equal(state.adopted[1].verdicts.length,3);
});

test('requested behaviour needs a memo that asked for it',t=>{
  const {dir,review}=changed(t), state=reviews(dir,review,[finding('risks#1')]);
  assert.throws(()=>judge(dir,state,()=>({verdict:'reject',asked:true})),/memo/);
});

test('a verdict comes from a fresh session and is given once',t=>{
  const {dir,review}=changed(t), state=reviews(dir,review,[finding('risks#1')]);
  const verdict=(lens,more={})=>({id:'R1',lens,verdict:'accept',reason:'read',where:'app.txt:1',...more});
  const send=(...judges)=>record(dir,review.id,'verdicts',{judges});
  assert.throws(()=>send({session:'review-risks',verdicts:[verdict('defense')]}),/independent/);
  assert.throws(()=>send({session:'x',verdicts:[verdict('defense'),verdict('reproduce')]}),/independent/);
  assert.throws(()=>send({session:'x',verdicts:[verdict('arbiter')]}),/arbiter/);
  assert.throws(()=>send({session:'x',verdicts:[verdict('defense',{where:''})]}),/where/);
  assert.throws(()=>send({verdicts:[verdict('defense')]}),/session/);
  const half=send({session:'x',verdicts:[verdict('defense')]});
  assert.equal(half.next.step,'refute');assert.equal(half.complete,false);assert.deepEqual(half.next.open.map(x=>x.judge),[[{id:'R1',lens:'reproduce'}]]);
  assert.throws(()=>send({session:'y',verdicts:[verdict('defense')]}),/R1 defense/);
  assert.equal(send({session:'y',verdicts:[verdict('reproduce',{verdict:'reject'})]}).next.step,'arbiter');
  assert.throws(()=>send({session:'y',verdicts:[verdict('arbiter')]}),/independent/);
});

test('a role that never answered leaves the review incomplete',t=>{
  const {dir,review}=changed(t);
  let state=record(dir,review.id,'reviews',{reviewers:[{focus:'requirements',session:'a',count:1},{focus:'risks',reason:'ended twice without a result'}],findings:[finding('requirements#1')]});
  assert.deepEqual(state.missing,['risks']);
  state=record(dir,review.id,'verdicts',{judges:[{session:'x',verdicts:[{id:'R1',lens:'reproduce',verdict:'accept',reason:'read',where:'app.txt:1'}]},{verdicts:[{id:'R1',lens:'defense',verdict:'unknown',reason:'ended twice without a result'}]}]});
  assert.equal(state.next.step,'report');assert.equal(state.complete,false);assert.deepEqual(ids(state.unverified),['R1']);
});

test('a mistake that tends to be copied is searched for once',t=>{
  const {dir,review}=changed(t);
  let state=judge(dir,reviews(dir,review,[finding('risks#1',{spread:true}),finding('risks#2')]));
  assert.equal(state.next.step,'duplicates');assert.deepEqual(state.next.ids,['R1']);
  state=record(dir,review.id,'duplicates',{session:'d',findings:[{...finding([]),of:'R1',where:'new.txt:3',spread:true}]});
  assert.equal(state.next.step,'refute');assert.deepEqual(state.next.open.flatMap(x=>x.judge.map(j=>j.id)),['R3','R3']);
  state=judge(dir,state);
  assert.equal(state.next.step,'report');assert.deepEqual(ids(state.adopted),['R1','R2','R3']);
});

test('one refuter gets at most eight findings',t=>{
  const {dir,review}=changed(t);
  const state=reviews(dir,review,Array.from({length:9},(_,i)=>finding('risks#'+(i+1))));
  assert.deepEqual(state.next.open.map(x=>x.judge.length),[8,1,8,1]);
});

test('a later round checks the fixes and only what changed since',t=>{
  const {dir,git,write,review}=changed(t);
  judge(dir,reviews(dir,review,[finding('risks#1'),finding('risks#2'),finding('requirements#1')]),id=>id==='R3' ? 'reject' : 'accept');
  assert.throws(()=>start(dir,{continue:review.id}),/not changed/);
  assert.equal(list(dir)[0].changed,false);
  git('commit','-qam','two');write('fix.txt','fixed\n');
  assert.equal(list(dir)[0].changed,true);assert.deepEqual(list(dir)[0].open,['R1','R2']);
  assert.equal(start(dir,{continue:review.id}).next.step,'mode');
  const next=pick(dir,review.id,'basic');
  assert.equal(next.id,review.id);assert.equal(next.round,2);assert.deepEqual(next.files,['fix.txt']);
  assert.deepEqual(ids(next.previous),['R1','R2']);
  assert.throws(()=>reviews(dir,next),/R1/);
  let state=reviews(dir,next,[{id:'R2',from:[]},finding('risks#1',{title:'New problem'})],{resolved:[{id:'R1',evidence:'fix.txt:1 saves it'}]});
  assert.deepEqual(state.next.open[0].judge.map(x=>x.id),['R2','R4']);
  state=judge(dir,state);
  assert.deepEqual(ids(state.resolved),['R1']);assert.equal(state.adopted.find(x=>x.id==='R2').impact,'the title disappears');
  assert.deepEqual(ids(state.adopted),['R2','R4']);
});

test('an unfinished review resumes, and an edit during a review stops it',t=>{
  const {dir,write,review}=changed(t);
  reviews(dir,review,[finding('risks#1')]);
  const [open]=list(dir);
  assert.equal(open.next,'refute');assert.equal(open.complete,false);
  const resumed=status(dir,review.id);
  assert.equal(resumed.next.step,'refute');assert.equal(resumed.patch,review.patch);
  assert.throws(()=>start(dir,{continue:review.id}),/not finished/);
  write('app.txt','three\n');
  assert.throws(()=>judge(dir,resumed),/changed during/);
  const cli=fileURLToPath(new URL('../plugins/my-skills/skills/my-oc-review/scripts/review.mjs',import.meta.url));
  assert.equal(JSON.parse(execFileSync(process.execPath,[cli,'list'],{cwd:dir,encoding:'utf8'}))[0].id,review.id);
});

test('a design is reviewed from its file',t=>{
  const {dir,write}=project(t);write('../design-'+process.pid+'.md','# Plan\nlogin\n');
  const file=join(dir,'..','design-'+process.pid+'.md');t.after(()=>fs.rmSync(file));
  const review=open(dir,{design:file,memo:'Keep the title'});
  assert.equal(review.target,'design');assert.equal(review.mode,'basic');assert.equal(review.next.open[0].role,'plan_review');
  assert.match(fs.readFileSync(review.patch,'utf8'),/# Plan/);
});
