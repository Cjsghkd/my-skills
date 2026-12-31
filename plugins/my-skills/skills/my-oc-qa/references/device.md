# UI 검증 경로

대상 Git 프로젝트의 `docs/flows/<화면>/<동작>`에 반복할 절차를 둔다. 화면은 앱에 쓰이는 안정적인 이름, 동작은 관찰할 결과로 이름 짓는다. 예를 들어 `drafts/restore-after-relaunch.ad`는 초안 복원을 검사한다. 같은 화면의 초안 삭제는 별도 기준이다.

## 작업을 시작할 때

1. 이번 UI 기준에 해당하는 화면 폴더와 프로젝트의 관련 테스트만 찾는다. 전체 화면을 조사하거나 첫 실행에 문서 폴더를 만들 필요가 없다.
2. 저장된 경로의 전제와 마지막 기대 결과를 현재 기준과 대조한다. 일치하면 그 파일을 이번 빌드에서 재생한다. 같은 화면에서 새 동작을 검사한다면 기존 진입 단계를 재사용해 새 동작과 결과만 설계한다. 원래 동작의 파일은 보존한다.
3. 직접 영향을 받는 다른 경로도 해당 기준에 한해 확인한다. 단순히 통과한 화면을 검증 목록에 추가하지 않는다. 스크린샷·로그·실패한 시도는 전달받은 증거 디렉터리에 둔다. 단독 QA에서는 `qa.mjs begin`이 준 `dir`이 그 디렉터리다. 문서의 Git 추적 여부는 프로젝트 선택이다.

## Android 도구

`agent-device` 0.21.47로 조작하고 재생한다. adb는 Android SDK에서 스스로 찾는다. 설치되어 있지 않으면 `npm install -g agent-device@0.21.47`(Node.js 22.12 이상)을 사용자에게 승인받고, 설치할 수 없으면 해당 기준을 미확인으로 둔다. 0.22부터는 재생 기능이 분리되어 이 절차와 맞지 않는다.

- `agent-device devices --platform android`에서 사용자가 허용한 기기의 serial을 고른다. 처음 사용할 때 화면 읽기와 테스트 키보드용 보조 앱 두 개(`com.callstack.agentdevice.*`)가 기기에 설치됨을 알린다.
- Android는 화면 읽기 연결을 하나만 허용한다. 같은 기기에서 `uiautomator`, Android CLI 등 다른 화면 도구를 동시에 실행하지 않는다.
- 결제·삭제·탈퇴·메시지 전송처럼 실제 데이터에 영향을 주는 버튼은 사용자가 이번 확인에 허용한 경우에만 누른다. `agent-device`에는 이를 막는 기능이 없다.

## 저장된 경로 재생하기

대상 프로젝트 루트에서 실행한다. 테스트 빌드, 로케일, 계정·픽스처 상태를 경로 첫머리의 `# 시작 상태:`에 맞춘다. 기존 경로를 확인할 때는 한 번만 실행한다.

```sh
node "<qa>/scripts/android.mjs" replay SERIAL docs/flows/drafts/restore-after-relaunch.ad "<evidenceDir>"
```

결과의 `dir`에 실행한 경로 `route.ad`, 조작마다 바뀐 화면 `step-N.png`와 마지막 화면 `screen.png`가 남는다. 캡처 명령은 재생용 사본 `run.ad`에만 들어가고 저장된 경로는 바뀌지 않는다. 실패하면 `step`과 `reason`이 `route.ad`의 멈춘 단계를, `stopped`가 `steps`에서 멈춘 조작을, `replay.log`가 그때의 화면 요소를 보여준다. `reason`이 `screenshot` 단계를 가리키면 화면을 캡처하지 못한 것이므로 제품 결함으로 판정하지 않는다. 겹침·잘림·가독성 기준은 캡처로 따로 판정한다. 재생은 테스트 키보드를 쓰므로, 실제 키보드가 화면을 가리는지는 테스트 키보드 없이 열어 별도로 확인한다.

## 새 경로 녹화하기

`<work>`는 plan이면 `.flow/ID`, 단독 QA면 프로젝트 밖 임시 디렉터리다. 단독 QA에서는 먼저 만든 회차의 `dir`을 아래 `<work>/evidence` 자리에 쓴다. 앱을 조작하면 그 과정이 `.ad` 파일로 남는다. 파일 이름이 동작 이름이 된다.

```sh
agent-device open com.example.demo --platform android --serial SERIAL --session qa --relaunch --test-ime --save-script="<work>/inputs/restore-after-relaunch.ad"
agent-device snapshot -i --session qa
agent-device fill 'id="com.example.demo:id/body"' '장보기' --settle --session qa
agent-device press 'label="저장"' --settle --session qa
agent-device wait text '저장됨' 5000 --session qa
agent-device close --session qa
```

