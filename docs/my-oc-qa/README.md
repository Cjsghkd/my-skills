# my-oc-qa

[All skills](../../README.md) · **English** · [한국어](README.ko.md)

Run a change or build and mark each criterion as passed, failed or unverified, with evidence. Screens from the device appear on a page you open once. The skill never edits the code.

```mermaid
flowchart LR
    A[Criteria] --> B[Run on a device]
    B --> C[Results page]
    C -->|Failure| D[Fix it your way]
    D -.->|Call again| B
```

## Setup

[Install the plugin](../../README.md#install). To check an Android device or emulator you also need:

- Node.js 22.12+ and the Android SDK
- [agent-device](https://github.com/callstack/agent-device) 0.21.47: `npm install -g agent-device@0.21.47`
- A device with USB debugging authorized, or an emulator

The first check installs two agent-device helper apps on the device for reading the screen and entering text.

## Use

**Codex**

> $my-oc-qa Check in the test build that my draft is still there after I reopen the app

**Claude Code**

> /my-skills:my-oc-qa Check in the test build that my draft is still there after I reopen the app

Without criteria, the skill continues an unfinished check. If there is none, it takes the criteria still waiting for a device from a my-oc-simple change on the current branch. It presses buttons that affect real data, such as paying, deleting or sending a message, only when you allow it.

## Results page

Each project has one page, `.flow/qa.html`. Open it once and it updates within about a second without a reload. This example checks a profile photo change on a Galaxy S9+. The page is currently in Korean.

**Round 1.** Two of the three criteria failed. Switching from a chosen photo to the default image disables the Save button. The red frame marks the screen where the check stopped, and the page includes a note anyone can use for the fix.

![Round 1 of the results page: one pass and two failures. The Save button is disabled on the third screen, after the default image is applied](images/round-1-fail.png)

**Round 2.** After the app was fixed and installed again, every criterion passed. Select the round 1 button to see the screens from before the fix.

![Round 2 of the results page: three passes. The Save button is enabled at the same step](images/round-2-pass.png)

If the skill cannot open a browser in your environment, it gives you a link.

## Checking again after a fix

Fix the code any way you like and call the skill again. The same page gets another round.

- It starts with the criteria that failed and those the fix affects. Ask for all of them if you want a full pass.
- Criteria not yet rechecked since the code changed are counted separately as passed or failed before the edit. This also happens when an unrelated file such as a README changes.
- For Android apps, the page shows the installed version and install time, and tells you when it is the same app as in the previous round.
- You can reword or drop criteria midway. Earlier rounds keep the wording they were checked with.

## Saving routes you repeat

A route pairs a **user action with its expected outcome**. Restoring and deleting a draft are separate routes even though they use the same screen. A route saved in Codex can be replayed in Claude Code and vice versa.

- **Existing route.** If the starting conditions and final assertion match, it is replayed once on the current build.
- **New route.** Operating the app through agent-device records the steps to a file. The recording is replayed twice from the same starting state, on the same device and revision. Only a route that passes both times is saved to `docs/flows/<screen>/<action>.ad`. Later replays run without AI.
- **Failed replay.** If the device or account state caused it, restore the environment. For a product defect, replay the same route on the fixed build. When the UI changed on purpose, a new route is checked twice before it replaces the old one. Clipping and overlap are judged from a capture.

Text you enter is stored in the route file as is. Sign in before recording starts.

[Skill instructions (Korean)](../../plugins/my-skills/skills/my-oc-qa/SKILL.md) · [Device procedure (Korean)](../../plugins/my-skills/skills/my-oc-qa/references/device.md) · [MIT license](../../LICENSE)
