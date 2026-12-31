---
name: my-oc-simple
description: Make a small, bounded change with clear expected behavior, or resume a simple run. Start from acceptance criteria, implement and run the checks in Claude Code. Use my-oc-review and my-oc-qa separately for code review and device checks.
argument-hint: "[change memo or run ID]"
---

# My OC Simple

Coordinate in the user's language. Set `<skill>` to `${CLAUDE_SKILL_DIR}/../my-oc-plan` and run its Node scripts from the root of the user's target Git repository.

1. Save the original memo to a UTF-8 file. Start a new run with `node "<skill>/scripts/flow.mjs" init <id> "<memo-file>" claude simple`. To resume, read the stored host, mode and revision with `status <id>` and continue that mode in the original conversation. Older runs without a mode use plan. Runs marked `codex` or without a host belong in Codex.
2. Check the affected entry point and available tests. Record observable criteria and the array of device criterion IDs (`ui`, empty when none) in `criteria`. Give those criteria to the implementer as the agreed task. Send `status.planKey` with all work after criteria and use the same key in returned records.
3. Keep the main conversation's model and effort. Use the Agent tool with the plugin's installed `my-skills:<role>` types and their configured models and effort. Start a fresh `implement` agent for each implementation or fix. Load my-oc-qa for the `verify` step as described in the shared workflow, and fix and verify again when a check fails.
4. Only the main conversation writes stage records. Follow the [shared workflow](../my-oc-plan/references/workflow.md) and [record format](../my-oc-plan/references/records.md) for verification and the report. If a required agent or check is unavailable, show the incomplete report with the outstanding check.
5. Record `finish` once the build and the criteria outside `ui` pass, then stop. Leave code review and device checks to the user. Give the report link, the criteria in `status.pendingUi`, and one line saying my-oc-review and my-oc-qa can continue from this run. When resuming an older run whose `status` has no `stopsAt`, continue through the review and device steps of the shared workflow.

Change memo or resume request: $ARGUMENTS
