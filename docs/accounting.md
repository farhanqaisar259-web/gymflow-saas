# GymFlow accounting engine

Migration `012_core_accounting_engine.js` extends the original admission ledger into the
Command 2 accounting foundation. `accounting_ledgers` holds both general-ledger accounts and
party subledgers, but they are explicitly distinguished:

- General-ledger accounts have an `account_category` (`asset`, `liability`, `equity`, `income`,
  or `expense`), optional same-category parent, and postable/group/control flags.
- Customer, vendor, and employee party subledgers have `control_account_id`. Their entries roll
  into Accounts Receivable, Accounts Payable, or Employee Payables in the trial balance. Control
  accounts cannot be posted directly, avoiding double counting.
- Voucher drafts and lines are persisted separately. Drafts do not affect balances. Posting
  locks and validates the draft, active tenant-owned accounts, monetary precision and equality,
  then creates the existing immutable transaction/voucher/entry records atomically.

RV, PV, JV and CV are supported for new manual vouchers; TV remains readable as the legacy
contra code. CV is restricted to cash/bank accounts. Posted vouchers are never edited or
deleted. Corrections use the existing linked compensating reversal workflow.

New APIs include `/accounting/voucher-drafts`, `/accounting/voucher-drafts/:id/post`,
`/accounting/accounts/:ledgerId/statement`, and `/accounting/reports/trial-balance`. New
permissions are `accounting.accounts.manage`, `accounting.vouchers.manage`, and
`accounting.vouchers.post`; only existing system administrator roles receive them during the
migration. All organization scope comes from authenticated middleware.

GymFlow uses a tenant-scoped, posted double-entry ledger. A customer balance is never edited directly: it is always the sum of that customer's posted debits less posted credits.

## Accounting lifecycle

Admission, subscription creation, the admission record, charge posting, optional immediate receipt, voucher allocation, and audit records run in one MariaDB transaction. Any failure rolls the complete operation back.

For a Rs. 10,000 membership:

1. The admission charge posts a journal voucher such as `JV-000001`:

   | Ledger | Debit | Credit |
   | --- | ---: | ---: |
   | Customer receivable | Rs. 10,000 | - |
   | Membership Revenue | - | Rs. 10,000 |

   Total debit and credit are both Rs. 10,000. Customer outstanding is Rs. 10,000.

2. An immediate or later Rs. 4,000 payment posts a receipt voucher such as `RV-000001`:

   | Ledger | Debit | Credit |
   | --- | ---: | ---: |
   | Selected Cash or Bank ledger | Rs. 4,000 | - |
   | Customer receivable | - | Rs. 4,000 |

   Total debit and credit are both Rs. 4,000. Customer outstanding is now Rs. 6,000.

3. A later Rs. 6,000 receipt posts another balanced RV. The customer ledger then contains Rs. 10,000 total debit and Rs. 10,000 total credit, so the final balance is zero.

Discounts reduce the charge before it is posted. For a Rs. 10,000 plan with a Rs. 1,000 discount, the customer and revenue entries are both Rs. 9,000. Additional charges increase the net charge.

## Posting and integrity rules

- Every posting passes through `AccountingService.postTransaction`.
- Monetary validation uses integer cents before DECIMAL values are stored.
- A transaction requires at least two distinct, active ledgers owned by the selected organization.
- Every line contains exactly one positive debit or credit, and total debit must equal total credit.
- The database constrains voucher numbers, idempotency keys, business source references, transaction lines, and customer-ledger ownership.
- Voucher numbers are allocated from a locked organization-and-type sequence (`JV`, `RV`, `TV`, or `PV`). Customer receipts use RV; customer charges use JV.
- Posted rows are immutable through the application. There are no update or delete endpoints for transactions or entries.
- Corrections create linked reversal transactions with debit and credit sides swapped. Originals remain visible and are marked reversed.
- An admission cancellation reverses its initial receipt (when present), reverses its charge, cancels the linked subscription, updates the admission, and records audit events in one transaction.
- Overpayments are rejected. Customer advances are intentionally not inferred from a negative balance.
- Payment posting locks the customer and receivable ledger and calculates the available outstanding inside the transaction, preventing two concurrent requests from consuming the same balance.

Draft form state exists only in the client. The database accounting tables contain posted or reversed financial records; an incomplete form is not a financial transaction.

