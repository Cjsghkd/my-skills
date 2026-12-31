# my-skills

[English](README.md) · **한국어**

Codex와 Claude Code에서 기능을 만들고, 검토하고, 기기에서 확인하는 스킬 모음입니다.

```mermaid
flowchart LR
    M[메모] -->|설계 선택이 필요함| P[my-oc-plan]
    M -->|범위가 분명함| S[my-oc-simple]
    S -.->|필요할 때| R[my-oc-review]
    S -.->|필요할 때| Q[my-oc-qa]
    R -->|고칠 결함| F[수정]
    Q -->|실패| F
    F -.->|다시 호출| R
    F -.->|다시 호출| Q
```

| 스킬 | 언제 쓰나요 | 어디까지 하나요 |
| --- | --- | --- |
| [my-oc-plan](docs/my-oc-plan/README.ko.md) | 설계를 골라야 하거나 여러 흐름에 걸치는 기능 | 설계, 구현, 실행 검증, 코드 리뷰, 바뀐 화면의 기기 확인까지 |
| [my-oc-simple](docs/my-oc-simple/README.ko.md) | 기대 결과가 분명한 작은 수정 | 구현과 실행 검증까지 |
| [my-oc-review](docs/my-oc-review/README.ko.md) | 변경, PR이나 설계안을 검토할 때 | 결함과 고칠 메모까지. 코드는 고치지 않습니다 |
| [my-oc-qa](docs/my-oc-qa/README.ko.md) | 동작을 직접 실행하거나 기기에서 확인할 때 | 조건별 결과와 화면까지. 코드는 고치지 않습니다 |
| [my-pr](docs/my-pr/README.ko.md) | PR을 준비할 때 | 커밋안과 PR 초안, 승인받은 뒤 발행까지 |

review와 qa는 따로 불러도 됩니다. 현재 브랜치에 my-oc-simple로 만든 변경이 있으면 그 메모와 완료 기준을 읽어 확인합니다. 커밋한 뒤나 새 대화에서도 찾습니다. 찾은 문제는 어떤 방법으로 고쳐도 됩니다. 다시 부르면 이전 결과에 이어서 봅니다.

호출은 Codex에서 `$my-oc-simple`, Claude Code에서 `/my-skills:my-oc-simple`처럼 합니다. 다른 스킬도 이름만 바꾸면 됩니다.

## 설치

Git과 Node.js 20 이상이 필요합니다. my-pr만 쓸 때는 Git으로 충분합니다. Android 기기 확인에는 [추가 준비](docs/my-oc-qa/README.ko.md#준비)가 필요합니다.

**Codex** (하위 에이전트를 지원하는 버전)

```sh
codex plugin marketplace add Cjsghkd/my-skills
codex plugin add my-skills@my-skills
```

프로젝트 역할 등록이 필요한 클라이언트에서는 “이 저장소에 my-oc-plan 역할을 설정해줘”라고 요청한 뒤 새 대화를 시작하세요.

**Claude Code**

```sh
claude plugin marketplace add Cjsghkd/my-skills
claude plugin install my-skills@my-skills
```

설치한 뒤에는 작업할 프로젝트에서 새 대화를 엽니다.

## 업데이트

**Codex**

```sh
codex plugin marketplace upgrade my-skills
```

**Claude Code**

```sh
claude plugin marketplace update my-skills
claude plugin update my-skills@my-skills
```

버전별로 달라진 점은 [릴리스](https://github.com/Cjsghkd/my-skills/releases)에 있습니다.

[MIT 라이선스](LICENSE)
