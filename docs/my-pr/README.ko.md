# my-pr

[전체 스킬](../../README.ko.md) · [English](README.md) · **한국어**

현재 Git 브랜치에서 PR을 준비합니다. 로컬 변경의 커밋안을 제안하고, 저장소의 규칙에 맞춰 제목과 본문을 작성한 뒤 승인된 PR을 게시할 수 있습니다.

## 설치

Git이 필요합니다. PR을 게시할 때는 프로젝트의 Git 제공자에 인증된 도구를 사용합니다. GitHub에서는 GitHub CLI를 사용할 수 있습니다.

### Codex

```sh
codex plugin marketplace add Cjsghkd/my-skills
codex plugin add my-skills@my-skills
```

### Claude Code

```sh
claude plugin marketplace add Cjsghkd/my-skills
claude plugin install my-skills@my-skills
```

## 사용 방법

대상 저장소에서 대화를 열고 작업 브랜치에서 호출합니다.

| 클라이언트 | 호출 |
| --- | --- |
| Codex | `$my-pr develop` |
| Claude Code | `/my-skills:my-pr develop` |

`develop`을 생략하면 대화에서 베이스 브랜치를 선택합니다. 배포 PR을 준비할 때는 `$my-pr release`처럼 프로젝트의 배포 대상 브랜치를 지정합니다.

1. **작업과 커밋 확인** — 현재 브랜치를 베이스와 비교합니다. 로컬 변경은 작업별로 나눠 커밋 메시지와 포함 범위를 제안합니다. 같은 파일에 여러 작업이 있으면 변경 구간별로 보여줍니다. 푸시가 필요하면 대상 브랜치와 커밋을 제시합니다. 커밋과 푸시는 각각 승인받아 진행합니다.
2. **초안 확인** — 저장소의 제목 규칙과 PR 템플릿을 따릅니다. 찾은 이슈, 티켓, 문서 링크의 출처를 보여주고, 필수 참조가 빠졌으면 초안과 함께 묻습니다.
3. **배포 범위 확인** — 마지막으로 확인된 출시 이후의 작업을 머지 PR별로 묶습니다. 출시 기준이 불분명하면 잠정 초안과 함께 확인을 요청합니다.
4. **최종 PR 승인** — 제목과 본문 전체를 보여주고 수정 요청을 반영합니다. 사용자가 승인한 최종본으로 PR을 생성합니다.

[스킬 정의](../../plugins/my-skills/skills/my-pr/SKILL.md) · [MIT 라이선스](../../LICENSE)
