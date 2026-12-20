#!/usr/bin/env bash
# One-shot scene recovery: task tree back from git, run copies rebuilt.
# Use after a player wandered into tasks/ or a seed drifted. Untracked task
# dirs are left alone (git cannot restore what was never committed).
# Usage: ./recover.sh [task...]   (default: every task under tasks/)
set -euo pipefail
ARENA_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ARENA_ROOT"

tasks="${*:-$(ls tasks 2>/dev/null || true)}"
[ -n "$tasks" ] || { echo "recover: no tasks found"; exit 1; }

for t in $tasks; do
  if git ls-files --error-unmatch "tasks/$t" >/dev/null 2>&1; then
    git checkout -- "tasks/$t"
    echo "restored tasks/$t from git"
  else
    echo "note: tasks/$t untracked in git; keeping working tree as-is"
  fi
  ./arena.sh clean "$t" >/dev/null 2>&1 || true
  ./arena.sh reset "$t" || echo "WARN: reset failed for $t (unstamped? run verify/accept)"
done
echo "recover done"
