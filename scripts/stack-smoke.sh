#!/usr/bin/env bash
# scripts/stack-smoke.sh — the shell against the released images it depends on (viafrei-web#2).
#
# Brings the stack up (scripts/stack.sh: a throwaway database migrated by the pinned
# viafrei-database, the pinned viafrei-api on it, the shell built here), then asks the
# home in two languages and a motorway page, and requires that the shell used EVERY digest fragment
# it asked for: a `fragment_upstream` line in the shell's log is a fragment it could not use. The
# stack is left up for the caller's logs; `bash scripts/stack.sh down` removes it.
# exit: 0 ok · 1 a check failed · 2 the stack did not come up
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
ROOT="$(cd "$HERE/.." && pwd -P)"
PORT="${VF_STACK_WEB_PORT:-18792}"
fails=0
ok() { printf '  ✓ %s\n' "$1"; }
bad() { printf '  ✗ %s\n' "$1"; fails=$((fails + 1)); }

# one throwaway password for the stack and this side's own compose reads below (stack.sh makes it the same way)
if [ -z "${VF_STACK_DB_PASSWORD:-}" ]; then
  VF_STACK_DB_PASSWORD="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
  [ "${#VF_STACK_DB_PASSWORD}" -eq 48 ] || { echo "✗ stack smoke: could not make a password from /dev/urandom" >&2; exit 2; }
fi
export VF_STACK_DB_PASSWORD
# and one throwaway key for the shell's card queries (WEB_FRAGMENT_KEY), for the same two readers
if [ -z "${VF_STACK_FRAGMENT_KEY:-}" ]; then
  VF_STACK_FRAGMENT_KEY="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
  [ "${#VF_STACK_FRAGMENT_KEY}" -eq 64 ] || { echo "✗ stack smoke: could not make a key from /dev/urandom" >&2; exit 2; }
fi
export VF_STACK_FRAGMENT_KEY
bash "$HERE/stack.sh" up || exit 2
# the compose file refuses to read without the pins and the password, so this side exports them the way stack.sh does
VF_API_IMAGE="$(bash "$HERE/pins.sh" ref api)" && VF_DATABASE_IMAGE="$(bash "$HERE/pins.sh" ref database)" || exit 2
export VF_API_IMAGE VF_DATABASE_IMAGE
migrated="$(docker compose -f "$ROOT/docker-compose.yml" --project-directory "$ROOT" logs --no-log-prefix migrate 2>/dev/null | grep -E '^✓ [0-9]+ migration\(s\) applied; head = [0-9]+$' | head -1 || true)"
[ -n "$migrated" ] && ok "the pinned database release migrated from empty: ${migrated#✓ }" || bad "the migrate service printed no head"
for route in /de /en; do
  code="$(curl -s -o /dev/null -w '%{http_code}' -m 20 "http://127.0.0.1:$PORT$route")"
  [ "$code" = 200 ] && ok "$route 200" || bad "$route answered $code"
done
# The database is empty, so nobody can tell the motorways: the list is the loading page with its own code, never a 200 (#358).
head="$(curl -s -o /dev/null -D - -m 20 "http://127.0.0.1:$PORT/de/autobahn" | tr -d '\r' | tr '[:upper:]' '[:lower:]')"
grep -qE '^http/[0-9.]+ 503' <<<"$head" && grep -q '^x-vf-degraded: 1$' <<<"$head" && grep -qE '^retry-after: [0-9]+$' <<<"$head" \
  && ok "/de/autobahn 503, the loading page of an empty register, with Retry-After" || bad "/de/autobahn is not the loading page: $(head -1 <<<"$head")"
web="$(docker compose -f "$ROOT/docker-compose.yml" --project-directory "$ROOT" ps -q web)"
[ -n "$web" ] || { echo "✗ stack smoke: no web container" >&2; exit 2; }
n="$(docker logs "$web" 2>&1 | grep -c '"kind":"fragment_upstream"' || true)"
[ "$n" = 0 ] && ok "every API read the pages made was used" || bad "$n fragment(s) could not be used (the shell's log, kind fragment_upstream)"
[ "$fails" -eq 0 ] && { echo "✓ stack smoke: the shell renders from the pinned releases"; exit 0; }
echo "✗ stack smoke: $fails check(s) failed"; exit 1
