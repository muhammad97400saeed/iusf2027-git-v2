#!/usr/bin/env bash
# Starts a throwaway PostgreSQL cluster for the database test-suite, applies
# the Supabase emulation layer + all migrations and runs the Prisma seeder.
#
#   scripts/local-postgres.sh start   # create cluster (if needed), start, migrate, seed
#   scripts/local-postgres.sh reset   # drop & recreate the test database, migrate, seed
#   scripts/local-postgres.sh stop
#
# Requires PostgreSQL 15+ server binaries (initdb, pg_ctl) on the machine.
# Connection: postgres://postgres@127.0.0.1:${PGPORT:-54329}/iusf_test
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGPORT="${PGPORT:-54329}"
PGDATA="${PGDATA_DIR:-/tmp/iusf-pgdata}"
DB="${PGDATABASE_TEST:-iusf_test}"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
RUN_AS=""
if [ "$(id -u)" = "0" ]; then RUN_AS="runuser -u postgres --"; fi

psql_admin() { PGOPTIONS="-c client_min_messages=warning" psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -p "$PGPORT" -U postgres "$@"; }

start() {
  if [ ! -f "$PGDATA/PG_VERSION" ]; then
    mkdir -p "$PGDATA"
    [ -n "$RUN_AS" ] && chown postgres:postgres "$PGDATA"
    $RUN_AS "$PGBIN/initdb" -D "$PGDATA" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
  fi
  if ! $RUN_AS "$PGBIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
    $RUN_AS "$PGBIN/pg_ctl" -D "$PGDATA" -o "-p $PGPORT -k /tmp -c listen_addresses=127.0.0.1 -c timezone=UTC" -l "$PGDATA/server.log" -w start >/dev/null
  fi
  reset
}

reset() {
  psql_admin -d postgres -c "drop database if exists $DB with (force);" -c "create database $DB;"
  psql_admin -d "$DB" -f "$ROOT/tests/db/supabase-stub.sql" >/dev/null
  for f in "$ROOT"/supabase/migrations/*.sql; do
    psql_admin -d "$DB" -f "$f" >/dev/null
  done
  # Set explicitly, so a DATABASE_URL in your shell or .env.local is never used here.
  (cd "$ROOT" && DATABASE_URL="postgres://postgres@127.0.0.1:$PGPORT/$DB" npx prisma db seed >/dev/null)
  echo "Database ready: postgres://postgres@127.0.0.1:$PGPORT/$DB"
}

stop() {
  $RUN_AS "$PGBIN/pg_ctl" -D "$PGDATA" -m fast stop >/dev/null 2>&1 || true
}

case "${1:-start}" in
  start) start ;;
  reset) reset ;;
  stop) stop ;;
  *) echo "usage: $0 start|reset|stop"; exit 1 ;;
esac
