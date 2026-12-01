# .claude

Claude Code project configuration for merqo — hooks, skills, and the
templateCentral harness manifest. See `AGENTS.md`'s "AI Harness" section for
the full behavioral description of every hook and gate; this file is just a
map of what lives where.

## Contents

- `deps-gate.sh` + `dep-audit-allow.txt`: the fail-closed dependency-audit gate
  run by `security.yml`, and its expiring advisory allowlist.

- `settings.json` — hook wiring (PreToolUse/PostToolUse/Stop/SubagentStop/
  SessionStart) and `permissions.allow/ask/deny`.
- `hooks/` — the scripts `settings.json` wires up: `protect-files.sh`,
  `block-no-verify.sh` (judges a commit in another repo's worktree by that
  repo's own branch, including when the
  commit message spans several lines), `user-prompt-guard.cjs`, `post-edit-typecheck.sh`,
  `post-edit-comment-check.sh`, `stop-checks.sh`,
  `subagent-stop.sh`, `session-context.sh`, `skill-usage-log.sh`.
- `comment-hygiene-patterns.txt` — the change-narration/ticket-reference
  regex list shared by `post-edit-comment-check.sh`,
  `.husky/lib/comment-hygiene.sh`, and CI's `comment-hygiene` job (each
  reads it at runtime rather than hardcoding its own copy).
- `skills/` — project-local skills (`next-verify`, `supabase-migrate`) that
  templateCentral's own skill set doesn't cover (this repo's data layer is
  Supabase, not Drizzle).
- `harness.json` — the templateCentral-seeded-file manifest (`origin_hash`
  per file, `templatecentral_version`), checked by `verify-harness.sh` on
  pre-push and in CI against committed HEAD blobs. The AGENTS.md entry was re-blessed after
  its content moved into docs/ (only its first 30 lines are injected at session start).
  The baseline is re-blessed by a human whenever a tracked file changes (e.g. the `ci.yml` readme-freshness CHANGELOG exemption).
- `verify-harness.sh` / `regen-harness.sh` — drift check / human-run baseline
  regen for the files listed in `harness.json`.

## Parent

[merqo](../README.md)
