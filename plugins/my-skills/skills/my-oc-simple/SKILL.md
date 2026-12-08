---
name: my-oc-simple
description: 변경 범위와 기대 결과가 분명한 작은 수정에 사용하거나 기존 simple 실행을 재개한다. 완료 기준에서 바로 구현을 시작해 실행 검증, 독립 코드 리뷰와 UI 기기 확인 결과를 로컬 HTML로 전달한다.
---

# My OC Simple

메인 대화가 사용자 언어로 진행과 기록을 맡는다. 아래 `<skill>`은 이 파일의 형제 디렉터리 `../my-oc-plan`의 절대 경로다. 명령은 사용자가 수정할 Git 저장소 루트에서 실행한다.

1. 새 실행은 원문 메모를 UTF-8 파일에 보관하고 `node "<skill>/scripts/flow.mjs" init <id> "<memo-file>" codex simple`로 시작한다. 재개는 `status <id>`에서 host, mode와 최신 변경본을 먼저 읽고 저장된 모드로 원래 대화에서 계속한다. 과거 모드 없는 실행은 plan이며, host가 없으면 Codex 실행이다.
2. 직접 관련된 진입점과 검사 방법을 확인하고, 완료 기준과 기기에서 검사할 기준 ID 배열 `ui`를 `criteria`에 기록한다. UI 기준이 없으면 빈 배열을 쓴다. 구현자에게 확정한 기준을 작업 지시로 주고, 이후 역할에는 `status.planKey`와 현재 변경본을 전달해 반환 기록에 반영한다.
3. 메인은 호출한 대화의 모델·effort를 유지한다. Codex 하위 에이전트에는 프로젝트의 `my_oc_*` 역할을 사용하거나, 호스트가 허용하면 [역할 설정](../my-oc-plan/roles.json)의 모델·effort·지시로 새 작업 문맥을 연다. 역할 설치가 필요하면 `node "<skill>/scripts/setup.mjs" PROJECT`로 충돌을 확인하고 프로젝트 설정 변경을 사용자가 선택한 뒤 `--install`을 쓴다. 새 Codex 대화에서 역할을 확인한다.
4. 구현과 수정마다 새 구현자를 쓰고, 검증 담당자가 실제 명령을 실행한다. 새 코드 리뷰어 두 명이 같은 변경본과 기준을 보고 독립 의견을 제출한다. 후속 의견은 원래 리뷰어에게 받는다. UI 기준이 있으면 같은 빌드에서 기기 확인을 진행한다. 필수 역할이나 검사를 실행할 수 없으면 미확인을 기록하고 불완료 보고서를 전달한다.

[공통 진행 절차와 독립 판정](../my-oc-plan/references/workflow.md) · [기록 규약](../my-oc-plan/references/records.md). 단계 기록은 메인만 순서대로 작성한다.
