# my-oc-simple

[All skills](../../README.md) · **English** · [한국어](README.ko.md)

Use simple when the affected behavior is known and you can describe the expected result. Suitable changes include fixing one validation condition or updating a screen's empty-state text. If the change crosses several flows or requires comparing designs, use [my-oc-plan](../my-oc-plan/README.md).

## Start

Both modes come with the same plugin and roles. Follow the [installation instructions](../my-oc-plan/README.md#install) for your client. In the target Git repository, invoke the skill with a change memo.

**Codex**

> $my-oc-simple Change the empty drafts message to “No drafts yet”. Keep the list view for existing drafts.

**Claude Code**

> /my-skills:my-oc-simple Change the empty drafts message to “No drafts yet”. Keep the list view for existing drafts.

## What happens

1. Record the acceptance criteria first. For this example the empty list must show the new message, and a populated list must still show its drafts. Identify the outcomes that need a device check.
2. A fresh implementer inspects the affected code, applies the change and records its diff. A verifier executes the checks on that revision.
3. Two independent code reviewers inspect the same revision. UI criteria are checked on the same build. Accepted findings go to a fresh implementer and the affected checks run again.
4. Open `.flow/<id>/report/index.html` for criteria, evidence, code changes, review results and outstanding checks. Resume in the original conversation with `$my-oc-simple Resume <id>` or `/my-skills:my-oc-simple Resume <id>`. The saved mode determines the next stage.

[Example simple report (Korean)](../../examples/greeting-simple.html) · [Shared models and roles](../my-oc-plan/README.md#models-and-reasoning-effort-by-stage) · [MIT license](../../LICENSE)
