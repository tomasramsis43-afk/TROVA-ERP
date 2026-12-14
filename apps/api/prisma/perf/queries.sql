\timing on
\echo '## 1. product list, search by name fragment, page 1 (what the products page runs)'
SELECT id, code, "nameAr" FROM "Product" WHERE "nameAr" ILIKE '%رقم 9999%' OR code ILIKE '%9999%' ORDER BY code LIMIT 50;
\echo '## 2. product page 100 of the unfiltered list'
SELECT id, code, "nameAr" FROM "Product" ORDER BY code OFFSET 4950 LIMIT 50;
\echo '## 3. customer by exact code'
SELECT id, "nameAr" FROM "Customer" WHERE code = 'C015000';
\echo '## 4. customer search by name fragment'
SELECT id, code, "nameAr" FROM "Customer" WHERE "nameAr" ILIKE '%رقم 1999%' ORDER BY code LIMIT 50;
\echo '## 5. trial balance over all posted lines (100k)'
SELECT a.code, SUM(l.debit) d, SUM(l.credit) c FROM "JournalLine" l JOIN "JournalEntry" e ON e.id = l."entryId" JOIN "Account" a ON a.id = l."accountId" WHERE e.status = 'POSTED' GROUP BY a.code ORDER BY a.code;
\echo '## 6. account ledger with running balance (one account, year)'
SELECT e."entryDate", e.number, l.debit, l.credit, SUM(l.debit - l.credit) OVER (ORDER BY e."entryDate", e.number, l.id) bal FROM "JournalLine" l JOIN "JournalEntry" e ON e.id = l."entryId" WHERE l."accountId" = 'perf-acc-7' AND e.status = 'POSTED' ORDER BY e."entryDate", e.number LIMIT 500;
\echo '## 7. latest 50 journal entries'
SELECT id, number, "entryDate", description FROM "JournalEntry" ORDER BY "entryDate" DESC, number DESC LIMIT 50;
\echo '## 8. one customer statement (party lines)'
SELECT e."entryDate", l.debit, l.credit FROM "JournalLine" l JOIN "JournalEntry" e ON e.id = l."entryId" WHERE l."partyType" = 'CUSTOMER' AND l."partyId" = 'perf-cust-777' ORDER BY e."entryDate";
\echo '## 9. customer balances, top 50 by balance (receivables listing)'
SELECT l."partyId", SUM(l.debit - l.credit) bal FROM "JournalLine" l WHERE l."partyType" = 'CUSTOMER' GROUP BY l."partyId" ORDER BY bal DESC LIMIT 50;
\echo '## 10. posted entries in a date range with line count'
SELECT e.id, count(*) FROM "JournalEntry" e JOIN "JournalLine" l ON l."entryId" = e.id WHERE e."entryDate" BETWEEN '2026-03-01' AND '2026-03-31' AND e.status = 'POSTED' GROUP BY e.id LIMIT 200;
