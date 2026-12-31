---
name: my-oc-simple
description: 변경 범위와 기대 결과가 분명한 작은 수정에 사용하거나 기존 simple 실행을 재개한다. 완료 기준에서 바로 구현하고 실행 검증까지 마친 결과를 로컬 HTML로 전달한다. 코드 리뷰와 기기 확인은 my-oc-review와 my-oc-qa로 따로 진행한다.
---

# My OC Simple

메인 대화가 사용자 언어로 진행과 기록을 맡는다. 아래 `<skill>`은 이 파일의 형제 디렉터리 `../my-oc-plan`의 절대 경로다. 명령은 사용자가 수정할 Git 저장소 루트에서 실행한다.

1. 새 실행은 원문 메모를 UTF-8 파일에 보관하고 `node "<skill>/scripts/flow.mjs" init <id> "<memo-file>" codex simple`로 시작한다. 재개는 `status <id>`에서 host, mode와 최신 변경본을 먼저 읽고 저장된 모드로 원래 대화에서 계속한다. 과거 모드 없는 실행은 plan이며, host가 없으면 Codex 실행이다.
2. 직접 관련된 진입점과 검사 방법을 확인하고, 완료 기준과 기기에서 검사할 기준 ID 배열 `ui`를 `criteria`에 기록한다. UI 기준이 없으면 빈 배열을 쓴다. 구현자에게 확정한 기준을 작업 지시로 주고, 이후 역할에는 `status.planKey`와 현재 변경본을 전달해 반환 기록에 반영한다.
3. 메인은 호출한 대화의 모델·effort를 유지한다. 이 스킬은 하위 에이전트와 역할별 모델 지정을 명시적으로 요구한다. 프로젝트에 `my_oc_*` 역할이 있으면 사용하고, 없으면 `spawn_agent`에 [역할 설정](../my-oc-plan/roles.json)의 `model`과 `effort`(`reasoning_effort`로), `fork_turns: "none"`을 넘기고 `instruction`을 메시지 앞에 넣는다. 모델을 지정할 수 없어 역할 설치가 필요하면 `node "<skill>/scripts/setup.mjs" PROJECT`로 충돌을 확인하고 프로젝트 설정 변경을 사용자가 선택한 뒤 `--install`을 쓴다. 새 Codex 대화에서 역할을 확인한다.
4. 구현과 수정마다 새 구현자를 쓴다. 공통 절차에 따라 my-oc-qa의 `verify`로 실행을 검증하고, 실패하면 수정한 뒤 다시 검증한다. 필수 역할이나 검사를 실행할 수 없으면 미확인을 기록하고 불완료 보고서를 전달한다.
5. 빌드와 비UI 기준이 통과하면 `finish`를 기록하고 끝낸다. 코드 리뷰와 기기 확인은 시작하지 않는다. 보고서 링크, `status.pendingUi`의 기준과 my-oc-review·my-oc-qa로 이어갈 수 있다는 안내를 한 번 전달한다. `status`에 `stopsAt`이 없는 이전 실행을 재개하면 공통 절차의 리뷰와 기기 확인까지 진행한다.

[공통 진행 절차](../my-oc-plan/references/workflow.md) · [기록 규약](../my-oc-plan/references/records.md). 단계 기록은 메인만 순서대로 작성한다.
