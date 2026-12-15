# Known limitations

This file lists limitations that still need validation or implementation. The maintained project-wide status and verification snapshot is [CURRENT_STATUS.md](CURRENT_STATUS.md).

## Mobile application

- The mobile app still needs a physical-device verification pass covering camera/barcode scanning, SQLite crash safety, Arabic PDF rendering, RTL layout, and offline synchronization.
- Pull synchronization currently uses a full snapshot rather than incremental changes; very large catalogues may take longer to sync.
- OS-level push notifications are not implemented; this requires a device-token endpoint and FCM/APNs configuration.
- Local vehicle/van stock can be an estimate between sync operations; the server remains authoritative.

## Visit plans

- Sending or editing a plan sends a push notification; the plan itself still arrives with the next sync. Notifications need the APK built with Firebase (version 0.3.0 or later), the FCM key uploaded to Expo, and the technician's permission.
- The morning summary goes out once a day after `PUSH_REMINDER_HOUR` (default 8) business time, only to technicians with work that day.
- "Today" is the business day in `BUSINESS_TIMEZONE` (default `Africa/Cairo`) on the server and the phone's own local date on the phone; a phone set to the wrong date or time zone sees the wrong day.
- One plan per representative per day; a cancelled plan is replaced (not kept) when a new plan is made for the same day. The audit log keeps the history.

## Contracts and installments

- Confirming a maintenance visit takes one cartridge per changed stage out of stock only for stages linked to a product in the filter model; unlinked stages move no stock. A technician's cartridges always come from their own van; the office can pick another warehouse or record the visit without stock.
- On the phone, contracts appear only for the customers the technician serves (assigned to them, on their route, or on today's plan), and only as of the last sync; a contract signed after that appears on the next sync.
- The phone signs contracts (device on installments from the technician's own van at the customer's price, or maintenance of an installed filter) and installs filters, offline. It cannot change a price, choose another warehouse or cash box, adjust, terminate or mark a contract as defaulted; those stay on the web. The total shown on the phone is an estimate: the server computes the final value (VAT may apply).
- Marking a contract as defaulted (and back) only changes its status; installments, entries and collection are unchanged. A contract ended early with the balance kept as a debt cannot be reactivated.
- WhatsApp reminders open WhatsApp on the technician's phone with the message written; nothing is sent automatically, and only Egyptian mobile numbers get the button.
- Ending a device contract early with the device returned runs the sales return and the termination as two idempotent steps; if the second fails, repeating the request completes it without a second return.
- Installments carry no interest or late fees.

## Web and financial workflows

- Web document creation flows (invoices, orders, and POS) need a complete browser end-to-end pass.
- Collection allocation is a read-only FIFO preview over the party ledger; users cannot pin a collection to a selected invoice.
- VAT behavior and less frequently used report variants need dedicated regression coverage before being treated as fully verified.

## Data and branch migration considerations

- Records created before migration 0032 that could not be assigned a branch require manual review and assignment. Do not bulk-assign them without a verified ownership rule.
- Organization opening balances are not automatically partitioned across branches. Branch-scoped statements must be interpreted with this limitation in mind; shared accounts can show branch movements without a matching branch-specific opening balance.
- Continue to verify branch scoping on raw SQL/report queries as new queries are introduced, even where the current reviewed dashboard and ledger/inventory queries apply branch predicates.

## Customer service and CRM

- Tickets are entered by staff; there is no email, chat, WhatsApp or customer-portal intake, and no automatic notifications or escalation.
- Ticket response times are fixed per priority (urgent 4h, high 24h, medium 48h, low 96h) and counted in calendar hours.
- Campaigns, a knowledge base, and the mobile app screens for CRM are not implemented.

## External integrations

- ETA e-invoicing, WhatsApp, OCR, and e-commerce integrations require real sandbox access, platform approval, and credentials before live operation can be claimed.
- Mocked integration tests do not establish that a live external connection is ready.

## Test environment

- API integration and end-to-end tests require a generated Prisma client and a disposable PostgreSQL database.
- A passing typecheck or build does not replace browser testing, physical-device testing, security review, or financial reconciliation tests.

Update this document only when a limitation is verified as resolved or a new limitation is reproduced. Record the check and date in [CURRENT_STATUS.md](CURRENT_STATUS.md); do not keep separate, conflicting status summaries.

- **Customer location:** the phone records the point where the technician stands (GPS) and the office can type coordinates; there is no map picker on the web and the web form cannot clear a saved location. A customer added on the phone can carry its location from the start. The latest recording wins; the audit log keeps who set it.
- The in-app assistant (`/assistant`) uses the Google Gemini free tier (`GEMINI_API_KEY`). Its quota is limited and Google may process the questions and the data returned by its read-only tools; it only answers from data the signed-in user may already read. It cannot create or change records.
- Error review (`/anomalies`, and the assistant's `review_mistakes` tool) is rule based and computed on demand over at most 31 days: sales below cost, discounts over `ANOMALY_DISCOUNT_PCT` (default 20%), credit sales without a customer, unpaid cash invoices, credit-limit overrides, returns without an original invoice, repeated cancellations, possible duplicate invoices, visits logged as sale/collection without an invoice/receipt, negative representative custody or stock, cashbox differences, and customer registration gaps. Findings are prompts for review, not proof of wrongdoing. Every 15 minutes between 08:00 and 22:00 (business time zone) today's new findings of medium severity or higher (`ANOMALY_PUSH_MIN_SEVERITY`) are pushed to users with `reports:view` who signed in to the mobile app on their phone; `ANOMALY_PUSH_DISABLED=true` turns this off. Which findings were already sent is kept in memory only, so a restart can repeat that day's findings in one summary, and several API instances would each send.
