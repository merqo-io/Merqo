# .claude/hooks

## Purpose

The enforcement-layer scripts `.claude/settings.json` wires up as Claude
Code hooks — kept as standalone files (not inlined `node -e` one-liners in
`settings.json`) so they're readable, testable, and integrity-checked via
`.claude/harness.json`. See `AGENTS.md`'s "AI Harness" section for the full
behavioral description of each hook and the events they're wired to.

## Contents

- `protect-files.sh`: PreToolUse(Read|Edit|Write): normalizes Windows paths, hard-blocks secret and credential files, and requires approval for governance, gate config and CI workflow writes.
- `block-no-verify.sh`: PreToolUse(Bash): blocks `--no-verify`/`-n`, hook-layer bypasses (`HUSKY=0`, `LEFTHOOK=0`, `GIT_CONFIG_*`, `core.hooksPath`), direct commits and force-pushes to `main`, `checkout`/`restore` of guard-layer files, and recursive-forced `rm` on source directories. Windows and quoted paths are normalised before the branch is judged. A strict `&&` chain (`cd <repo> && git commit`) is judged only by the directories git runs in; anything looser keeps the starting directory as a candidate.
- `block-no-verify.test.sh`: regression tests for that hook.
- `block-env-access.sh`: PreToolUse(Bash): blocks commands that read or copy environment files.
- `user-prompt-guard.cjs`: UserPromptSubmit: injection phrases add advisory context; embedded credentials block the prompt.
- `post-edit-comment-check.sh`: PostToolUse(Edit|Write): flags change-narration comments and oversized comment blocks, feedback-only.
- `skill-usage-log.sh`: PostToolUse(Skill): appends to `.claude/skill-usage.log`.
- `stop-checks.sh`: Stop: typechecks and runs the tests of uncommitted changes within `STOP_GATE_LIMIT` seconds; exit 2 forces a fix, at most three times, then it reports `UNVERIFIED:`.
- `session-context.sh`: SessionStart: re-injects the always-on invariants.
- `lib-stdin.sh`, `lib-json.sh`: bounded stdin read and JSON parsing shared by the hooks.
- `verify.sh`: manual `pnpm build && pnpm check && pnpm test`, not wired to any event.

## Parent

[.claude](../README.md)
