#!/bin/sh
# Run a CI check and show its output on the run's Summary page (GITHUB_STEP_SUMMARY), so a result is readable
# without opening the job. Output also streams to the job log as the command runs. A passing check's output is
# collapsed, a failing one's expanded. Exits with the command's exit code, so a failing check still fails the job.
# Usage: scripts/ci-summary.sh "Title" command [args...]
set -u
[ $# -ge 2 ] || { echo "usage: $0 \"Title\" command [args...]" >&2; exit 2; }
title=$1
shift
out=$(mktemp)
rcfile=$(mktemp)
trap 'rm -f "$out" "$rcfile"' EXIT

# tee streams to the log while keeping a copy; the subshell records the command's status, not tee's
{ "$@" 2>&1; echo $? >"$rcfile"; } | tee "$out"
rc=$(cat "$rcfile")

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  if [ "$rc" -eq 0 ]; then icon="✅"; open=""; else icon="❌"; open=" open"; fi
  lines=$(wc -l <"$out" | tr -d ' ')
  {
    printf '### %s %s\n\n' "$icon" "$title"
    if [ -s "$out" ]; then
      if [ "$lines" -gt 300 ]; then shown="last 300 of $lines lines; full output in the job log"; else shown="$lines lines"; fi
      printf '<details%s><summary>output (%s)</summary>\n\n````text\n' "$open" "$shown"
      tail -n 300 "$out" | perl -pe 's/\e\[[0-9;]*[A-Za-z]//g'   # strip colour codes
      printf '````\n\n</details>\n\n'
    else
      printf '_(no output)_\n\n'
    fi
  } >>"$GITHUB_STEP_SUMMARY"
fi
exit "$rc"
