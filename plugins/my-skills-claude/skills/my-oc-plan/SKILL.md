---
name: my-oc-plan
description: Develop a feature with architectural choices or changes across several user flows, or resume a plan run. Coordinate independent designs, plan and code reviews, execution and device checks in Claude Code.
argument-hint: "[feature memo or run ID]"
---

# My OC Plan

Coordinate the run in the current conversation, using the user's language. Follow the [workflow](references/workflow.md) and [stage record format](references/records.md). Set `<skill>` to `${CLAUDE_SKILL_DIR}`. Run the bundled Node scripts from the root of the user's target Git repository and quote paths.

- For a new run, save the original memo to a UTF-8 file, choose a short task ID, and run `node "<skill>/scripts/flow.mjs" init <id> "<memo-file>" claude plan`. To resume, first check the saved host, mode and current revision with `status <id>`. Follow the stored mode. Older runs without a mode use plan. Resume the original Claude conversation for reviewer follow-ups. Runs marked `codex` and legacy runs without a host started in Codex. Verified project routes can be replayed from either host.
- Use the Agent tool from this conversation. Select the installed subagent type `my-skills:<role>`, using `plan-review` and `code-review` for the workflow's `plan_review` and `code_review`. Leave the main session's model and effort as selected. Let each plugin agent's definition supply its model and effort.
- Invoke two distinct design agents with the same source inputs. Load my-oc-review for plan and code review and my-oc-qa for execution and device checks as described in the shared workflow. Use the real returned agent IDs in stage records.
- Resume designer A for plan synthesis and each original reviewer for follow-ups using SendMessage with its ID. Every implementation or fix uses a fresh agent. When a required agent or its original context is unavailable, return the incomplete report and identify the missing check.
- Only the main conversation writes stage records, in order. Give the device agent the absolute path to this package's tools and the relevant project route. Read the device guide only for UI changes. Record elapsed time and usage only where the host exposes measurements attributable to that stage.

Feature memo or resume request: $ARGUMENTS
