# my-pr

[All skills](../../README.md) · **English** · [한국어](README.ko.md)

Prepare a pull request from the current Git branch. The skill proposes commits for local edits, drafts a title and body using the repository’s conventions, and can publish the approved PR.

## Install

The skill uses Git. To publish a PR, use an authenticated tool for your Git provider, such as GitHub CLI for GitHub.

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

## Use

Open a chat in the target repository and run one of these commands from your working branch.

| Client | Command |
| --- | --- |
| Codex | `$my-pr develop` |
| Claude Code | `/my-skills:my-pr develop` |

Omit `develop` to choose the base branch during the conversation. To prepare a release PR, specify the project’s release target, for example `$my-pr release`.

1. **Review work and commits.** The skill compares the current branch with the selected base. It proposes commit messages and groups local changes by task, including separate changes within the same file. It shows the push destination and pending commits when a push is needed. Committing and pushing each require approval.
2. **Review release scope.** For a release PR, the skill groups changes by merged PR since the last confirmed release. If the baseline is unclear, it asks for it alongside a provisional draft.
3. **Preview the PR.** The preview shows the repository, branches, title, full body using the project template, and PR settings together. It uses your signed-in account as assignee and suggests labels based on the related issue and similar PRs. It shows the source of issue, ticket, or document references, how they appear in the body, and which issues to link in GitHub’s `Development` sidebar. It asks about required references that are unclear.
4. **Choose reviewers.** The same preview lists candidate user and team handles from code ownership and previous PRs, with a reason for each. Reviewers you already specified appear as selected. You can select multiple candidates, enter another handle, or choose “No direct review request.” Automatic review requests from repository rules are shown separately.
5. **Approve the final PR.** The skill shows the title, full body, selected reviewers, and other settings before asking for approval to publish. After creation, it returns the PR link and reports which settings were applied.

[Skill instructions](../../plugins/my-skills/skills/my-pr/SKILL.md) · [MIT license](../../LICENSE)
