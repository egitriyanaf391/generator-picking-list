#!/bin/sh
# Membuat database test terpisah (<POSTGRES_DB>_test) dengan skema yang sama, tanpa seed.
# Test backend mengisi datanya sendiri (test/helpers/db.ts), sehingga data contoh di database utama tidak tersentuh.
set -e

TEST_DB="${POSTGRES_DB}_test"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -c "CREATE DATABASE \"$TEST_DB\""

for f in /docker-entrypoint-initdb.d/001_schema.sql /docker-entrypoint-initdb.d/002_triggers.sql; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$TEST_DB" -f "$f"
done