## Data model

Migration `003_accounting_admissions.js` adds:

- `accounting_ledgers`: organization-owned customer receivable, revenue, cash, bank, and extensible account types.
- `accounting_voucher_sequences`: concurrency-safe, per-organization voucher series.
- `accounting_transactions`: immutable posting identity, source, status, actor, idempotency, and reversal link.
- `accounting_vouchers`: formal voucher number/type/date and reversal link.
- `accounting_transaction_entries`: normalized debit and credit lines.
- `admissions`: member, plan, subscription, calculated amounts, charge/receipt, and cancellation links.
- `accounting_payments`: customer receipt metadata and selected cash/bank account.

It reuses `organizations`, `users`, `roles`, `permissions`, `gym_members`, `membership_plans`, `member_subscriptions`, and `security_audit_logs`. One `customer_receivable` ledger is created lazily for each financially active member. Every organization receives system `Membership Revenue` and `Main Cash` ledgers; additional cash/bank ledgers can be created with the ledger API.

## HTTP API

All routes are under `/api/v1`, require an authenticated organization context, and enforce backend permissions. Mutations also require CSRF validation. Posting mutations require an `Idempotency-Key` header.

- `GET /admissions`
- `POST /admissions`
- `GET /admissions/:admissionId`
- `POST /admissions/:admissionId/cancel`
- `GET /accounting/ledgers`
- `POST /accounting/ledgers`
- `GET /accounting/transactions`
- `GET /accounting/vouchers`
- `POST /accounting/transactions/:transactionId/reverse`
- `GET /accounting/members/:memberId/ledger`
- `GET /accounting/members/:memberId/ledger.csv`
- `POST /accounting/members/:memberId/payments`
- `GET /accounting/reports/outstanding`
- `GET /accounting/reports/summary`
- `GET /accounting/reports/daily`

The statement API returns customer and latest admission/membership context, opening balance, filtered ledger lines, running balances, and closing balance. CSV export uses the same server-side statement query.

## Permissions and audit

The migration adds `admissions.view`, `admissions.create`, `admissions.edit`, `admissions.cancel`, `customers.ledger.view`, `customers.payment.receive`, `vouchers.view`, `vouchers.create`, `vouchers.cancel`, `vouchers.reverse`, `accounting.ledger.view`, `accounting.transaction.view`, `accounting.transaction.create`, `accounting.reports.view`, and `accounting.reports.export`.

System administrator roles receive the new catalog entries. Other roles must be granted only the actions they need. The server never accepts an organization ID in a posting body; organization ownership comes from authenticated middleware and every repository query is organization-scoped.

Audited events include admission creation/cancellation, charge and receipt posting, rejected payment attempts, transaction reversal, and accounting configuration changes. Authentication secrets are not included in accounting audit metadata.

## Reports and current boundaries

The application provides customer statements, CSV export, outstanding customers, daily charges/receipts, revenue and cash/bank summaries, and the voucher/transaction register. All values come from accounting entries.

Current intentional boundaries:

- No fiscal-period table exists yet, so posting validates dates but cannot close a formal period.
- Account removal and editing are intentionally not exposed; accounts can be added and grouped,
  while historical account identity remains stable.
- Payroll, inventory, purchase, membership-renewal, and retail-sale integrations remain future
  commands. They must call the central posting service with an idempotency key rather than alter balances.
- There is no customer-credit/advance workflow; receipts above outstanding are rejected.
- Receipts reduce the customer's aggregate receivable and are not allocated to individual admissions.
- The UI formats accounting reports in PKR. The admission record retains the plan's currency code, but mixed-currency accounting is not supported.
- Browser end-to-end automation is not included; API integration, frontend unit, lint, and production-build checks cover this delivery.
- No PostgreSQL business rows are migrated by this feature.

## Verification

Run the full database-backed suite only against a migrated test/local database:

```powershell
cd server
$env:RUN_DB_TESTS='true'
npm test

cd ..\client
npm test
npm run lint
npm run build
```

The accounting integration test creates isolated fixture organizations and proves the Rs. 10,000 charge, Rs. 4,000 and Rs. 6,000 receipts, database-derived zero balance, balanced postings, rollback, uniqueness, reversal, concurrency handling, tenant isolation, permissions, invalid-ledger and overpayment rejection, and audit events. Fixture data is removed afterward.
