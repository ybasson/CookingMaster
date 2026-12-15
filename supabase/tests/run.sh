#!/usr/bin/env bash
# Runs the migration and the row-level security checks against a throwaway
# local Postgres database (no Supabase stack needed).
# Usage: supabase/tests/run.sh [psql connection args]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db=cm_rls_test
psql "$@" -q -c "drop database if exists $db" -c "create database $db"
psql "$@" -q -v ON_ERROR_STOP=1 -d $db -f "$here/local_stubs.sql"
for m in "$here"/../migrations/*.sql; do psql "$@" -q -v ON_ERROR_STOP=1 -d $db -f "$m"; done
psql "$@" -q -d $db -f "$here/rls_test.sql" 2>&1 | grep -E "ok:|FAILED|ERROR"
psql "$@" -q -c "drop database $db"
