# my-oc-review

[All skills](../../README.md) · **English** · [한국어](README.ko.md)

Find the defects worth fixing in a change, pull request or design. Reviewers work without seeing each other's findings, fresh refuters try to break each one, and an arbiter decides when the refuters disagree. The skill never edits the code.

```mermaid
flowchart TD
    A[Change and memo] --> B{Choose a mode}
    B -->|Basic| C[2 reviewers]
    B -->|Precise| D[4 reviewers]
    C --> E[Refute<br>Does it happen? · Is it already handled?]
    D --> E
    E -->|Split verdict| F[Arbiter]
    E --> G[Result]
    F --> G
    G -.->|Fix and call again| B
```

## Use

[Install the plugin](../../README.md#install) and call the skill in the target repository.

| What you want | Command |
| --- | --- |
| Review the change you just made | `$my-oc-review` |
| Review the difference from another branch | `$my-oc-review Review this against develop` |
| Name the mode up front | `$my-oc-review Do a precise review` |

In Claude Code, start with `/my-skills:my-oc-review` instead of `$my-oc-review`. Without a target, the skill looks for a change made with my-oc-simple on the current branch and reads its memo and acceptance criteria. If there is none, it reviews local changes, then the difference from the default branch.

## Modes

The skill asks for a mode every time it starts. It recommends precise when at least 400 lines of code changed or a changed file deals with sign-in, payment or stored data. If your request names the mode, it does not ask.

| Mode | Reviewers | Focuses |
| --- | --- | --- |
| Basic | 2 | Requirements and correctness / failure cases, lifecycle, data and security |
| Precise | 4 | Requirements and correctness / failure cases / lifecycle and concurrency / data and security |

## What happens

1. **Find.** Each reviewer looks for defects within one focus. Only findings with the same cause are merged.
2. **Refute.** One fresh refuter checks whether the problem really happens. Another checks whether it is already handled or was requested. A single refuter covers both questions for low-severity findings.
3. **Break ties.** When the two verdicts differ, a fresh arbiter decides without seeing them.
4. **Look for repeats.** When an accepted defect is easy to copy, the skill searches the same change for more of it.

A review with a missing verdict does not finish. If it is interrupted, the next call continues with what is left. The [model table](../my-oc-plan/README.md#models-and-reasoning-effort-by-stage) lists the model for each role.

## Reading the result

| Group | Meaning |
| --- | --- |
| Accepted | A defect that survived refutation, with a note for fixing it |
| For you to decide | Behavior that matches the request but needs a conscious choice |
| Unverified | A finding the code alone could not settle |
| Rejected | A finding judged not to be a defect, and why |

## After a fix

Fix the code any way you like and call the skill again. It checks whether each earlier finding is resolved and reviews only what changed since. New findings go through the same refutation. If the code has not changed, it shows the last result again. Records stay in `.flow`, which Git ignores, so a new conversation can continue from them.

my-oc-plan runs its own code review, so you do not need to call this skill for it.

[Skill instructions](../../plugins/my-skills/skills/my-oc-review/SKILL.md) · [Judging rules](../../plugins/my-skills/skills/my-oc-review/references/judging.md) · [MIT license](../../LICENSE)
