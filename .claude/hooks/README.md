# .claude/hooks

## Purpose

The enforcement-layer scripts `.claude/settings.json` wires up as Claude
Code hooks — kept as standalone files (not inlined `node -e` one-liners in
`settings.json`) so they're readable, testable, and integrity-checked via
`.claude/harness.json`. See `AGENTS.md`'s "AI Harness" section for the full
behavioral description of each hook and the events they're wired to.

## Contents

- `protect-files.sh` — checks reads and writes, normalizes Windows paths, hard-blocks secret and credential files, and requires approval for governance and CI workflow writes.
- `block-no-verify.sh` — PreToolUse(Bash): blocks `--no-verify`/`-n`,
  hook-layer bypasses (`HUSKY=0`, `HUSKY_SKIP_HOOKS`, `core.hooksPath=…`),
  direct commits to `main`, force-pushes to `main`, `checkout`/`restore` of
  guard-layer files, and recursive-forced `rm` on source directories.
  Windows drive-letter paths (`C:\…`, `C:/…`) and quoted paths with spaces
  are normalised before the branch is judged, so worktree commits on feature
  branches pass. A strict `&&` chain (`cd <repo> && git commit`) is judged only
  by the directories git actually runs in, so it passes from a `main` checkout
  when the `cd` lands on a feature branch; anything looser keeps the starting
  directory as a candidate. A repo other than the project root is judged by its
  own branch, whatever the session's cwd. A heredoc commit message
  (`-m "$(cat <<'EOF' ...)"`), a quoted message spanning several lines
  (`-m "title\n\nbody"`, joined into one line before the chain is checked) and
  a trailing `| tail` keep the chain strict;
  `||`, `;`, a piped `cd`, or a `git` after a pipe do not.
- `block-no-verify.test.sh` — regression tests for the hook (run `bash .claude/hooks/block-no-verify.test.sh`).
- `user-prompt-guard.cjs` — reports injection phrases as advisory context and blocks embedded credentials (OWASP LLM02).
- `post-edit-typecheck.sh` — PostToolUse(Edit|Write): runs
  `tsc --noEmit --incremental` on TS edits, feedback-only.
- `post-edit-comment-check.sh` — PostToolUse(Edit|Write): flags
  change-narration comments and oversized (>5-line) comment blocks on TS
  edits, feedback-only. Patterns come from
  `.claude/comment-hygiene-patterns.txt`.
- `skill-usage-log.sh` — PostToolUse(Skill\_\_.\*): appends to
  `.claude/skill-usage.log`.
- `stop-checks.sh` — Stop: exits 0 when `stop_hook_active`; else runs
  `pnpm test --run`, exit 2 feeds failures back.
- `subagent-stop.sh` — SubagentStop: type-gates a subagent's uncommitted TS
  changes before it hands back control.
- `session-context.sh` — SessionStart (startup|resume|clear|compact):
  re-injects the always-on invariants (`AGENTS.md` is already loaded through
  the `CLAUDE.md` import).
- `verify.sh` — manual verification gate (`pnpm build && pnpm check &&
pnpm test`), not wired to a Claude Code hook event; run by hand after
  substantial changes. Distinct from `.claude/verify-harness.sh`, the
  harness integrity check of committed HEAD blobs, wired into `.husky/pre-push` and CI.

## Parent

[.claude](../README.md)
