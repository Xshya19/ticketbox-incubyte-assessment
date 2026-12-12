#!/usr/bin/env bash
set -u

SCRIPT_DIR="$(dirname -- "$(readlink -f -- "${BASH_SOURCE[0]}")")"
"$SCRIPT_DIR/start.sh"
result=$?

if [ "$result" -ne 0 ] && [ -t 0 ]; then
  printf '\nTicketBox stopped with exit code %s. Press Enter to close this window.\n' "$result"
  read -r
fi

exit "$result"
