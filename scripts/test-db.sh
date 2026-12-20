#!/usr/bin/env bash
# Runs all migrations, the seed, and the SQL tests against a scratch database.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB=${TEST_DB:-study_test}
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -v ON_ERROR_STOP=1 -q -d "$DB" -f "$1" >/dev/null; echo "ok  $1"; }
run supabase/tests/supabase_stub.sql
for f in supabase/migrations/*.sql; do run "$f"; done
for f in supabase/seed/*.sql; do run "$f"; done
for f in supabase/tests/test_*.sql; do run "$f"; done
echo "All database checks passed."
