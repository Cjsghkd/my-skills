---
name: my-oc-review
description: 기존 설계안, PR 또는 로컬 변경의 결함을 검토하거나, 지적을 고친 뒤 이어서 다시 검토한다. 단독 리뷰에 쓰거나 개발 스킬에서 독립 설계·코드 리뷰 단계로 조합한다.
---

# My OC Review

채팅 답변과 기록은 사용자가 쓴 언어로 쓴다. 스킬 이름만 받았으면 실행의 메모가 쓰인 언어로 답한다. 메모가 한국어면 한국어로 답한다.

## 단독 리뷰

메인은 진행과 기록을 맡고, 결함을 찾거나 판정하는 일은 모두 새로 연 역할이 한다. 코드와 검토 대상은 고치지 않는다. 변경이 작아도 같은 절차를 따른다.

`<review>`는 이 파일이 있는 디렉터리, `<flow>`는 형제 디렉터리 `../my-oc-plan`의 절대 경로다. 명령은 대상 Git 저장소 루트에서 실행한다.

### 1. 시작

사용자가 대상을 지정했으면 바로 시작한다. 아니면 `node "<review>/scripts/review.mjs" list`로 지난 리뷰를, `node "<flow>/scripts/flow.mjs" list`로 이전 구현을 보고 위에서부터 맞는 것을 고른다.

1. 끝나지 않은 리뷰(`next`가 `report`가 아님)가 있고 `changed`가 false면 `status <id>`로 이어간다.
2. 지난 리뷰에 `open` 지적이 있고 `changed`가 true면 `{"continue": "<id>"}`로 다음 회차를 연다. 고친 부분과 남은 지적만 본다. 누가 어떤 방법으로 고쳤는지는 상관없다.
3. 가장 최근 리뷰가 끝났고 `changed`가 false면 `status <id>`의 결과를 다시 보여주고 코드가 그대로라고 알린다. 사용자가 다시 검토해 달라고 했으면 새로 시작한다.
4. simple 실행이 하나면 `{"run": "<id>"}`, 여럿이면 사용자가 고른 실행으로 시작한다.
5. 없으면 입력 없이 시작한다. 로컬 변경을, 로컬 변경도 없으면 기본 브랜치와의 차이를 검토한다.

`node "<review>/scripts/review.mjs" start [입력.json]`에 넘길 수 있는 값은 다음과 같다.

| 값 | 쓰임 |
|---|---|
| `run`, `base`, `patch`, `design` | 대상 하나. simple 실행 ID, 비교할 브랜치·커밋, diff 파일, 설계안 파일 |
| `memo` | 이 변경이 하려던 일을 사용자가 말했을 때만 그 원문. "검토해줘" 같은 요청은 의도가 아니므로 넣지 않고, 추측해서 만들지도 않는다 |
| `mode` | 사용자가 이번 요청에 직접 적었을 때만 `basic` 또는 `precise`. 없으면 넣지 않고 다음 단계에서 묻는다 |
| `continue` | 고친 뒤 이어갈 리뷰 ID |

현재 브랜치의 PR은 `base`로 본다. 다른 브랜치의 PR은 diff를 파일로 저장해 `patch`로 주고, 역할에게 그 PR의 커밋을 알려 `git show`로 소스를 읽게 한다.

시작하면 검토할 범위를 한 줄로 알린다. `changedSinceRun`이 true면 검증 뒤 바뀐 코드가 있다고 함께 알린다.

**모드는 회차마다 사용자가 고른다.** `next.step`이 `mode`면 역할을 열기 전에 묻는다. Claude Code에서는 AskUserQuestion으로 선택 화면을 띄운다. 선택 화면을 쓸 수 없으면 두 선택지를 채팅에 보이고 답을 받을 때까지 멈춘다. 변경이 작거나 지난 회차에 이미 골랐어도 대신 정하지 않는다.