- 대상은 화면의 `@ref`나 `id`, `label`, `role` 선택자로 고른다. 같은 요소가 여럿이면 누르지 않고 실패하므로 더 좁힌다. 좌표로 누른 단계는 저장되지 않는다. 화면 밖 요소는 `scroll down --until '<선택자>'`로 찾는다.
- `--settle`은 바뀐 부분만 돌려준다. 다음 대상이 거기에 없을 때만 `snapshot -i`를 다시 부른다.
- 마지막은 기준을 증명하는 `wait text` 또는 `wait '<선택자>'`로 끝낸다. `wait text`는 입력칸 안의 글자를 찾지 못한다. 입력칸은 `wait 'id="com.example.demo:id/body" label="장보기"'`처럼 확인한다. 녹화한 뒤에는 `close`까지 실행해야 파일이 저장되고 기기가 풀린다.
- 기대 결과가 나타나지 않으면 마지막 `wait`가 실패하고 파일에 남지 않는다. 그대로 `close`한 뒤 파일 끝에 그 `wait` 줄을 직접 붙여 `learn`으로 재생한다. 멈춘 화면이 증거로 남고, 고친 뒤 같은 과정을 다시 재생할 수 있다.
- 입력은 `fill`을 쓴다. 입력한 글자는 파일에 그대로 남는다. 로그인은 녹화 전에 마친다. 비밀번호 입력이 기준에 포함되면 값을 `AD_VAR_이름` 환경 변수에 두고 `--record-as 이름`을 붙인다.
- 녹화 중에 앱을 다시 열면 녹화가 취소된다. 종료 후 복원처럼 재실행이 필요한 기준은 앞뒤를 따로 녹화하고 두 파일을 순서대로 이어 붙인다. 두 번째 녹화의 `open --relaunch`가 앱을 종료했다가 다시 연다.
- 시작 상태가 필요하면 파일 첫 줄에 `# 시작 상태: 초안이 하나 있는 테스트 계정`처럼 적는다.

## 경로 저장하기

plan과 단독 QA가 같은 절차로 저장한다. `<flow>`는 설치된 `my-oc-plan` 디렉터리다. 단독 QA는 저장한 경로를 결과에 알린다.

1. 녹화한 파일로 `learn`을 실행한다. 저장할 수 없는 단계를 거르고, 누르거나 입력하기 전마다 대상이 나타날 때까지 기다리는 단계를 넣은 뒤 재생한다. 성공하면 출력의 `dir` 아래에 후보와 첫 실행 증거가 생긴다.
2. 테스트 계정, 픽스처, 탐색 위치를 문서화한 시작 상태로 되돌린다. 서버의 테스트 데이터도 동작에 영향을 주면 복원한다. 앱을 다시 여는 것만으로 저장된 데이터가 복원되지는 않는다. 시작 상태를 안전하게 준비할 수 없으면 미확인으로 남긴다.
3. 같은 기기와 빌드에서 `confirm`에 첫 실행의 `dir`을 전달한다. 동일 후보가 독립 실행에서 다시 통과하면 `docs/flows/<화면>/<동작>.ad`를 생성하거나 갱신한다. 다음 작업은 이 파일로 곧바로 재생한다.

```sh
node "<flow>/scripts/routes.mjs" learn SERIAL drafts "<work>/inputs/restore-after-relaunch.ad" "<work>/evidence"
node "<flow>/scripts/routes.mjs" confirm SERIAL FIRST_RUN_DIR "<work>/evidence"
```

기존 경로가 실패하면 첫 실패 증거를 보존하고 원인을 확인한다. 환경 차단이면 환경을 복원하고, 제품 결함이면 수정한 빌드에서 기존 경로를 재생한다. 의도한 UI 변경으로 절차가 바뀐 경우에만 같은 동작을 새로 녹화한다. 재생 중 다른 실행이 경로를 갱신했다면 최신 파일을 읽고 필요한지 다시 판단한다. 이전 버전의 `.android.json` 경로는 재생하지 않으므로 같은 동작을 다시 녹화한다.

## 다른 UI 플랫폼

브라우저나 iOS는 프로젝트의 기존 실행 도구를 사용한다. 동일한 조회·재생 기준을 적용한다. 새로 확인한 경우 시작 상태를 복원해 두 번째 실행까지 통과한 후 `docs/flows/<화면>/<동작>.flow.md`에 픽스처, 실제 테스트 파일·명령, 사용자 동작, 확인할 결과를 짧게 적는다. 기존 자동화가 있으면 해당 테스트를 가리킨다. 실행 근거와 기기 차단 사유는 검사 결과에 반환한다. plan은 해당 작업의 device 단계에 기록한다.
