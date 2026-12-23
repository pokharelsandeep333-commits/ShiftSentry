#!/usr/bin/env bash
#
# Runs the database test suites in supabase/tests against a throwaway Postgres.
#
# The business rules this project cares most about -- the earnings snapshot, the
# weekly caps, and every secrecy rule in the imposter game -- are enforced by
# triggers, policies and grants, not by TypeScript. `npm test` cannot reach any
# of that. This script can: it builds the schema the way production gets built,
# by applying every migration in order to an empty database, and then plays
# against it as the `authenticated` role.
#
# Everything runs inside one Docker container and talks to it with `docker exec`,
# rather than needing psql on the host or a CI service container. That is the
# only arrangement that behaves identically on a Windows workstation and an
# ubuntu-latest runner, and it keeps the whole thing to `docker` as a dependency.
#
# New migrations also run against a second database that already has rows in it
# (harness/existing_rows.sql), because production does. The run fails if one
# removes or changes a row that was there before, unless the migration says so
# with a line of its own that names each table:
#
#   -- changes existing rows: shifts, week_notes
#
# Usage:  npm run test:sql
#         KEEP_DB=1 npm run test:sql    # leave the container up to poke at it
set -euo pipefail

IMAGE="postgres:17-alpine"
CONTAINER="shiftsentry-sqltest-$$"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TESTS="$ROOT/supabase/tests"
HARNESS="$TESTS/harness"

# The newest migration, and how many there were, when the check on existing rows
# was added. The rows go in after it, and every later migration has to cope with
# them. Leave both as they are when adding a migration.
ROWS_FROM="20261223020000"
ROWS_FROM_COUNT=52