- 질문: 이번 리뷰를 어떤 모드로 할까요?
- 기본: 리뷰어 2명. 작은 수정에 맞는다.
- 정밀: 리뷰어 4명이 관점을 나눠 본다. 사용량이 더 든다.
- `recommended.mode`를 첫 번째에 놓고 이름에 "(권장)", 설명에 `recommended.why`를 붙인다.

답을 받으면 `node "<review>/scripts/review.mjs" mode <id> basic` 또는 `precise`로 기록한다.

### 2. 진행

명령이 돌려주는 `next`만 따른다. `next.open`의 항목마다 새 역할을 하나씩, 모두 동시에 열고 결과를 받아 기록한다. `next.step`이 `report`가 될 때까지 되풀이한다.

| `next.step` | 할 일 | 기록 |
|---|---|---|
| `review` | 관점(`focus`)마다 리뷰어 | `reviews` |
| `refute` | 맡은 지적과 렌즈(`judge`)마다 반박자 | `verdicts` |
| `arbiter` | 판정이 갈린 지적마다 중재자 | `verdicts` |
| `duplicates` | `ids`의 결함과 같은 실수를 이번 변경에서 찾을 리뷰어 | `duplicates` |

**역할에게 줄 것**: `<review>/references/judging.md`의 절대 경로(먼저 읽게 한다), 저장소 경로, `patch` 파일 경로, `memo`·`criteria`·`unmet`·`verification`, 맡은 관점이나 렌즈, 답할 언어. 다음 회차의 리뷰어에게는 `previous`도 준다. 반박자와 중재자에게는 맡은 지적의 내용과 렌즈를 준다.

**주지 않을 것**: 이 대화에서 나온 설명, 메인의 추측, 지적을 낸 사람과 수, 다른 역할의 판정.

**기록**: 결과를 `.flow/.review/<id>/` 안의 새 JSON 파일로 쓰고 `node "<review>/scripts/review.mjs" record <id> <기록> <파일>`을 실행한다. 거부되면 메시지가 말한 빠진 항목을 채운다.

```json
{"reviewers":[{"focus":"requirements","session":"역할 ID","count":2},{"focus":"risks","session":"역할 ID","count":1}],
 "findings":[{"from":["requirements#1","risks#1"],"severity":"high","title":"","where":"","condition":"","cause":"","impact":"","fix":"","spread":false}],
 "resolved":[{"id":"R1","evidence":"파일:줄과 해결된 이유"}]}
```

- `session`은 역할을 열 때 도구가 돌려준 ID다(Claude Code는 agent ID, Codex는 스레드나 작업 이름). 역할에게 묻지 않는다.
- `count`는 그 리뷰어가 낸 새 지적 수, `from`은 그 지적의 관점과 번호다. 원인이 같은 지적만 한 항목으로 묶고 심각도는 높은 쪽을 쓴다. 빼거나 더하지 않는다.
- 다음 회차에서는 지난 지적을 빠짐없이 나눈다. 모든 리뷰어가 해결됐다고 하면 `resolved`에, 한 명이라도 남았다고 하면 `findings`에 `{"id":"R1"}`로 넣는다. 바뀐 항목이 있으면 함께 쓴다.

```json
{"judges":[{"session":"역할 ID","verdicts":[{"id":"R1","lens":"reproduce","verdict":"accept","reason":"","where":"파일:줄","asked":false}]}]}
```

`duplicates`는 `{"session":"역할 ID","findings":[]}`이고, 지적마다 `of`에 원래 지적의 번호를 쓴다.

**역할이 결과 없이 끝나면** 새로 한 번 더 연다. 그래도 없으면 메인이 대신 판정하지 않는다. 리뷰어는 `session` 대신 `reason`에 이유를, 판정은 `session` 없이 `unknown`과 이유를 기록한다.

### 3. 결과

마지막 명령이 돌려준 값으로만 다음 순서대로 쓴다. 해당하는 항목이 없으면 제목까지 뺀다. 역할이 지나가며 남긴 의견은 반박을 거치지 않았으므로 옮기지 않는다.

