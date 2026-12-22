#!/usr/bin/env bash
# scripts/stack.sh — the site's local stack (docker-compose.yml) from the pins of images.pin (viafrei-web#2).
#
#   bash scripts/stack.sh up       build the shell here, migrate a throwaway database with the pinned
#                                  viafrei-database, start the pinned viafrei-api, then the shell
#   bash scripts/stack.sh status   compose ps
#   bash scripts/stack.sh logs     the last 80 lines of every service
#   bash scripts/stack.sh down     remove this project's containers, networks and its built image
#
# The pins have ONE home: the references are read through scripts/pins.sh and exported as
# VF_API_IMAGE / VF_DATABASE_IMAGE, which the compose file refuses to run without; so is VF_STACK_DB_PASSWORD.
# VF_STACK_DB_PASSWORD: the throwaway database's password; unset, a random one is made.
# VF_STACK_FRAGMENT_KEY: the key the shell signs its card queries with; unset, a random one is made.
# STACK_DOCKER overrides the docker binary (the self-test's stub).
# exit: 0 ok · 1 compose failed · 2 could not run · 64 usage
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
ROOT="$(cd "$HERE/.." && pwd -P)"
DOCKER="${STACK_DOCKER:-docker}"
case "${1:-}" in up|status|logs|down) [ $# -eq 1 ] || { echo "usage: stack.sh up | status | logs | down" >&2; exit 64; } ;; *) echo "usage: stack.sh up | status | logs | down" >&2; exit 64 ;; esac
VF_API_IMAGE="$(PINS_ROOT="$ROOT" bash "$HERE/pins.sh" ref api)" || exit 2
VF_DATABASE_IMAGE="$(PINS_ROOT="$ROOT" bash "$HERE/pins.sh" ref database)" || exit 2
export VF_API_IMAGE VF_DATABASE_IMAGE
# The throwaway database's password: random for each stack unless the caller exported one (stack-smoke.sh
# does, so its own compose reads match), never a literal in the compose file. status, logs and down only
# need a value to read the compose file; the running stack keeps the password it was made with.
if [ -z "${VF_STACK_DB_PASSWORD:-}" ]; then
  VF_STACK_DB_PASSWORD="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
  [ "${#VF_STACK_DB_PASSWORD}" -eq 48 ] || { echo "✗ stack: could not make a password from /dev/urandom" >&2; exit 2; }
fi
export VF_STACK_DB_PASSWORD
# The key the stack's shell signs its card queries with (WEB_FRAGMENT_KEY, 64 hex characters): random for each stack
# unless the caller exported one, never a literal in the compose file. The shell refuses to start without one.
if [ -z "${VF_STACK_FRAGMENT_KEY:-}" ]; then
  VF_STACK_FRAGMENT_KEY="$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')"
  [ "${#VF_STACK_FRAGMENT_KEY}" -eq 64 ] || { echo "✗ stack: could not make a key from /dev/urandom" >&2; exit 2; }
fi
export VF_STACK_FRAGMENT_KEY
compose() { "$DOCKER" compose -f "$ROOT/docker-compose.yml" --project-directory "$ROOT" "$@"; }
case "$1" in
  up) compose up -d --build --wait || { echo "✗ stack: compose up failed (bash scripts/stack.sh status)" >&2; exit 1; }
      echo "✓ stack up: shell http://127.0.0.1:${VF_STACK_WEB_PORT:-18792}, api ${VF_API_IMAGE%@*}, database ${VF_DATABASE_IMAGE%@*}" ;;
  status) compose ps ;;
  logs) compose logs --tail 80 ;;
  down) compose down --remove-orphans --rmi local || exit 1; echo "✓ stack down" ;;
esac
