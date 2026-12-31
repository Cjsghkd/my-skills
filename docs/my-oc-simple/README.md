# my-oc-simple

[All skills](../../README.md) · **English** · [한국어](README.ko.md)

Use simple when the affected behavior is known and you can describe the expected result. Suitable changes include fixing one validation condition or updating a screen's empty-state text. If the change crosses several flows or requires comparing designs, use [my-oc-plan](../my-oc-plan/README.md).

```mermaid
flowchart LR
    A[Memo] --> B[Acceptance criteria]
    B --> C[Implementation]
    C --> D[Build and checks]
    D -->|Fail| C
    D -->|Pass| E[Local report]
    E -.->|When you want it| F[my-oc-review · my-oc-qa]
```

## Start

[Install the plugin](../../README.md#install), then invoke the skill in the target Git repository with a change memo.

**Codex**

> $my-oc-simple Change the empty drafts message to “No drafts yet”. Keep the list view for existing drafts.

**Claude Code**

> /my-skills:my-oc-simple Change the empty drafts message to “No drafts yet”. Keep the list view for existing drafts.

## What happens

1. Record the acceptance criteria first. For this example the empty list must show the new message, and a populated list must still show its drafts. Identify the outcomes that need a device check.
2. A fresh implementer inspects the affected code, applies the change and records its diff. A verifier executes the checks on that revision. If a check fails, a fresh implementer fixes it and the checks run again.
3. The run finishes when the build and checks pass. Criteria that need a device stay marked as pending.
4. Open `.flow/<id>/report/index.html` for criteria, evidence, code changes and outstanding checks. Resume in the original conversation with `$my-oc-simple Resume <id>` or `/my-skills:my-oc-simple Resume <id>`. The saved mode determines the next stage. Runs started in an earlier version continue through their original review and device steps.

## Review and device checks

Call [my-oc-review](../my-oc-review/README.md) or [my-oc-qa](../my-oc-qa/README.md) without a target when you want them. They find the change finished on the current branch and read its memo and criteria, including after a commit or in a new conversation. A criterion that passes on a device is no longer pending until the code changes again. Fix a problem with my-oc-simple or any other way, then call either skill again. `my-oc-review` looks only at what changed since, and `my-oc-qa` adds the next round to the same page.

[Example simple report (Korean)](../../examples/greeting-simple.html) · [Shared models and roles](../my-oc-plan/README.md#models-and-reasoning-effort-by-stage) · [MIT license](../../LICENSE)