1. **결론**: 고칠 결함 수와 고쳐야 하는지 한두 문장. `complete`가 false면 끝까지 확인하지 못한 리뷰라고 먼저 밝히고 `missing` 관점과 이유를 쓴다.
2. **채택**(`adopted`): 번호, 심각도, 위치, 발생 조건, 사용자 영향, 고칠 메모 한 줄. 중재자가 정했으면 타이브레이크로 채택했다고 쓴다.
3. **결정할 일**(`decide`): 요청한 대로지만 사용자가 알고 정해야 하는 동작
4. **미확인**(`unverified`): 확인하지 못한 이유와 확인 방법
5. **해결됨**(`resolved`): 다음 회차에서만
6. **기각**(`rejected`): 지적마다 한 줄 이유
7. **진행**: 고른 모드, 리뷰어·반박자·중재자 수, 실행하지 않은 검사를 한두 문장으로

스크립트의 값은 사용자의 언어로 옮긴다. 한국어로는 높음·중간·낮음, 기본·정밀 모드, 요구·정확성, 실패 상황, 생명주기, 데이터·보안으로 쓴다. 채택한 지적이 있으면 고친 뒤 이 스킬을 다시 부르면 고친 부분만 이어서 본다고 한 줄로 알린다.

### 역할 열기

| 역할 | Claude Code (Agent 도구) | Codex |
|---|---|---|
| `code_review` | `my-skills:code-review` | `my_oc_code_review` |
| `plan_review` | `my-skills:plan-review` | `my_oc_plan_review` |
| `refute` | `my-skills:refute` | `my_oc_refute` |
| `arbiter` | `my-skills:arbiter` | `my_oc_arbiter` |

- **Claude Code**: 모델과 effort는 정의에 있으므로 따로 지정하지 않는다.
- **Codex**: 이 스킬은 하위 에이전트와 역할별 모델 지정을 명시적으로 요구한다. `codex exec` 같은 별도 프로세스가 아니라 `spawn_agent`로 연다. 프로젝트에 위 역할이 없으면 [역할 설정](../my-oc-plan/roles.json)의 `model`과 `effort`(`reasoning_effort`로), `fork_turns: "none"`을 넘기고 `instruction`을 메시지 앞에 넣는다.

## 개발 스킬에서 호출할 때

호출자가 넘긴 검토 대상, 메모, 완료 기준과 키를 사용한다. `plan-review`에는 설계안, `code-review`에는 실제 변경본을 사용한다. 코드 리뷰를 시작하기 전에 전달받은 변경본과 실제 소스가 일치하는지 확인한다. 실행 기록 위치나 PR 상태를 추측해서 기록하지 않는다.

1. 호출자가 지정한 호스트 역할로 두 독립 세션을 연다. 같은 근거를 주고 첫 의견을 둘 다 받기 전에는 상대 의견을 공유하지 않는다.
2. 동일 원인에만 같은 issue ID를 붙인다. 한쪽에서만 낸 지적은 원래 상대 리뷰어에게 근거와 함께 보내 추가 의견을 받는다. 두 리뷰어가 채택하면 수정 대상으로, 둘 다 기각하면 기각 근거로 반환한다. 명시적인 채택 대 기각만 새 중재자에게 보내고, 근거가 부족하면 미확인으로 둔다. 제품 결정이 필요한 쟁점은 호출자에게 넘긴다.
3. 기록용 결과는 세션별 `summary`, 실제 `session`, `votes`와 필요 시 중재자의 `decisions`를 반환한다. 각 판정은 `{id, vote, evidence}`이며 판정 값은 `accept`, `reject`, `unknown`이다. 지적이 없으면 빈 배열을 쓴다. 후속 의견에는 기존 ID를 포함한다. 실행 키를 받았으면 `planKey`와 검토한 `revision`을 `basedOn`으로 돌려준다. 필요한 원래 세션을 사용할 수 없으면 호출자에게 미확인 범위를 알린다.

호출자가 제공한 기록 규약이 있으면 그 규약을 사용한다. 기록은 호출자가 담당한다.
