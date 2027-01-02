# AI harness reference

Rehomed from AGENTS.md, which keeps a short summary of the hooks and gates.

Hook scripts live in `.claude/hooks/` (not inlined in `settings.json`); `docs/harness.md`
is the full Protostar reference.

- PreToolUse(Read|Edit|Write): normalize Windows and relative paths; hard-block
  secret-file reads and writes (environment files except the blank templates,
  secret directories and certificate/credential files). Governance, gate config
  and CI/CD writes require human approval; their reads are allowed.
- PreToolUse(Bash): blocks hook bypasses, protected-branch force pushes,
  destructive guard edits and commands that read environment files.
- UserPromptSubmit: credential-shaped input is blocked; injection-phrase matches
  add advisory context so quoted security research can proceed.
- PostToolUse(Edit|Write): comment-hygiene feedback. PostToolUse(Skill): logs
  skill use to `.claude/skill-usage.log`.
- Stop: typechecks and tests uncommitted changes; exit 2 feeds failures back, at
  most three times, then reports `UNVERIFIED:`.
- SessionStart (startup|resume|clear|compact): prints the always-on invariants
  (`AGENTS.md` loads through the `CLAUDE.md` import).

`permissions`: `deny` covers secret reads and edits, bare shell interpreters and
irreversible operations (`rm -rf`, force push, `git reset --hard`,
`git clean -fd/-fx`, `git filter-branch`, ref deletion). `ask` gates `curl`,
`wget` and edits to AGENTS.md, CLAUDE.md, `settings.json` and `harness.json`.
`settings.json` has no broad `permissions.allow` list.

Git hooks (lefthook, `lefthook.yml`): pre-commit formats and lints staged files,
checks the lockfile, docs and `.env.example`, and scans for secrets when gitleaks
is installed; commit-msg enforces Conventional Commits; pre-push runs the
harness check, the merge gates and the tests related to the change. A clone
with `core.hooksPath` set runs none of these until it is unset (`pnpm install`
prints how).

CI (`ci.yml`) runs every gate in `.claude/gates.txt`; job list in
`.github/workflows/README.md`. Actions are pinned to commit SHAs.
`security.yml` runs gitleaks and the dependency gate `ci-gates.sh deps`
(advisories of any severity fail closed; expiring suppressions only in
`.claude/dep-audit-allow.txt`, at most 90 days). No CodeQL: code scanning needs
GitHub Advanced Security. `.github/dependabot.yml` is security-only.

Manifest: `.claude/harness.json`. `.claude/verify-harness.sh` checks the files it
lists against the committed blobs on pre-push and in CI; `regen-harness.sh` is
human-run only.

## Parent

[meta](README.md)
