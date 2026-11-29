#!/usr/bin/env bash
# Runs the 0050 data-migration check inside a rolled-back transaction against a
# local Supabase database that has no merqo schema yet, so nothing persists.
# Usage: run-0050.sh [db-container]   (default supabase_db_qkit)
set -euo pipefail
cd "$(dirname "$0")"
container="${1:-supabase_db_qkit}"
out=".0050-check.sql"
{
  echo "begin;"
  echo "create extension if not exists pgtap;"
  echo "drop schema if exists merqo cascade;"
  for f in ../migrations/00[0-4]*.sql; do cat "$f"; echo; done
  sed -e 's#\\ir ../migrations/0050_pricing_2027_catalog.sql#\\i /tmp/0050.sql#' 0050_starter_data.test.sql
} > "$out"
docker cp ../migrations/0050_pricing_2027_catalog.sql "$container":/tmp/0050.sql
docker cp "$out" "$container":/tmp/0050-check.sql
docker exec "$container" psql -U postgres -v ON_ERROR_STOP=1 -f /tmp/0050-check.sql
rm -f "$out"