cleanup() {
  rm -f "$MIGRATION_ERROR"
  if [ "${KEEP_DB:-}" = "1" ]; then
    echo ""
    echo "KEEP_DB=1 -- container '$CONTAINER' left running."
    echo "  docker exec -it $CONTAINER psql -U postgres -d app"
    echo "  docker rm -f -v $CONTAINER"
  else
    # -v matters: the postgres image declares VOLUME /var/lib/postgresql/data,
    # so every run creates an anonymous volume, and `rm -f` alone leaves it
    # behind. Fifty-odd runs had leaked 2.7GB before anyone looked.
    docker rm -f -v "$CONTAINER" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

if ! docker info >/dev/null 2>&1; then
  echo "FAIL  Docker is not running. Start Docker Desktop and try again." >&2
  exit 1
fi

# Always over TCP, never the unix socket -- see the readiness loop below.
# Extra arguments go to psql. DB=with_rows picks the database that has rows.
psql_run() {
  docker exec -i "$CONTAINER" psql -h 127.0.0.1 -v ON_ERROR_STOP=1 -U postgres -d "${DB:-app}" -q "$@"
}

MIGRATION_ERROR="$(mktemp)"

# -1 wraps the file in one transaction, the way the Supabase CLI applies it.
# It is what catches "unsafe use of new value" when a migration adds an enum
# value and uses it in the same file.
apply_migration() {
  if ! psql_run -1 < "$1" 2>"$MIGRATION_ERROR"; then
    echo "FAIL  $(basename "$1")${2:-}" >&2
    sed -n '1,20p' "$MIGRATION_ERROR" >&2
    exit 1
  fi
}

# Applies one migration to the database that has rows, and stops the run if it
# touched rows it does not name.
apply_to_existing_rows() {
  local migration="$1" name declared table problem undeclared=0
  name="$(basename "$migration")"
  declared=" $(sed -nE 's/^-- changes existing rows:(.*)$/\1/Ip' "$migration" | tr ',\r\n' '   ' | sed 's/public\.//g') "
  psql_run -c 'select row_check.start()' >/dev/null
  apply_migration "$migration" " (on a database with rows in it)"
  while IFS='|' read -r table problem; do
    [ -n "$table" ] || continue
    if [[ "$declared" == *" ${table#public.} "* ]]; then
      echo "  $name says it changes $table: $problem"
    else
      echo "FAIL  $name changes rows that were already in $table: $problem" >&2
      undeclared=1
    fi
  done < <(psql_run -tA -c 'select name, problem from row_check.problems()')
  if [ "$undeclared" -ne 0 ]; then
    echo "      Production has rows there that people rely on. Keep them, or, if this is" >&2
    echo "      meant, name the tables in the migration: -- changes existing rows: a, b" >&2
    exit 1
  fi
}

echo "Starting $IMAGE ..."
docker run -d --name "$CONTAINER" \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=app \
  -e PGPASSWORD=postgres \
  "$IMAGE" >/dev/null

# Readiness has to be checked over TCP, not over the unix socket.
#
# The official image runs a temporary server during initdb so it can execute its
# init scripts, then shuts that one down and starts the real one. The temporary
# server accepts unix-socket connections, so `pg_isready` with no -h reports
# ready during the init phase -- and the next statement then dies with "the
# database system is shutting down" as initdb finishes. It only surfaces on a
# cold pull, where the timing is slow enough to land in that window, which is
# why this passed locally and failed on the first CI run.
#
# That temporary server is started with `listen_addresses=''`, so a TCP check
# cannot reach it. Connecting to 127.0.0.1 succeeds only once the real server is
# up. The `select 1` is belt and braces: accepting a connection and being able to
# answer a query are not quite the same moment.
ready=0
for _ in $(seq 1 60); do
  if docker exec "$CONTAINER" pg_isready -h 127.0.0.1 -U postgres -d app >/dev/null 2>&1 \
     && docker exec "$CONTAINER" psql -h 127.0.0.1 -U postgres -d app -tAc 'select 1' >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "FAIL  Postgres did not become ready within 60s." >&2
  docker logs "$CONTAINER" 2>&1 | tail -20 >&2
  exit 1
fi

# Stand-ins for what the Supabase platform provides: the auth schema, the anon /
# authenticated / service_role roles, the default privileges those roles carry,
# and the realtime broadcast entry points. Without the default privileges in
# particular the migrations' `revoke all ...` statements would be no-ops here and
# the access-control tests would pass for the wrong reason.
psql_run < "$HARNESS/stubs.sql"
echo "  platform stubs applied"

# -1 has to reach psql, or the loop below proves less than it says. This file is
# fine statement by statement and refused as one transaction.
echo "create type public.one_transaction as enum ('old');" | psql_run
if printf '%s\n' "alter type public.one_transaction add value 'new';" "select 'new'::public.one_transaction;" \
     | psql_run -1 >/dev/null 2>&1; then
  echo "FAIL  Migrations are not being applied in one transaction each." >&2
  exit 1
fi
echo "drop type public.one_transaction;" | psql_run

applied=0
later=0
rows_ready=0
for migration in "$ROOT"/supabase/migrations/*.sql; do
  version="$(basename "$migration")"
  version="${version%%_*}"
  apply_migration "$migration"
  applied=$((applied + 1))

  if [ "$version" = "$ROWS_FROM" ]; then
    if [ "$applied" -ne "$ROWS_FROM_COUNT" ]; then
      echo "FAIL  Expected $ROWS_FROM_COUNT migrations up to $ROWS_FROM and found $applied. A new migration" >&2
      echo "      needs a date after the newest one, or the release refuses to apply it." >&2
      exit 1
    fi
    psql_run -c 'create database with_rows template app'
    for file in existing_rows row_check row_check_selftest; do
      DB=with_rows psql_run < "$HARNESS/$file.sql" >/dev/null
    done
    rows_ready=1
  elif [ "$rows_ready" -eq 1 ]; then
    DB=with_rows apply_to_existing_rows "$migration"
    later=$((later + 1))
  fi
done
if [ "$rows_ready" -ne 1 ]; then
  echo "FAIL  Migration $ROWS_FROM is missing, so nothing ran on a database with rows in it." >&2
  exit 1
fi
echo "  $applied migrations applied, one transaction each"
echo "  $later newer than $ROWS_FROM, also applied to a database with rows in it"

psql_run < "$HARNESS/seed.sql"
psql_run < "$HARNESS/helpers.sql"
echo "  fixtures loaded"
echo ""

failures=0
for suite in "$TESTS"/*.sql; do
  name="$(basename "$suite" .sql)"
  # The export budget (three a minute, 20261118200000) is real state; several
  # suites export the shared fixtures, so each suite starts with it cleared.
  echo "delete from public.account_export_claims;" | psql_run
  if output=$(psql_run < "$suite" 2>&1); then
    echo "PASS  $name"
    # Surface the suite's own narration, which names what was actually checked.
    echo "$output" | sed 's/^psql:[^ ]* NOTICE:  /      /;s/^NOTICE:  /      /' | grep -v '^\s*$' || true
  else
    echo "FAIL  $name" >&2
    echo "$output" | sed 's/^/      /' >&2
    failures=$((failures + 1))
  fi
  echo ""
done

if [ "$failures" -ne 0 ]; then
  echo "$failures suite(s) failed." >&2
  exit 1
fi

echo "All database suites passed."
