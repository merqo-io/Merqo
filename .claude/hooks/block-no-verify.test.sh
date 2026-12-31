#!/usr/bin/env bash
# Regression tests for block-no-verify.sh. Run: bash .claude/hooks/block-no-verify.test.sh
# Builds a throwaway repo (checkout on main) plus a feature-branch worktree under a path containing a
# space, then feeds the hook JSON inputs and asserts exit codes (0 = allowed, 2 = blocked).
set -u
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
hook="$here/block-no-verify.sh"
base=$(mktemp -d "${TMPDIR:-/tmp}/hook test XXXXXX")
trap 'rm -rf "$base"' EXIT

main="$base/main checkout"
wt="$base/work tree"
neutral="$base/neutral"
mkdir -p "$main" "$neutral"
git -C "$main" init -q -b main
git -C "$main" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
git -C "$main" worktree add -q -b feature/x "$wt"

to_win() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }
to_mixed() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }
to_posix() { if command -v cygpath >/dev/null 2>&1; then cygpath -u "$1"; else printf '%s' "$1"; fi; }

fail=0
# usage: check <expected exit> <name> <hook cwd> <command>
check() {
  local want=$1 name=$2 cwd=$3 command=$4 json got
  json=$(CWD="$cwd" CMD="$command" node -e "process.stdout.write(JSON.stringify({cwd:process.env.CWD,tool_input:{command:process.env.CMD}}))")
  printf '%s' "$json" | CLAUDE_PROJECT_DIR="$(to_posix "$main")" bash "$hook" >/dev/null 2>&1
  got=$?
  if [ "$got" -eq "$want" ]; then echo "ok   $name"; else echo "FAIL $name (want $want, got $got)"; fail=1; fi
}

wt_win=$(to_win "$wt");   wt_mixed=$(to_mixed "$wt");   wt_posix=$(to_posix "$wt")
mn_win=$(to_win "$main"); mn_mixed=$(to_mixed "$main"); mn_posix=$(to_posix "$main")

# Worktree on a feature branch: allowed.
check 0 "allow: git -C mixed-slash path"       "$neutral" "git -C \"$wt_mixed\" commit -m \"msg here\""
check 0 "allow: git -C posix /c/ path"         "$neutral" "git -C \"$wt_posix\" commit -m \"msg here\""
check 0 "allow: git -C backslash path"         "$neutral" "git -C \"$wt_win\" commit -m \"msg here\""
check 0 "allow: cd mixed-slash && git commit"  "$wt"      "cd \"$wt_mixed\" && git commit -m \"msg here\""
check 0 "allow: cd backslash && git commit"    "$wt"      "cd \"$wt_win\" && git commit -m \"msg here\""
check 0 "allow: bare commit, Windows-form cwd" "$wt_win"  "git commit -m \"msg here\""
check 0 "allow: git -C absolute from main cwd" "$main"    "git -C \"$wt_mixed\" commit -m \"msg here\""

# Checkout on main: still blocked.
check 2 "block: git -C mixed-slash path"       "$neutral" "git -C \"$mn_mixed\" commit -m \"msg here\""
check 2 "block: git -C posix /c/ path"         "$neutral" "git -C \"$mn_posix\" commit -m \"msg here\""
check 2 "block: git -C backslash path"         "$neutral" "git -C \"$mn_win\" commit -m \"msg here\""
check 2 "block: cd mixed-slash && git commit"  "$neutral" "cd \"$mn_mixed\" && git commit -m \"msg here\""
check 2 "block: cd backslash && git commit"    "$neutral" "cd \"$mn_win\" && git commit -m \"msg here\""
check 2 "block: bare commit, Windows-form cwd" "$mn_win"  "git commit -m \"msg here\""

# A cd target that cannot be resolved keeps the project-root (main) fallback.
check 2 "block: cd to unresolvable target"     "$wt"      "cd \"\$SOMEWHERE\" && git commit -m x"

# A strict && chain only reaches git after every cd before it succeeded, so a protected cwd drops out.
nl=$'\n'
q_wt="\"$wt_mixed\""
q_mn="\"$mn_mixed\""
check 0 "allow: strict chain cd feature && commit from main cwd"   "$main" "cd $q_wt && git commit -m x"
check 0 "allow: strict chain add && commit with 2>&1"              "$main" "cd $q_wt && git add -A && git commit -m x 2>&1"
check 0 "allow: strict chain true && cd && push -f HEAD"           "$main" "true && cd $q_wt && git push -f origin HEAD"
check 2 "block: strict chain cd feature && cd main && commit"      "$main" "cd $q_wt && cd $q_mn && git commit -m x"
check 2 "block: strict chain cd feature && git -C main commit"     "$main" "cd $q_wt && git -C $q_mn commit -m x"
# Anything short of a strict chain of literal cds keeps the protected cwd a candidate.
check 2 "block: cd feature || commit"                              "$main" "cd $q_wt || git commit -m x"
check 2 "block: subshell cd feature && commit"                     "$main" "(cd $q_wt && git commit -m x)"
check 2 "block: command cd inside chain"                           "$main" "cd $q_wt && command cd $q_mn && git commit -m x"
check 2 "block: env -C inside chain"                               "$main" "cd $q_wt && env -C $q_mn git commit -m x"
check 2 "block: assignment before git in chain"                    "$main" "cd $q_wt && x=1 git commit -m x"
check 2 "block: second line commit after chain"                    "$main" "cd $q_wt && git commit -m x${nl}git commit -m y"
check 2 "block: cd to missing dir && commit"                       "$main" "cd nosuch && git commit -m x"

