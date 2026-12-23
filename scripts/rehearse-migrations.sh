#!/usr/bin/env bash
#
# Rehearses the release's database steps: the same Supabase CLI commands, over
# TLS with the same certificate check, against a throwaway Postgres.
#
# run-sql-tests.sh applies the migrations with psql, which says nothing about
# the tool that applies them for real. This covers that tool, and it shows that
# the certificate check refuses a server it does not know.
#
# Usage:  bash scripts/rehearse-migrations.sh     (needs Docker, openssl and the
#         CLI from install-supabase-cli.sh)
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CONTAINER="shiftsentry-rehearsal-$$"
WORK="$(mktemp -d)"
trap 'docker rm -f -v "$CONTAINER" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT
cd "$ROOT"

# A certificate authority for the server, and a second one that never signed it.
for ca in known unknown; do
  openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=$ca rehearsal CA" \
    -keyout "$WORK/$ca.key" -out "$WORK/$ca.crt" 2>/dev/null
done
openssl req -newkey rsa:2048 -nodes -subj "/CN=rehearsal" -keyout "$WORK/server.key" -out "$WORK/server.csr" 2>/dev/null
openssl x509 -req -days 1 -in "$WORK/server.csr" -CA "$WORK/known.crt" -CAkey "$WORK/known.key" -CAcreateserial \
  -extfile <(echo "subjectAltName=IP:127.0.0.1") -out "$WORK/server.crt" 2>/dev/null

docker create --name "$CONTAINER" -e POSTGRES_PASSWORD=postgres -p 127.0.0.1::5432 --entrypoint sh postgres:17-alpine -c '
  chown postgres:postgres /tls/server.key && chmod 600 /tls/server.key
  exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/tls/server.crt -c ssl_key_file=/tls/server.key' >/dev/null
mkdir "$WORK/tls" && cp "$WORK/server.crt" "$WORK/server.key" "$WORK/tls/"
docker cp -q "$WORK/tls" "$CONTAINER:/tls"
docker start "$CONTAINER" >/dev/null

psql_run() {
  docker exec -i -e PGPASSWORD=postgres "$CONTAINER" psql -h 127.0.0.1 -v ON_ERROR_STOP=1 -U postgres -q "$@"
}
# Over TCP, for the reason given in run-sql-tests.sh.
for _ in $(seq 1 60); do
  psql_run -tAc 'select 1' >/dev/null 2>&1 && break
  sleep 1
done
psql_run < supabase/tests/harness/stubs.sql

PORT="$(docker port "$CONTAINER" 5432/tcp | head -n 1 | cut -d: -f2)"
DB_URL="postgresql://postgres:postgres@127.0.0.1:$PORT/postgres"
export PGSSLMODE=verify-full

if PGSSLROOTCERT="$WORK/unknown.crt" supabase migration list --db-url "$DB_URL" >"$WORK/refused" 2>&1; then
  echo "FAIL  The CLI connected to a server whose certificate it cannot verify." >&2
  exit 1
fi
if ! grep -qi "certificate" "$WORK/refused"; then
  echo "FAIL  The connection failed for another reason than the certificate:" >&2
  cat "$WORK/refused" >&2
  exit 1
fi
echo "PASS  A server with an unknown certificate is refused"

export PGSSLROOTCERT="$WORK/known.crt"
supabase migration list --db-url "$DB_URL" >/dev/null
supabase db push --db-url "$DB_URL" --dry-run >/dev/null
supabase db push --db-url "$DB_URL" >"$WORK/push" 2>&1 || { tail -30 "$WORK/push" >&2; exit 1; }

expected="$(find supabase/migrations -name '*.sql' | wc -l | tr -d ' ')"
applied="$(psql_run -tAc 'select count(*) from supabase_migrations.schema_migrations')"
if [ "$applied" != "$expected" ]; then
  echo "FAIL  The CLI recorded $applied of $expected migrations." >&2
  exit 1
fi
echo "PASS  The CLI applied all $applied migrations over a verified connection"
