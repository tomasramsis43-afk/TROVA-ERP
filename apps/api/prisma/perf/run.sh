#!/usr/bin/env bash
# Usage: PGURL=postgresql://user@host:port/db ./run.sh   (empty, migrated database; seeds then times the queries)
set -euo pipefail
cd "$(dirname "$0")"
: "${PGURL:?set PGURL to an EMPTY migrated database, e.g. postgresql://postgres@localhost:5432/erp_perf}"
psql "$PGURL" -v ON_ERROR_STOP=1 -q -f seed.sql
for pass in 1 2; do
  echo "== pass $pass"
  psql "$PGURL" -q -f queries.sql 2>&1 | awk '/^##/{label=$0} /^Time:/{printf "%10s  %s\n", $2" ms", label}'
done
