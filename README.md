# my-skills

**English** · [한국어](README.ko.md)

Skills for Codex and Claude Code that build a change, review it and check it on a device.

```mermaid
flowchart LR
    M[Memo] -->|Needs design choices| P[my-oc-plan]
    M -->|Clear scope| S[my-oc-simple]
    S -.->|When you want it| R[my-oc-review]
    S -.->|When you want it| Q[my-oc-qa]
    R -->|Defects| F[Your fix]
    Q -->|Failures| F
    F -.->|Call again| R
    F -.->|Call again| Q
```

| Skill | When to use it | How far it goes |
| --- | --- | --- |
| [my-oc-plan](docs/my-oc-plan/README.md) | A feature that needs design choices or crosses several flows | Design, implementation, execution, code review and device checks for affected UI |
| [my-oc-simple](docs/my-oc-simple/README.md) | A small change with a clear expected result | Implementation and execution |
| [my-oc-review](docs/my-oc-review/README.md) | Reviewing a change, pull request or design | Defects and notes for fixing them. It never edits the code |
| [my-oc-qa](docs/my-oc-qa/README.md) | Running a change or checking it on a device | A result and screens for each criterion. It never edits the code |
| [my-pr](docs/my-pr/README.md) | Preparing a pull request | Proposed commits, a draft and publishing once you approve |

You can call review and qa on their own. If the current branch has a change made with my-oc-simple, they read its memo and acceptance criteria, including after a commit or in a new conversation. Fix what they find any way you like. The next call continues from the earlier result.

Call a skill as `$my-oc-simple` in Codex or `/my-skills:my-oc-simple` in Claude Code. The other skills work the same way.

## Install

You need Git and Node.js 20+. my-pr on its own only needs Git. Android device checks need some [extra setup](docs/my-oc-qa/README.md#setup).

**Codex** (a version with subagent support)

```sh
codex plugin marketplace add Cjsghkd/my-skills
codex plugin add my-skills@my-skills
```

If your client requires project roles, ask it to “Set up the my-oc-plan roles in this repository,” then start a new chat.

**Claude Code**

```sh
claude plugin marketplace add Cjsghkd/my-skills
claude plugin install my-skills@my-skills
```

After installing, open a new conversation in the project you want to change.

## Update

**Codex**

```sh
codex plugin marketplace upgrade my-skills
```

**Claude Code**

```sh
claude plugin marketplace update my-skills
claude plugin update my-skills@my-skills
```

See [Releases](https://github.com/Cjsghkd/my-skills/releases) for what changed in each version.

[MIT license](LICENSE)
