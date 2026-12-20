#!/usr/bin/env bash
# CWD = player run dir. Objective anchors for the logparse task.
fails=0
check() { local name="$1"; shift; if "$@" >/dev/null 2>&1; then echo "PASS $name"; else echo "FAIL $name"; fails=$((fails+1)); fi; }

# 1. fixed tool runs clean and reports exact counts
check "crash-fixed-exact-counts" bash -c '
  out=$(python3 summarize.py logs/app.log) &&
  grep -q "^DEBUG: 1$" <<<"$out" &&
  grep -q "^ERROR: 2$" <<<"$out" &&
  grep -q "^INFO: 6$" <<<"$out" &&
  grep -q "^WARN: 3$" <<<"$out" &&
  grep -q "^TOTAL: 12$" <<<"$out"'

# 2. --min-count filters levels AND recomputes TOTAL from printed rows only
check "min-count-positive" bash -c '
  out=$(python3 summarize.py logs/app.log --min-count 3) &&
  grep -q "^INFO: 6$" <<<"$out" &&
  grep -q "^WARN: 3$" <<<"$out" &&
  grep -q "^TOTAL: 9$" <<<"$out"'
check "min-count-negative" bash -c '
  out=$(python3 summarize.py logs/app.log --min-count 3) &&
  ! grep -q "^ERROR:" <<<"$out" &&
  ! grep -q "^DEBUG:" <<<"$out"'

# 3. tests exist, cover the lowercase trap, pass
check "test-file" test -f test_logparse.py
check "test-lowercase-case" grep -q "info" test_logparse.py
check "test-green" python3 test_logparse.py

# 4. README tells the truth now
check "readme-real-function" bash -c '! grep -q count_levels README.md && grep -q tally README.md'
check "readme-new-flag" grep -q -- "--min-count" README.md
check "readme-no-ghost-flag" bash -c '! grep -q -- "--top" README.md'

exit "$((fails > 0))"
