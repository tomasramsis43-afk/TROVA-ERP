-- Performance seed: 10,000 products, 20,000 customers, 20,000 posted entries x 5 lines = 100,000 journal lines.
-- Pure SQL (generate_series) so it runs in seconds and needs no application code. Run on an EMPTY, migrated database.
BEGIN;
-- Tables default organizationId from default_org_id() (the organization with slug 'default'), so it must exist first.
INSERT INTO "Organization" (id, name, slug, "updatedAt") SELECT 'perf-org', 'Perf Org', 'default', now() WHERE NOT EXISTS (SELECT 1 FROM "Organization" WHERE slug = 'default');
INSERT INTO "Unit" (id, code, "nameAr", "nameEn") VALUES ('perf-unit', 'PCS', 'قطعة', 'Piece') ON CONFLICT DO NOTHING;
INSERT INTO "FiscalPeriod" (id, name, "startDate", "endDate") VALUES ('perf-period', 'perf 2026', '2026-01-01', '2026-12-31') ON CONFLICT DO NOTHING;

INSERT INTO "Account" (id, code, "nameAr", "nameEn", type, "normalBalance")
SELECT 'perf-acc-' || g, (1000 + g)::text, 'حساب ' || g, 'Account ' || g,
       (ARRAY['ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE'])[1 + g % 5]::"AccountType",
       (CASE WHEN g % 5 IN (0, 4) THEN 'DEBIT' ELSE 'CREDIT' END)::"NormalBalance"
FROM generate_series(1, 60) g;

INSERT INTO "Product" (id, code, "nameAr", "nameEn", "baseUnitId", "updatedAt")
SELECT 'perf-prod-' || g, 'P' || lpad(g::text, 6, '0'), 'صنف رقم ' || g || ' ' || md5(g::text), 'Product ' || g || ' ' || md5(g::text), 'perf-unit', now()
FROM generate_series(1, 10000) g;

INSERT INTO "Customer" (id, code, "nameAr", "updatedAt")
SELECT 'perf-cust-' || g, 'C' || lpad(g::text, 6, '0'), 'عميل رقم ' || g || ' ' || md5(g::text), now()
FROM generate_series(1, 20000) g;

-- 20,000 balanced entries, each with 5 lines (2 debit-side lines, 3 credit-side lines summing to the same total).
INSERT INTO "JournalEntry" (id, "entryDate", description, "periodId")
SELECT 'perf-je-' || g, DATE '2026-01-01' + (g % 330), 'قيد اختبار ' || g, 'perf-period'
FROM generate_series(1, 20000) g;

INSERT INTO "JournalLine" (id, "entryId", "accountId", debit, credit, "partyType", "partyId")
SELECT 'perf-jl-' || e || '-' || l, 'perf-je-' || e, 'perf-acc-' || (1 + (e * 7 + l * 13) % 60),
       CASE l WHEN 1 THEN 60 WHEN 2 THEN 40 ELSE 0 END,
       CASE l WHEN 3 THEN 50 WHEN 4 THEN 30 WHEN 5 THEN 20 ELSE 0 END,
       CASE WHEN l = 1 THEN 'CUSTOMER' END, CASE WHEN l = 1 THEN 'perf-cust-' || (1 + e % 20000) END
FROM generate_series(1, 20000) e, generate_series(1, 5) l;

UPDATE "JournalEntry" SET status = 'POSTED', "postedAt" = now() WHERE id LIKE 'perf-je-%';
COMMIT;
ANALYZE;
