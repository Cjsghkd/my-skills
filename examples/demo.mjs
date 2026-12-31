import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { init, record, status, snapshot, read, verificationScope } from '../plugins/my-skills/skills/my-oc-plan/scripts/flow.mjs';

// Reviewer records are fixtures. Both modes execute the same CLI and check its actual output.
export function example(root=mkdtempSync(join(tmpdir(),'my-skills-demo-')), stopAt='finish', mode='plan') {
  execFileSync('git',['init','-q',root]);
  init(root,'greeting','CLI에서 이름을 입력하면 인사말을 출력한다. 이 예제의 역할 기록은 합성 데이터이며 검증 명령은 실제로 실행했다.','codex',mode);
  const add=(stage,summary,extra={})=>{
    const planKey=verificationScope(read(root,'greeting'))?.planKey;
    record(root,'greeting',stage,{summary,planKey,...extra});
  };

  if (mode==='plan') add('survey','빈 Git 저장소를 확인했다. Node.js CLI 파일 하나로 실행할 수 있다.');
  const items=[{id:'C1',expect:'node greet.mjs Mina를 실행하면 표준 출력 한 줄에 Hello, Mina!가 표시된다.'}];
  add('criteria','이름 인자와 표준 출력을 확인한다.',{items,...(mode==='simple'?{ui:[]}:{})});
  if (mode==='plan') {
    add('design-a','첫 번째 인자를 인사말에 넣는 단일 CLI 파일을 제안했다.',{session:'fixture-design-a'});
    add('design-b','사용자가 실행할 명령의 표준 출력을 직접 비교하도록 제안했다.',{session:'fixture-design-b'});
    add('plan','greet.mjs로 이름을 받고, 파일의 문법과 Mina로 실행한 표준 출력을 검사한다.',{ui:[]});
    add('plan-a','입력 인자의 위치와 기대 문구가 일치한다.',{session:'fixture-plan-a',votes:[]});
    add('plan-b','문법만 맞고 출력이 틀린 구현도 검출할 수 있다.',{session:'fixture-plan-b',votes:[]});
  }

  writeFileSync(join(root,'greet.mjs'),"console.log('Hello, '+process.argv[2]+'!');\n");
  add('implementation','greet.mjs가 첫 번째 인자로 받은 이름으로 인사말 한 줄을 출력한다.',{session:'fixture-implement'});
  const basedOn=snapshot(root);
  const start=performance.now();
  execFileSync(process.execPath,['--check','greet.mjs'],{cwd:root});
  const output=execFileSync(process.execPath,['greet.mjs','Mina'],{cwd:root,encoding:'utf8'});
  add('verify','node --check greet.mjs 및 node greet.mjs Mina를 실행했다. 두 명령의 종료 코드는 0이다.',{
    basedOn,buildPassed:true,elapsedMs:Math.round(performance.now()-start),
    checks:[{id:'C1',result:output==='Hello, Mina!\n'?'pass':'fail',evidence:'표준 출력 '+JSON.stringify(output)}]
  });
  if (stopAt!=='verify') {
    if (mode==='plan') {
      add('code-a','인자 Mina가 CLI 진입점에서 인사말에 전달된다.',{basedOn,session:'fixture-code-a',votes:[]});
      add('code-b','출력 단언이 마지막 느낌표와 한 번의 줄바꿈까지 검사한다.',{basedOn,session:'fixture-code-b',votes:[]});
    }
    add('finish','C1의 기대 문구와 실제 표준 출력이 일치했다.',{basedOn});
  }
  return status(root,'greeting');
}

// npm run demo -- [plan|simple] [output.html]
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const [mode='plan',output]=process.argv.slice(2);
  const report=example(undefined,'finish',mode).report;
  if (output) copyFileSync(report,output);
  console.log(output?resolve(output):report);
}
