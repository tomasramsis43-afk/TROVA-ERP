# Performance check at realistic size

`seed.sql` loads 10,000 products, 20,000 customers and 20,000 posted journal entries (100,000 lines) into an empty, migrated database in about 4 seconds. `queries.sql` times the queries behind the main screens. `run.sh` does both (`PGURL=postgresql://... ./run.sh`).

Result on PostgreSQL 16, single connection, warm cache, 2026-11-30 (milliseconds):

| Query | ms |
| --- | --- |
| Product search by name fragment (ILIKE, sequential scan) | 15-22 |
| Product page 100 of the unfiltered list | 1 |
| Customer by exact code | < 1 |
| Customer search by name fragment | 16-26 |
| Trial balance over 100k lines | 51-90 |
| Account ledger with running balance (500 rows) | 7-10 |
| Latest 50 journal entries | < 1 |
| One customer statement | < 1 |
| Top 50 customer balances (group by party) | 22-30 |
| Posted entries in a month with line counts | 2 |

Everything is well inside interactive range at this size. Two things to watch as data grows 10x or more: name-fragment search (`ILIKE '%x%'` cannot use a normal index; add a `pg_trgm` GIN index on product and customer names) and the trial balance / receivables listings, which scan every line (add a materialized monthly balance table if they pass about 500 ms).
