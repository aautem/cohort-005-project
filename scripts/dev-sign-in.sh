#!/usr/bin/env bash
# Signs the agent-browser session in as a seeded user, so a page that needs a
# signed-in user renders as that user. Start the dev server first
# (`npm run dev`). See docs/agents/agent-browser.md.
#
# Usage:
#   scripts/dev-sign-in.sh                   list the seeded users
#   scripts/dev-sign-in.sh <userId> [path]   sign in, then open path
#
# BASE_URL (default http://localhost:5173) and DB (default data.db) override
# the dev server address and the database file.

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:5173}"
DB="${DB:-data.db}"

if [ $# -eq 0 ]; then
  sqlite3 -header -column "$DB" "
    select u.id, u.name, u.role, count(e.id) as enrollments
    from users u left join enrollments e on e.user_id = u.id
    group by u.id order by u.id;"
  exit 0
fi

user_id=$1
path=${2:-/}
if ! [[ $user_id =~ ^[0-9]+$ ]]; then
  echo "The user ID must be a number. Run $0 with no arguments to list them." >&2
  exit 1
fi

# The same request the DevUI panel's user switcher sends. On a fresh checkout
# Vite can reload the first page mid-request, so try a few times.
agent-browser open "$BASE_URL/" >/dev/null
for attempt in 1 2 3; do
  status=$(agent-browser eval "fetch('/api/switch-user', {method: 'POST', body: new URLSearchParams({userId: '$user_id'})}).then((r) => r.status)" 2>/dev/null || true)
  [[ $status =~ (^|[^0-9])200([^0-9]|$) ]] && break
  [ "$attempt" = 3 ] && {
    echo "Sign-in failed (last status: '${status}'). Is the dev server up at $BASE_URL?" >&2
    exit 1
  }
  sleep 2
done

agent-browser open "$BASE_URL$path" >/dev/null
echo "Signed in as user $user_id at $(agent-browser get url)"
