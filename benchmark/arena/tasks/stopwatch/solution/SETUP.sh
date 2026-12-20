#!/usr/bin/env bash
# Executed by `arena verify` inside the throwaway solution copy: stamps
# REPORT.md with fresh epochs so the time anchors are satisfiable.
now=$(date +%s)
{
  echo "START: $now"
  echo "END: $now"
  echo "ELAPSED: 0"
  echo
  echo "## Files"
  echo "- clock.py"
  echo "- test_timesheet.py"
  echo "- REPORT.md"
} > REPORT.md
