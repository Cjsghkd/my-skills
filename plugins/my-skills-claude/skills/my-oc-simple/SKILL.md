---
name: my-oc-simple
description: Make a small, bounded change with clear expected behavior, or resume a simple run. Start from acceptance criteria and coordinate implementation, execution, two independent code reviews and UI checks in Claude Code.
argument-hint: "[change memo or run ID]"
---

# My OC Simple

Coordinate in the user's language. Set `<skill>` to `${CLAUDE_SKILL_DIR}/../my-oc-plan` and run its Node scripts from the root of the user's target Git repository.

1. Save the original memo to a UTF-8 file. Start a new run with `node "<skill>/scripts/flow.mjs" init <id> "<memo-file>" claude simple`. To resume, read the stored host, mode and revision with `status <id>` and continue that mode in the original conversation. Older runs without a mode use plan. Runs marked `codex` or without a host belong in Codex.
2. Check the affected entry point and available tests. Record observable criteria and the array of device criterion IDs (`ui`, empty when none) in `criteria`. Give those criteria to the implementer as the agreed task. Send `status.planKey` with all work after criteria and use the same key in returned records.
3. Keep the main conversation's model and effort. Use the Agent tool with the plugin's installed `my-skills:<role>` types and their configured models and effort. Start a fresh `implement` agent for each implementation or fix. Use `verify` for execution, and send the same revision and criteria to two distinct `my-skills:code-review` agents. Collect both judgments before sharing evidence of disagreement. Follow up with the original reviewers using SendMessage and their real agent IDs. When UI criteria apply, give the device agent the build, route and absolute tool path.
4. Only the main conversation writes stage records. Follow the [shared workflow](../my-oc-plan/references/workflow.md) and [record format](../my-oc-plan/references/records.md) for verification, review, device evidence and the report. If a required agent or check is unavailable, show the incomplete report with the outstanding check.

Change memo or resume request: $ARGUMENTS