# A hook cwd that does not exist must not weaken any check.
check 2 "block: missing cwd, --no-verify"      "C:\\nonexistent dir" "git commit --no-verify -m x"
check 2 "block: missing cwd, -n"               "C:\\nonexistent dir" "git commit -n -m x"
check 2 "block: missing cwd, bare commit (project root on main)" "C:\\nonexistent dir" "git commit -m x"

# Pre-existing protections.
check 2 "block: --no-verify"                   "$wt"      "git commit --no-verify -m x"
check 2 "block: force push to main"            "$wt"      "git push --force origin main"
check 2 "block: bash -c wrapper"               "$wt"      "bash -c \"git commit --no-verify -m x\""

# A different repo than the project root: its branch decides, whatever the session cwd (a main checkout).
other_main="$base/other main"
other_feat="$base/other feat"
mkdir -p "$other_main" "$other_feat"
git -C "$other_main" init -q -b main
git -C "$other_main" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
git -C "$other_feat" init -q -b feat/y
git -C "$other_feat" -c user.name=t -c user.email=t@t commit -q --allow-empty -m init
of_mixed=$(to_mixed "$other_feat"); of_win=$(to_win "$other_feat")
om_mixed=$(to_mixed "$other_main")
hd=$'-m "$(cat <<\'EOF\'\nmsg\nEOF\n)"'

check 0 "allow: other repo feature, git -C"                 "$main" "git -C \"$of_mixed\" commit -m x"
check 0 "allow: other repo feature, cd && commit"           "$main" "cd \"$of_mixed\" && git commit -m x"
check 0 "allow: other repo feature, bare commit from cwd"   "$of_win" "git commit -m x"
check 0 "allow: other repo feature, cd && commit heredoc"   "$main" "cd \"$of_mixed\" && git commit $hd"
check 0 "allow: other repo feature, git -C commit heredoc"  "$main" "git -C \"$of_mixed\" commit $hd"
check 0 "allow: other repo feature, cd && commit | tail"    "$main" "cd \"$of_mixed\" && git commit -m x 2>&1 | tail -3"
check 2 "block: other repo main, git -C"                    "$main" "git -C \"$om_mixed\" commit -m x"
check 2 "block: other repo main, cd && commit"              "$main" "cd \"$om_mixed\" && git commit -m x"
check 2 "block: other repo main, cd && commit heredoc"      "$main" "cd \"$om_mixed\" && git commit $hd"
check 2 "block: other repo main, cd && commit | tail"       "$main" "cd \"$om_mixed\" && git commit -m x 2>&1 | tail -3"
check 2 "block: heredoc commit from main cwd"               "$main" "git commit $hd"
check 2 "block: piped cd is a subshell, main cwd stays"     "$main" "cd \"$of_mixed\" | cat && git commit -m x"
check 2 "block: git after pipe not followed"                "$main" "cd \"$of_mixed\" && echo | git commit -m x"
check 2 "block: || keeps protected cwd a candidate"         "$main" "cd \"$of_mixed\" || git commit -m x"

# A multi-line quoted message must not make a strict && chain look multi-command.
ml=$'-m "title\n\nbody line"'
mlq=$'-m \'title\n\nbody (x)\''
check 0 "allow: other repo feature, cd && commit multi-line -m"   "$main" "cd \"$of_mixed\" && git commit $ml"
check 0 "allow: other repo feature, cd && add && commit multi-line" "$main" "cd \"$of_mixed\" && git add -A && git commit $ml"
check 0 "allow: other repo feature, cd && commit single-quoted multi-line" "$main" "cd \"$of_mixed\" && git commit $mlq"
check 0 "allow: other repo feature, git -C commit multi-line -m"  "$main" "git -C \"$of_mixed\" commit $ml"
check 2 "block: other repo main, cd && commit multi-line -m"     "$main" "cd \"$om_mixed\" && git commit $ml"
check 2 "block: bare commit multi-line -m from main cwd"         "$main" "git commit $ml"
check 2 "block: multi-line -m then --no-verify"                  "$of_win" "git commit $ml --no-verify"
check 2 "block: commit on main after multi-line echo"            "$main" "echo \"a${nl}b\" && git commit -m x"
check 2 "block: unterminated quote keeps newline boundaries"     "$main" "cd \"$of_mixed\" && echo it's${nl}git commit -m x"
check 2 "block: LEFTHOOK=0"                      "$wt"      "LEFTHOOK=0 git commit -m x"
check 2 "block: LEFTHOOK_EXCLUDE"              "$wt"      "LEFTHOOK_EXCLUDE=lint git push"
check 2 "block: GIT_CONFIG_COUNT"              "$wt"      "GIT_CONFIG_COUNT=0 git commit -m x"
check 2 "block: checkout lefthook.yml"         "$wt"      "git checkout origin/main -- lefthook.yml"
check 0 "allow: LEFTHOOK=1"                    "$wt"      "LEFTHOOK=1 git commit -m x"

exit "$fail"
