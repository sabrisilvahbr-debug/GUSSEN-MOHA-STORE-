#!/usr/bin/env bash
# Roda os testes do banco num Postgres local descartável (precisa de PostgreSQL 15+ instalado).
# Uso: PGHOST=/tmp PGPORT=5432 PGUSER=postgres ./scripts/test-db.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB="gg_store_test_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
psql -d "$DB" -v ON_ERROR_STOP=1 -q -f "$DIR/supabase/tests/supabase_stub.sql" \
  -f "$DIR/supabase/migrations/20261202000000_init.sql" -f "$DIR/supabase/seed.sql"
psql -d "$DB" -v ON_ERROR_STOP=1 -q -f "$DIR/supabase/tests/db_test.sql"
