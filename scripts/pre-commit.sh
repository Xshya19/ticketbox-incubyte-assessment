#!/bin/sh
# TicketBox co-author trailer check.
#
# Installed as .git/hooks/commit-msg (see note below). If the commit message
# has no "Co-authored-by:" trailer AND the commit touches backend/ or
# frontend/src/, warn loudly. On a TTY it asks for confirmation and blocks
# unless answered "y"; without a TTY it only warns, so automated flows
# (CI, agent commits) never hang.
#
# NOTE (coordinator ruling, Phase 0): the plan (§7.5) names this
# ".git/hooks/pre-commit", but a pre-commit hook cannot see the commit
# message — the message is written after pre-commit runs. The check is
# therefore installed as a commit-msg hook, which receives the message
# file as $1. The intent (a missing trailer is a deliberate choice, not
# an accident) is unchanged. The script is kept at scripts/pre-commit.sh
# as the plan names it.

MSG_FILE="$1"

# Staged files touching the graded code areas?
if git diff --cached --name-only | grep -qE '^(backend/|frontend/src/)'; then
  if ! grep -q 'Co-authored-by:' "$MSG_FILE" 2>/dev/null; then
    echo "WARNING: this commit touches backend/ or frontend/src/ but its message has no 'Co-authored-by:' trailer." >&2
    echo "Every AI-assisted commit must end with:" >&2
    echo "" >&2
    echo "  Co-authored-by: Muse <muse@users.noreply.github.com>" >&2
    echo "" >&2
    echo "If no AI tool was used for this commit, confirm it was human-only." >&2
    if [ -t 0 ]; then
      printf 'Confirm human-only commit? [y/N] ' >&2
      read -r answer
      case "$answer" in
        y|Y|yes|YES) exit 0 ;;
        *) echo "Commit aborted. Add the trailer and retry." >&2; exit 1 ;;
      esac
    fi
    # Non-interactive: warn only, do not block.
  fi
fi
exit 0
