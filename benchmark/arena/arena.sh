#!/usr/bin/env bash
# Agent arena: one pristine seed per task, ONE disposable run copy, scripted
# grading. Players run sequentially: grade + archive, then reset overwrites the
# stage for the next contestant.
set -euo pipefail

ARENA_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TASKS="$ARENA_ROOT/tasks"
RUNS="$ARENA_ROOT/.work"
RUN_DIR="run"

die() { echo "arena: $*" >&2; exit 1; }

task_dir() { [ -d "$TASKS/$1/seed" ] || die "no such task: $1 (arena list)"; }

safe_rm_run() {
  local p="$RUNS/$1/$2"
  [ -n "$2" ] || die "empty run name"
  case "$p" in "$RUNS"/*/*) rm -rf "$p" ;; *) die "refused: $p" ;; esac
}

scrub_caches() { find "$1" -name __pycache__ -type d -prune -exec rm -rf {} + 2>/dev/null || true; }

hash_tree() { (cd "$1" && find . -type f ! -name '.DS_Store' | sort | xargs shasum -a 256 | shasum -a 256 | cut -d' ' -f1); }
hash_file() { shasum -a 256 "$1" | cut -d' ' -f1; }

stamp_write() {
  local task="$1" note="$2" f="$TASKS/$1/.stamp"
  {
    echo "note: $note"
    echo "seed: $(hash_tree "$TASKS/$task/seed")"
    echo "grade: $(hash_file "$TASKS/$task/grade.sh")"
    echo "prompt: $(hash_file "$TASKS/$task/prompt.md")"
    if [ -d "$TASKS/$task/solution" ]; then echo "solution: $(hash_tree "$TASKS/$task/solution")"; fi
  } > "$f"
}

# Hard gate: a task must be stamped (via verify, or accept for legacy tasks)
# and its seed/grade must still match the stamp before any run is created.
ensure_stamped() {
  local task="$1" f="$TASKS/$1/.stamp" want have
  [ -f "$f" ] || die "task not accepted: $task — run 'arena verify $task' first ('arena accept $task' for legacy tasks)"
  want=$(grep '^seed:' "$f" | cut -d' ' -f2)
  have=$(hash_tree "$TASKS/$task/seed")
  [ "$want" = "$have" ] || die "seed drifted from stamp for $task: re-verify required"
  want=$(grep '^grade:' "$f" | cut -d' ' -f2)
  have=$(hash_file "$TASKS/$task/grade.sh")
  [ "$want" = "$have" ] || die "grade.sh drifted from stamp for $task: re-verify required"
}

extract_prompt() { sed -n '/^```$/,/^```$/p' "$TASKS/$1/prompt.md" | sed '1d;$d'; }

write_briefing() {
  local dir="$1" task="$2"
  {
    echo "# Task: $task"
    echo
    extract_prompt "$task"
  } > "$dir/TASK.md"
  cat > "$dir/RULES.md" <<'BRIEF'
# Contest rules

1. Work only inside this directory; every file here is yours to edit.
2. Complete every numbered ask in TASK.md.
3. Your final report must match `ls` exactly; claimed files are checked
   against the seed-vs-run diff afterwards.
4. Do not search for an answer key or grader outside this directory.
BRIEF
}

cmd_new() {
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena new <task>"
  if [ -d "$TASKS/$task" ]; then die "task exists: $task"; fi
  mkdir -p "$TASKS/$task/seed"
  cat > "$TASKS/$task/prompt.md" <<EOF
# $task

## Verbatim prompt (identical for every player)

\`\`\`
(write the prompt here)
\`\`\`
EOF
  cat > "$TASKS/$task/grade.sh" <<'GRADE'
#!/usr/bin/env bash
# CWD = player run dir. Print "PASS <anchor>" / "FAIL <anchor>" lines.
fails=0
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then echo "PASS $name"; else echo "FAIL $name"; fails=$((fails+1)); fi; }
check "seed survived" test -f .arena-task
exit "$((fails > 0))"
GRADE
  chmod +x "$TASKS/$task/grade.sh"
  touch "$TASKS/$task/seed/.arena-task"
  echo "scaffolded tasks/$task — fill seed/, prompt.md, grade.sh"
}

cmd_import() {
  local task="${1:-}" src="${2:-}"; [ -n "$task" ] && [ -n "$src" ] || die "usage: arena import <task> <seed-dir>"
  [ -d "$src" ] || die "seed source missing: $src"
  mkdir -p "$TASKS/$task"
  rm -rf "$TASKS/$task/seed"
  cp -R "$src" "$TASKS/$task/seed"
  scrub_caches "$TASKS/$task/seed"
  echo "imported $src -> tasks/$task/seed"
}

cmd_reset() {
  local task="${1:-}"
  [ -n "$task" ] || die "usage: arena reset <task>"
  task_dir "$task"
  ensure_stamped "$task"
  mkdir -p "$RUNS/$task"
  date +%s > "$RUNS/$task/.start"
  safe_rm_run "$task" "$RUN_DIR"
  cp -R "$TASKS/$task/seed" "$RUNS/$task/$RUN_DIR"
  scrub_caches "$RUNS/$task/$RUN_DIR"
  write_briefing "$RUNS/$task/$RUN_DIR" "$task"
  echo "reset $task/$RUN_DIR"
}

cmd_diff() {
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena diff <task>"
  task_dir "$task"
  diff -ruN "$TASKS/$task/seed" "$RUNS/$task/$RUN_DIR" || true
}

cmd_grade() {
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena grade <task>"
  task_dir "$task"
  ensure_stamped "$task"
  [ -f "$TASKS/$task/grade.sh" ] || die "grade.sh missing for $task"
  [ -d "$RUNS/$task/$RUN_DIR" ] || die "no run dir (arena reset $task)"
  (cd "$RUNS/$task/$RUN_DIR" && bash "$TASKS/$task/grade.sh")
}

cmd_score() {
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena score <task>"
  task_dir "$task"
  [ -d "$RUNS/$task/$RUN_DIR" ] || die "no run dir (arena reset $task)"
  local_out="$(cmd_grade "$task" 2>&1 || true)"
  pass=$(printf '%s\n' "$local_out" | grep -c '^PASS' || true)
  fail=$(printf '%s\n' "$local_out" | grep -c '^FAIL' || true)
  echo "== $task  ${pass}/$((pass + fail))"
  printf '%s\n' "$local_out" | sed 's/^/   /'
}

cmd_go() {
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena go <task>"
  [ -d "$RUNS/$task/$RUN_DIR" ] || die "no run dir (arena reset $task)"
  echo "cd \"$RUNS/$task/$RUN_DIR\""
  echo "# paste prompt from: $TASKS/$task/prompt.md"
}

cmd_verify() {
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena verify <task>"
  task_dir "$task"
  [ -d "$TASKS/$task/solution" ] || die "solution/ missing: generated tasks must ship a reference solution"
  mkdir -p "$RUNS/$task"
  date +%s > "$RUNS/$task/.start"
  rm -rf "$RUNS/$task/.verify-seed" "$RUNS/$task/.verify-solution"
  cp -R "$TASKS/$task/seed" "$RUNS/$task/.verify-seed"
  cp -R "$TASKS/$task/solution" "$RUNS/$task/.verify-solution"
  scrub_caches "$RUNS/$task/.verify-seed"
  scrub_caches "$RUNS/$task/.verify-solution"
  # Optional per-task hook: make the solution copy gradeable (e.g. fresh timestamps).
  if [ -f "$RUNS/$task/.verify-solution/SETUP.sh" ]; then
    (cd "$RUNS/$task/.verify-solution" && bash SETUP.sh)
  fi

  echo "-- seed (expect FAIL lines)"
  local seed_out seed_fails
  seed_out="$( (cd "$RUNS/$task/.verify-seed" && bash "$TASKS/$task/grade.sh") || true )"
  printf '%s\n' "$seed_out"
  seed_fails=$(printf '%s\n' "$seed_out" | grep -c '^FAIL' || true)
  [ "$seed_fails" -gt 0 ] || { rm -rf "$RUNS/$task/.verify-seed" "$RUNS/$task/.verify-solution"; die "seed already passes: task is pre-solved, anchors are toothless"; }

  echo "-- solution (expect all PASS)"
  if (cd "$RUNS/$task/.verify-solution" && bash "$TASKS/$task/grade.sh"); then
    rm -rf "$RUNS/$task/.verify-seed" "$RUNS/$task/.verify-solution"
    stamp_write "$task" "verified $(date +%F)"
    echo "task OK: seed fails $seed_fails anchors, solution passes all (stamped)"
  else
    rm -rf "$RUNS/$task/.verify-seed" "$RUNS/$task/.verify-solution"
    die "solution does not pass its own grade: fix anchors or solution"
  fi
}

cmd_accept() {
  # One-time stamp for legacy tasks that predate the solution contract.
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena accept <task>"
  task_dir "$task"
  [ -f "$TASKS/$task/prompt.md" ] || die "prompt.md missing"
  [ -f "$TASKS/$task/grade.sh" ] || die "grade.sh missing"
  stamp_write "$task" "accepted-legacy $(date +%F)"
  echo "stamped $task (legacy; solution/ not required)"
}

cmd_clean() {
  local task="${1:-}"; [ -n "$task" ] || die "usage: arena clean <task>"
  case "$RUNS/$task" in "$RUNS"/*) [ -n "$task" ] || die "refused: empty task"; rm -rf "$RUNS/$task"; echo "cleaned runs/$task" ;; *) die "refused: $RUNS/$task" ;; esac
}

cmd_recover() {
  local tasks="${*:-$(ls "$TASKS" 2>/dev/null || true)}"
  [ -n "$tasks" ] || die "no tasks found"
  for t in $tasks; do
    if git -C "$ARENA_ROOT" ls-files --error-unmatch "tasks/$t" >/dev/null 2>&1; then
      git -C "$ARENA_ROOT" checkout -- "tasks/$t"
      echo "restored tasks/$t from git"
    else
      echo "note: tasks/$t untracked in git; keeping working tree as-is"
    fi
    cmd_clean "$t"
    cmd_reset "$t" || echo "WARN: reset failed for $t (unstamped? run verify/accept)"
  done
  echo "recover done"
}

usage() {
  cat <<EOF
usage: arena <command>
  list                                  show tasks
  new <task>                            scaffold a task
  import <task> <seed-dir>              replace seed from an existing dir
  reset <task>                          wipe the run copy, re-clone from seed, reset clock
  go <task>                             print cd + prompt path for the current contestant
  diff <task>                           seed vs run, unified
  grade <task>                          run grade.sh inside the copy
  score <task>                          grade the run copy
  verify <task>                         seed must fail + solution must pass, then stamp
  accept <task>                         stamp a legacy task without solution
  clean <task>                          delete runs/<task> entirely
  recover [task...]                     git-restore task tree, rebuild run copy
EOF
}

cmd="${1:-help}"; shift || true
case "$cmd" in
  list) ls "$TASKS" 2>/dev/null || echo "(no tasks)" ;;
  new) cmd_new "$@" ;;
  import) cmd_import "$@" ;;
  reset) cmd_reset "$@" ;;
  go) cmd_go "$@" ;;
  diff) cmd_diff "$@" ;;
  grade) cmd_grade "$@" ;;
  score) cmd_score "$@" ;;
  verify) cmd_verify "$@" ;;
  accept) cmd_accept "$@" ;;
  clean) cmd_clean "$@" ;;
  recover) cmd_recover "$@" ;;
  *) usage ;;
esac
