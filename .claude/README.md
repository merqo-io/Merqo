# .claude

Claude Code project configuration for merqo — hooks, skills, and the
Protostar harness manifest. See `AGENTS.md`'s "AI Harness" section for
the full behavioral description of every hook and gate; this file is just a
map of what lives where.

## Contents

- `harness.json`: the Protostar manifest (version, stack, route and `seeded_files` with a sha256 `origin_hash` per file), checked by `verify-harness.sh` against committed HEAD blobs.
- `verify-harness.sh` / `regen-harness.sh`: harness integrity and gate-wiring check (CI and `pre-push`) / human-run re-blessing of the recorded hashes.
- `ci-gates.sh` and `gates.txt`: the merge gates CI runs, and the list of which gates must run where.
- `gate-baseline.txt`: findings that predate the gates; only new ones fail.
- `dep-audit-allow.txt`: expiring advisory allowlist for `ci-gates.sh deps`.
- `allowed-licences.txt`, `licence-exceptions.txt`, `registry-hosts.txt`, `release-age-exclude.txt`, `change-size-exclude.txt`, `bundle-budget.txt`, `test-count.txt`: the gates' allow-lists and budgets.
- `review-checklist.txt`, `review-checklist-stack.txt`, `agents/`: the pre-merge review.
- `harness-reviewed.txt`, `seeded-paths.txt`: which seeded files are kept local, and what the refresh seeded.
- `deps-gate.sh`: production-only, high/critical audit; no workflow runs it.
- `comment-hygiene-patterns.txt`: the change-narration pattern list read by `hooks/post-edit-comment-check.sh`, `.husky/lib/comment-hygiene.sh`, `scripts/check-comments.sh` and CI's `comment-hygiene` job.
- `settings.json`: wires each hook to a Claude Code event and sets `permissions`.
- `hooks/`: the lifecycle scripts (`hooks/README.md`).
- `skills/`: project skills (`next-verify`, `skill-audit`, `supabase-migrate`, `test-consolidate`).

`.harness-base/` mirrors the seeded harness files as an upstream comparison snapshot; it is not a runtime guard and holds no READMEs.

The plugin version is `protostar_version` in `harness.json`; line 1 of `AGENTS.md` carries the harness schema marker.

## Parent

[merqo](../README.md)
