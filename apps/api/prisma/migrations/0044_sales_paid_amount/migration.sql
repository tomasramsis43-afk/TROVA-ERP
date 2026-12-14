-- Amount collected at the time of a sales invoice. A CREDIT invoice may be partly paid up front:
-- the paid part goes to the cashbox/custody, the rest to the customer's receivable.
ALTER TABLE "SalesInvoice" ADD COLUMN "paidAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- Existing cash sales were collected in full.
UPDATE "SalesInvoice" SET "paidAmount" = "total" WHERE "paymentKind" = 'CASH';
