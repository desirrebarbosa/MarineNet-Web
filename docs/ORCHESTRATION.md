# Orchestration

How the specs in `docs/specs/` are built. Three roles, each on a fixed model:

| Role | Model | Agent file | Does | Never does |
|---|---|---|---|---|
| **Architect** | Opus | `.claude/agents/architect.md` | Writes specs, plans the waves, dispatches builders and fetchers, reviews every PR against its spec, merges. | Writes feature code itself, except one-line review fixes. |
| **Builder** | Sonnet | `.claude/agents/builder.md` | Builds one spec on its own branch, tests it, pushes it, opens the PR. | Touches files outside its spec, merges, or force-pushes someone else's branch. |
| **Fetcher** | Haiku | `.claude/agents/fetcher.md` | Read-only lookups: reads code, docs, other repos (`gh api`), versions, file existence. Reports facts with quotes. | Edits files, makes decisions. |

## Rules

1. **One spec, one branch, one PR.** The branch is `spec/NN-name`, and the PR title is `spec NN: <title>`.
2. Builders work in an isolated git worktree, so parallel builds never share a working tree.
3. The PR body lists every acceptance criterion with how it was checked, plus anything the builder could not verify.
4. **Review happens after everything is built.** The architect reviews all PRs together against their specs and the approved design (`design/marinenet-design.html`). A PR that is not up to standard goes back to a builder with a numbered list of fixes, then gets re-reviewed.
5. **Merge when every PR is up to standard**, in dependency order, with merge commits (not squash), so stacked branches stay valid. Delete each branch after its merge, and GitHub retargets the PRs stacked on it to `main`.
6. Never merge a PR whose checks fail. Never force-push `main`.

## Dependency graph and waves

```
specs (the specs themselves)
├── 01-foundation ─┬── 03-curated-data ─┬── 04-home
│                  │                    └── 05-predict
│                  ├── 06-about
│                  └── 07-performance
├── 02-api
└── 08-deployment
```

- **Wave 1** (parallel): 01, 02, 08.
- **Wave 2** (after 01 is pushed): 03, 06, 07.
- **Wave 3** (after 03 is pushed): 04, 05.
- **Review**: all PRs.
- **Merge order**: specs → 01 → 02 → 08 → 03 → 06 → 07 → 04 → 05.

## PR bases

Each PR targets the branch it was built on (`spec/03` targets `spec/01`, for example), so its diff shows only its own work. When the parent merges into `main` and its branch is deleted, GitHub retargets the child to `main`.

## Running it

From Claude Code in this repo, ask the architect (the main session on Opus) to "run the orchestration". It dispatches the builders and fetchers through the Agent tool with the model each role names, waits for each wave, then reviews and merges.
