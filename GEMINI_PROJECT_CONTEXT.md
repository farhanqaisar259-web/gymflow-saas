# GymFlow ERP — complete project context for Gemini

Use this document as the working description of the current GymFlow repository. Read the
actual code before changing behavior: code, migrations, and current tests are authoritative.
Some older module documents describe an earlier stage and list features as future work even
though migrations 013–019 later implemented them. Preserve existing changes and tenant data.
Never reset the repository, drop the configured database, or run destructive fixture tests
against a shared database.

## 1. Product summary

GymFlow is a private, multi-tenant gym ERP/SaaS application. It manages organizations,
staff access, people and their business roles, gym members, subscriptions, admission,
attendance, accounting, HR, payroll, employee loans, trainers, inventory, purchasing,
retail sales, documents, reports, internal staff messaging, organization appearance, games, and Personal AI.

It is not a public consumer signup product. The first organization administrator is created
with a server-side bootstrap command. Administrators then create staff accounts and assign
organization-specific roles and permissions. A user may belong to multiple organizations and
selects the active organization in the application header. All business data and permissions
are scoped to that active organization.

Current local application state on 2026-10-12:

- Database target: local development MySQL/MariaDB at `127.0.0.1`, database `gymflow`.
- Migrations 001 through 019 are applied.
- The migration repair for Employees, Chart & Journals, and Messages is complete.
- A pre-migration local backup exists under the ignored `.local-backups/` directory.
- The repository working directory has user and prior-agent changes; do not discard them.
- This workspace does not contain usable Git metadata, so do not assume `git diff` can recover
  or identify the user's original changes.

## 2. Technology and repository layout

### Frontend

- `client/`: React 19 single-page application, Vite 8, React Router 7.
- Plain React state/context; there is no Redux or other global state library.
- `client/src/api/client.js`: shared cookie-authenticated API client, CSRF header handling,
  active `X-Organization-Id` header, common error conversion, SSE and file-download helpers.
- `client/src/auth/`: authenticated user/organization state and route guards.
- `client/src/layouts/AppLayout.jsx`: responsive application shell, navigation, organization
  switcher, account menu, and permission-aware sidebar.
- `client/src/features/`: domain UIs and API wrappers.
- `client/src/components/ui/`: shared buttons, forms, alerts, modal, loading, empty/error state,
  confirmations, badges, icons, and toast notifications.
- `client/src/App.css` and feature CSS files implement the responsive visual system.

### Backend

- `server/`: Node.js CommonJS application using Express 5.
- `server/src/app.js`: middleware order and all `/api/v1` route mounts.
- `server/src/modules/`: domain route/controller/service/repository modules.
- `server/src/middleware/`: authentication, organization resolution, permission enforcement,
  CSRF, validation, rate limits, security headers, request IDs/logging, and safe errors.
- `server/src/db/`: `mysql2` connection pool, transaction helper, health check, and migration
  runner.
- `server/migrations/`: ordered migrations 001–019.
- `server/test/`: Node test runner unit and isolated-database integration suites.
- `database/mysql/gymflow.sql`: baseline MySQL schema loaded by migration 001.

### Runtime dependencies

- Node.js 20.19 or newer.
- MySQL 8.0.16+ or XAMPP MariaDB 10.4+.
- Server: Express 5, mysql2, dotenv, cors, OpenAI Node SDK.
- Client: React 19, React DOM, React Router, chess.js.
- The API is the only application component that talks to MySQL. phpMyAdmin is optional.

## 3. Core architecture and request contract

The normal request flow is:

```text
React page -> feature API wrapper -> shared API client
  -> Express route -> authentication -> organization membership -> permission/CSRF/validation
  -> service -> repository/transaction -> MySQL
```

Successful JSON responses use `{ "data": ..., "meta": ... }`. Errors use:

```json
{
  "error": {
    "code": "STABLE_CODE",
    "message": "Safe user-facing message",
    "requestId": "uuid",
    "fields": {}
  }
}
```

The browser sends session cookies with every API request. Mutations also send the CSRF token
from the `gym_csrf` cookie in `X-CSRF-Token`. Organization endpoints receive the selected
organization in `X-Organization-Id`; the server verifies active membership and never trusts an
organization ID from a request body. Financial and other retry-sensitive mutations may require
`Idempotency-Key`.

Missing-table and missing-column database failures map to HTTP 503 with
`DATABASE_MIGRATION_REQUIRED`. Other unknown exceptions are sanitized. Raw SQL/vendor errors,
request bodies, passwords, tokens, Base64 images, and stacks are not returned or logged.

## 4. Authentication, organizations, users, roles, and permissions

### Authentication

- `POST /api/v1/auth/login`: private login, rate limited to ten attempts per 15 minutes.
- `GET /api/v1/auth/me`: returns current user, active organization options, roles, and effective
  permissions.
- `POST /api/v1/auth/logout`: CSRF-protected session revocation.
- `PATCH /api/v1/auth/profile`: edit the signed-in user's allowed profile fields.
- `POST /api/v1/auth/change-password`: verifies and replaces the user's password.
- Passwords use the project's secure password hashing module; credentials are separate from
  profile and organization membership rows.
- Sessions live in `user_sessions`; deactivation revokes relevant active sessions.
- No public signup, invitation link, or password-reset email flow exists.

### Authorization model

```text
global user -> organization membership -> organization-owned role -> catalog permissions
```

- One global user can have memberships in multiple organizations.
- Roles belong to an organization. Effective permissions are resolved from current role
  assignments, not copied into user records.
- The server enforces authorization. UI route/nav hiding is only convenience.
- The per-organization system Administrator role receives the full permission catalog, cannot
  be deleted, and cannot have its required authority reduced.
- The final active administrator cannot be demoted or deactivated.
- Custom roles cannot be deleted while assigned.

### User administration

- List/search users and view membership detail.
- Create a staff user with identity/contact details, initial password, organization role, and
  status.
- Update permitted staff profile fields.
- Activate/suspend membership, reassign a role, and administratively set a new password.
- Direct account creation and People-based optional provisioning both require a valid tenant role.
- People/profile workflows cannot silently grant the system Administrator role.

Routes: `/api/v1/users`, `/api/v1/users/roles`, and membership-specific update/status/role/
password routes. Permission keys: `users.read`, `users.create`, `users.update`,
`users.status.manage`, `users.roles.manage`, `users.password_reset`.

### Role administration

- List roles and permission catalog.
- Create/edit non-system roles.
- Delete only unassigned non-system roles.
- Read and replace a role's permission set after validating every key against the catalog.

Routes: `/api/v1/roles`, `/api/v1/roles/catalog`, and role permission routes. Permission keys:
`roles.read`, `roles.create`, `roles.update`, `roles.delete`, `roles.permissions_manage`.

## 5. Dashboard

`/dashboard` is available to authenticated users. It reads only the active organization and
shows staff totals/status, member totals/status, active/upcoming subscriptions, today's member
attendance, product count and five most recent products, plus six recent security audit events.
Dashboard data is summary data; it does not replace domain ledgers or reports.

## 6. Shared identity and People

`people` is the canonical real-world identity inside one organization. A Person is different
from a login account. One person can have several business profiles without duplicating name and
contact information:

- Employee profile.
- Gym member profile.
- Retail customer profile.
- Vendor profile (individual or company).
- A linked login account when explicitly provisioned.

The People UI at `/people` supports listing/searching, creating, viewing details, editing, and
adding supported business profiles to an existing identity. Creation can optionally provision a
non-admin staff account. Tenant-composite foreign keys prevent links to another organization.

Important behavior:

- A person/profile does not automatically receive login access.
- Adding another profile reuses the same `person_id`.
- Creating a profile does not create fake accounting balances or vouchers.
- Existing member and staff identities were backfilled into People by migration 011.

APIs: `/api/v1/people`, `/api/v1/employees`, `/api/v1/retail-customers`, `/api/v1/vendors`.
Permissions: `people.*`, `employees.*`, `customers.*`, and `vendors.*` read/create/update keys.

## 7. Members, plans, subscriptions, admissions, and attendance

### Gym members

The `/members` workspace lists and searches organization members, creates a member, views details,
edits allowed fields, changes active/inactive status, and archives a member. A member may link to
an existing Person. Archived records remain for history and cannot be treated as deleted.

Permissions: `members.read`, `members.create`, `members.update`, `members.status.manage`,
`members.archive`.

### Membership plans

The `/membership-plans` workspace manages plans with name, price/currency, fixed-day duration,
description/status, and validation. Plans are activated/deactivated rather than destroying
historical price context. Permissions: `membership_plans.read/create/update/status.manage`.

### Member subscriptions

Subscriptions are nested under a member. Staff can list/detail, assign a plan, renew a current
subscription, or cancel it. The system snapshots plan price/duration into the subscription.
Fixed-day periods are inclusive; renewals form contiguous periods. Validation prevents periods
before member joining, invalid dates, and already-expired assignments.

Permissions: `subscriptions.read`, `subscriptions.create`, `subscriptions.renew`,
`subscriptions.cancel`.

### Admissions

Admission is the atomic member-onboarding and initial financial workflow. It connects member,
plan, subscription, charge, optional immediate payment, accounting transactions/vouchers, and
audit records in one database transaction. A failure rolls the whole operation back.

The server calculates plan price, discount, additional charges, net charge, initial payment, and
outstanding balance; it rejects overpayment and mixed/unsupported accounting currency behavior.
Cancellation reverses the initial receipt if present, reverses the charge, cancels the linked
subscription, updates admission state, and writes audit history atomically. Repeated requests are
idempotent and do not reverse twice.

Permissions: `admissions.view/create/edit/cancel`.

### Gym-member attendance

The `/attendance` workspace supports member lookup, membership eligibility, check-in, checkout,
history, check-in lists/details, analytics, reports, CSV export, and audited corrections.

- Check-in eligibility comes from active membership/subscription rules.
- Business dates use strict UTC date semantics.
- Duplicate same-policy check-ins are rejected.
- Checkout must follow check-in.
- Corrections preserve old/new timestamps and a reason in history.
- Analytics and report filters are bounded; CSV neutralizes spreadsheet formulas.

Permissions: `attendance.read`, `attendance.check_in`, `attendance.check_out`,
`attendance.correct`.

## 8. Accounting and customer ledgers

GymFlow uses immutable, organization-scoped, double-entry accounting. Balances are derived from
posted entries; the application never directly overwrites a financial balance.

### Chart of accounts

Accounts have category (`asset`, `liability`, `equity`, `income`, `expense`), optional same-category
parent, postable/group/control flags, type, status, and system key. Party subledgers point to a
control account:

- Member/customer receivables roll into Accounts Receivable.
- Vendor payables roll into Accounts Payable.
- Employee payables roll into Employee Payables.
- Control/group/inactive accounts cannot receive direct postings.

The `/accounting` workspace shows Chart & Journals, allows authorized account creation, persistent
voucher drafts, posting, and year-to-date trial balance.

### Vouchers and transactions

- Supported manual voucher types: RV (receipt), PV (payment), JV (journal), CV (cash), with legacy
  TV still readable.
- Drafts and draft lines are persistent but do not affect balances.
- Posting locks and validates the draft and accounts, converts money to integer cents, requires at
  least two distinct valid ledgers, requires exactly one debit or credit per line, and requires
  equal totals.
- CV is restricted to appropriate cash/bank behavior.
- Voucher numbers come from locked per-organization/type sequences.
- Posted transactions and lines are never edited or deleted through the API.
- Corrections use linked compensating reversal transactions with swapped debit/credit entries.
- Idempotency keys and source identities prevent duplicate posting.

### Customer receivables and payments

Admission charges debit the member receivable and credit Membership Revenue. A payment debits the
selected active cash/bank account and credits the member receivable. Outstanding is computed from
posted entries. The payment transaction locks the relevant rows and recomputes outstanding, so
concurrent requests cannot over-consume it. Overpayments are rejected; customer advances and
per-invoice receipt allocation are not currently supported.

The application provides customer statements, running/opening/closing balances, filtered entries,
CSV export, outstanding customers, daily/summary reports, vouchers, transactions, account
statements, and trial balance. UI currency presentation is PKR and mixed-currency accounting is
not supported.

Permissions include `accounting.ledger.view`, `accounting.transaction.view/create`,
`accounting.accounts.manage`, `accounting.vouchers.manage/post`, `vouchers.view/create/cancel/reverse`,
`customers.ledger.view`, `customers.payment.receive`, and accounting report view/export.

## 9. HR, payroll, tasks, leave, and employee loans

The `/hr` workspace is based on shared People/Employee identities. Employees may exist without a
login and may also be gym members. Employee attendance is deliberately separate from gym-member
attendance.

### Organization and employee records

- Departments have code/name/description/status and permission-controlled lifecycle.
- HR catalogs include designations, shifts, leave types, and pay components.
- Employee metadata includes department, designation, shift, manager, employee code, job title,
  employment type, trainer flag, hire/end date, base salary, emergency contact, and status.
- Employee records and profile links remain tenant-scoped.

### Employee attendance

- Check in and check out employees.
- One employee attendance row per business date.
- Checkout cannot precede check-in.
- Corrections store previous data, reason, correcting actor, and time.
- No automatic absence scheduler, overnight/multiple-shift attendance, or inferred policy exists.

### Leave

- Create leave types and employee leave requests.
- Leave days are inclusive calendar days.
- Overlapping pending/approved requests are rejected.
- Authorized reviewers approve/reject; an employee-linked user cannot approve their own request.
- Supported completion flows include cancellation with audit history.

### Tasks

- Create focused employee tasks and update their status/details under HR task permissions.

### Payroll

- Reusable fixed or percentage pay components can be assigned effectively to an employee.
- Calculations use integer cents; percentage components apply to base salary, fixed components once.
- Employee/period uniqueness prevents duplicate payroll runs.
- Calculation and approval are distinct.
- Approval posts balanced payroll expense versus employee payable through the accounting engine.
- Completion migration 017 adds mapped salary payment and payroll reversal workflows. Payment and
  reversal remain permission-controlled, transactional, idempotent, audited, and linked to the
  original accounting records.
- There is no automatic payroll proration or statutory tax engine.

### Employee loans

- Request/review loans, disburse approved loans, and record repayments.
- Completion workflows use configured financial mappings and balanced accounting entries.
- Operations are tenant-scoped, state-validated, idempotent where financial, and audited.

Permissions are granular: `hr.employees.manage`; attendance read/manage; leave read/manage/review;
task read/manage; payroll read/manage/approve/reverse; loan read/manage.

## 10. Trainers

Trainer profiles extend active employee profiles; no duplicate Person is created.

- Create/update trainer profile data.
- Define weekday availability; overlapping intervals are rejected.
- Assign a trainer to a member with historical start/end/status records.
- A member may have one active trainer assignment.
- End/reassign while retaining assignment history.
- Read history by trainer or member.

There is no full appointment/session calendar. Permissions: `trainers.read`, `trainers.manage`.

## 11. Products, inventory, purchasing, vendors, and retail

### Product catalog

Products are tenant-owned and support name/description, selling price, SKU, category, unit,
barcode, purchase cost, reorder level, and status. The basic Product UI supports list/create/update/
delete according to `products.read/create/update/delete`. Commerce adds stock behavior; a product
row is not itself a stock balance.

### Inventory

- Multiple organization locations.
- Immutable stock movements plus a transactionally maintained location/product balance cache.
- Opening/correction adjustments require a reason.
- Perpetual weighted-average cost per product/location.
- Negative stock is rejected while the balance row is locked.
- Transfers move quantity/cost between locations without creating accounting transactions.
- Transfer requests are idempotent and transactional.
- A dedicated race test proves two simultaneous transfers of seven units from the same ten-unit
  balance result in one success, one conflict, no partial rows, and conserved quantity/value.

### Purchasing

- Vendor profiles are shared-identity business roles.
- Create purchase orders and move through authorized status approval.
- Receive partial goods receipts; receipts increase stock but do not independently create payable.
- Create/approve supplier bills; bill recognition posts inventory/expense and vendor payable.
- Pay bills through selected cash/bank accounts.
- Migration 017 adds receipt reversal, supplier-bill reversal, and partial purchase returns with
  stock/accounting/audit integrity and idempotency.

### Retail

- Create posted retail sales.
- Sale reduces stock and freezes cost per sale line.
- Financial posting covers cash/bank, sales revenue, cost of goods sold, and inventory.
- Migration 017 adds sale returns/refunds with inventory and balanced financial reversal behavior.

Before financial commerce operations, configure active postable accounts for inventory asset,
COGS, and sales revenue. Missing mappings fail safely. Sales do not currently implement a general
tax/discount engine. The current `/commerce` React page is primarily an overview of inventory,
purchase-order counts, and sale counts; the backend exposes the fuller workflows.

Permissions: inventory read/manage/adjust/transfer/accounting.configure; purchasing read/manage/
approve/receive/pay/reverse; retail read/sell/refund.

## 12. File manager

The `/files` workspace stores document metadata in MySQL and bytes under server-controlled
`FILE_STORAGE_ROOT` (default `server/storage`). Disk names are opaque SHA-256-derived keys;
responses never expose paths/storage keys.

- Folder creation, rename/update, soft-delete/trash, and restore.
- Document upload, list, search, rename/move, trash, restore, and authorized download.
- Attachment links to employee, member, vendor, purchase order, or purchase bill.
- Supported uploads: PDF, PNG, JPEG, TXT, CSV.
- Default maximum is 5 MiB, configurable with `FILE_MAX_BYTES`; API parser is bounded.
- Binary signatures, MIME, safe basename, traversal/control characters, and stored checksum are
  validated.
- Downloads are forced attachments and bytes are verified against stored SHA-256.
- Sensitive documents additionally require `files.sensitive`.
- Attached downloads also require suitable access to the underlying business domain.

There is no bundled malware scanner. MySQL metadata and file storage must be backed up/restored
together. Permissions: `files.read`, `files.manage`, `files.sensitive`.

## 13. Reporting

`/reports` provides financial, HR, gym, commerce, and document-metadata reports from authoritative
transaction tables. There is no reporting replica/cache.

- Operational reports require `reports.view`.
- Financial reports require `reports.financial`.
- Payroll/loan aggregates require `reports.hr_sensitive`.
- CSV export requires `reports.export` and rechecks financial authority.
- Date ranges are inclusive UTC business dates, capped at 366 days.
- Output/detail sizes are bounded; CSV is capped at 10,000 rows, UTF-8 BOM, correctly quoted, and
  protected against spreadsheet formula injection.
- Financial results use posted entries. Trial balance avoids control/subledger double counting.
- P&L uses income/expense categories. Cash/bank, customer receivable, and vendor payable come from
  ledger entries at the selected cutoff.
- Commerce valuation uses quantity times stored weighted-average cost; historical margin uses the
  sale line's frozen cost.
- Gym collections come from accounting entries, not plan sticker prices.
- Document reports expose metadata only.

These are operational reports, not a claim of statutory financial statements. No formal aging,
comparative periods, organization consolidation, PDF export, scheduled delivery, or statutory
closing adjustments are implemented.

## 14. Staff messaging

`/messages` is an internal, WhatsApp-style text workspace for active staff accounts in the current
organization.

- Search contacts by name, email, or role.
- Contacts are active user accounts with active organization membership. A Person/Employee without
  a login is not a contact; customers are not automatically contacts.
- Create direct or group conversations with 1–19 other staff and a conversation name/first message.
- Search existing conversations, open thread, send text up to 4,000 characters, see sender/time and
  unread counts, and mark the opened conversation read.
- The latest 100 threads and latest 500 messages per thread are shown; older rows remain stored.
- Inbox and open thread poll every three seconds while visible, so messages arrive without a page
  reload. Drafts and scroll position are preserved; polling retries after interruption and stops
  on navigation/unmount.
- Responsive desktop and mobile layouts include a mobile back-to-chat-list flow.
- Organization switching resets chat state.
- Thread creation/sending is audited.

Messaging has no separate role permission flags: administrator, boss, manager, admission staff,
and other active staff can discover active colleagues and start conversations. Only participants
can read or send in a thread. Even an administrator cannot inspect a conversation they did not
join. Cross-tenant and inactive recipients are rejected.

Current boundaries: polling rather than WebSocket, no attachments/calls, no typing/online state,
no push notifications, no message edit/delete, no participant changes, no individual delivery/read
receipts, and no WhatsApp integration.

## 15. Games

Games are available to every authenticated user and stay separate from business records except
for final score persistence. The hub provides organization leaderboard filters and these games:

- Chess: local or computer play using chess.js and a worker; legal moves, SAN history, check/checkmate,
  castling, undo, flip, hints, play as either color, restart/resign.
- Ludo: local multiplayer or computer opponents, controlled turns/dice/token rules, configurable
  players and computer difficulty.
- Gym Reaction: five-round random-delay reaction test with false-start handling.
- Memory Challenge: card matching with difficulty-specific pairs, moves/time/efficiency score.
- Target Trainer: timed targets, hit/miss accuracy and reaction metrics.
- Gym Snake: keyboard/touch navigation, pause, growth, collision, progressive speed.
- Gym Runner: jump/duck endless runner with procedural obstacles and difficulty progression.
- Emoji Bounce: horizontal steering and automatic bouncing across normal/moving/boost platforms.

The result API supports persisted game keys currently accepted by migrations; legacy six-game
documentation predates the later browser-only Chess/Ludo addition, so inspect `gameCatalog.js` and
server validation before altering persistence. Each legitimate completed persisted run has a client
UUID and submits at most once. The server validates score, duration, difficulty, metrics, payload
size, user, organization, and run uniqueness. Intermediate moves/ticks are not stored.

Leaderboard filters include game, difficulty, and time period. It shows each user's best matching
result with deterministic order: score descending, duration ascending, completion time ascending,
then ID. No anti-cheat reconstruction, offline queue, achievement/badge/streak/tournament system,
or full per-user game history UI exists.

## 16. Personal AI

`/ai` provides user-private, organization-scoped AI conversations. Conversations are owned by one
authenticated user in one organization; administrators do not automatically see them.

### Text, streaming, research, and vision

- Create/list/open/rename/soft-delete conversations.
- JSON message compatibility endpoint plus default authenticated POST-SSE streaming endpoint.
- Client request UUID makes retry idempotent; one assistant reply per user message.
- Stop generation aborts provider work. Failed/cancelled streams retain the user message for retry
  but never persist partial assistant content.
- One in-process generation per conversation/user prevents double generation.
- Optional hosted web search is model-selected for freshness-sensitive questions.
- Citations are normalized to bounded HTTPS URL/title/offset metadata, rendered safely, and stored
  with the assistant reply. Raw search query/tool/reasoning/provider payload is never exposed.
- Supports up to four JPEG/PNG/WEBP/non-animated GIF images, 2 MiB each and 6 MiB total. Server
  validates canonical Base64, signatures, animation, MIME, and filenames.
- Image bytes are transient and never stored; only bounded descriptors remain. Reopened history has
  placeholders and cannot re-inspect old pixels without reattachment.

### Voice

- Explicit browser WebRTC voice call with microphone permission.
- Server exchanges bounded SDP with OpenAI Realtime using its server-only permanent key and
  server-controlled model, transcription model, voice, VAD, tools, instructions, and expiry.
- Browser receives SDP answer and an opaque GymFlow lease, never a provider key.
- Server VAD supports interruption/barge-in.
- Only completed user/assistant transcript pairs are stored idempotently. No audio, chunks,
  partial transcripts, SDP, or raw events are persisted.
- Mute/end/one reconnect/expiry warning and cleanup are handled in the UI.
- One in-process active voice lease per organization/user; clustered deployments would need a
  shared lease store for global enforcement.
- Voice has no web search/tools and never requests camera. Raw/live video is explicitly unsupported.

### Media Studio

- Server-mediated image generation and image editing/transformation.
- Uses configured OpenAI image generation/edit models, bounded prompt/image validation, rate limit,
  and safe provider errors.
- Generated media behavior should be inspected in current `ai.service.js`, media controller, and UI
  before changing provider assumptions.

### Personal memory and GymFlow intelligence

- User-owned, organization-scoped memories by category: profile, preferences, goals, routines,
  interests, context, AI preferences.
- UI supports explicit CRUD and clear confirmation.
- Bounded relevant memory is injected into AI context.
- Read-only tools: member summary, attendance summary, subscription summary, recent activity
  summary, and a member's attendance. Queries are parameterized and tenant-scoped.

### Agent mode and Smart Actions

Agent mode is explicit and organization-persisted. The model receives only fixed schemas for
bounded read tools, member/plan lookup, and five write proposals:

1. Create member.
2. Update permitted member details.
3. Check in a member.
4. Assign a subscription.
5. Renew a subscription.

The model cannot directly mutate the database. A proposal stores exact validated arguments,
integrity hash, short expiry, state, and one-time confirmation-secret hash. The UI displays exact
details. Confirm/reject is authenticated, CSRF protected, rate limited, tenant/user bound, and
rechecks current permissions. Confirmation atomically claims the proposal and calls the existing
domain service. Completed/rejected/expired/failed actions cannot replay.

### AI security and configuration

- API/provider keys are server-only. Provider response storage is disabled where configured.
- All ownership is organization + user scoped.
- Message/conversation/image sizes, history context, output tokens, request rate, media rate, and
  voice creation are bounded.
- No arbitrary SQL, arbitrary server function, arbitrary URL fetch, filesystem path, or browser
  automation tool is available to the model.
- Text and citation titles render as escaped React content, never raw model HTML.
- Server can start without provider keys; calls fail with safe unavailable responses.
- OpenAI and Gemini provider-related code/tests exist; inspect current provider selection and
  environment configuration instead of assuming only one provider.

## 17. Audit, integrity, concurrency, and security conventions

- `security_audit_logs` records security and important domain transitions with actor, tenant,
  event type, request ID, and bounded metadata.
- SQL uses placeholders. Dynamic identifiers exist only through server allowlists.
- Tenant ownership is included in application queries and composite foreign keys where needed.
- Mutations use CSRF. Login, AI sends/actions/media/voice use bounded rate limits.
- Security headers deny framing and add production HSTS; CORS permits only configured client origin.
- Request IDs flow through logs and safe error responses.
- Date/time storage and business date calculations are designed around UTC.
- Financial and stock workflows use transactions, row locks, state validation, idempotency keys,
  immutable event/entry records, and reversals instead of destructive editing.
- Inventory transfer concurrency and accounting/payment concurrency have dedicated database tests.
- Database integration tests provision only generated `gymflow_test_<uuid>` databases and drop
  exactly those fixtures in `finally`.

## 18. Database migrations

1. `001_mysql_schema.js`: canonical baseline organizations, authentication, access control,
   members, plans, subscriptions, attendance, products, audit, and baseline AI-era schema snapshot.
2. `002_user_father_name.js`: staff identity extension.
3. `003_accounting_admissions.js`: admissions, ledgers, immutable transactions, vouchers, entries,
   payments, sequences, permissions.
4. `004_hr_departments.js`: department catalog and permissions.
5. `005_game_results.js`: persisted game results/leaderboard.
6. `006_gym_runner.js`: Runner result key extension.
7. `007_emoji_bounce.js`: Emoji Bounce result key extension.
8. `008_personal_ai.js`: AI conversations/messages.
9. `009_personal_memory.js`: AI memories.
10. `010_ai_action_approvals.js`: approval-backed agent actions and agent-mode persistence.
11. `011_shared_identity_roles_ledger.js`: People, employee/customer/vendor profiles, shared
    identities, profile/ledger links and backfill.
12. `012_core_accounting_engine.js`: chart categories/hierarchy/control accounts, voucher drafts,
    core accounting permissions.
13. `013_hr_gym_operations.js`: HR catalogs, employee attendance/leave/tasks/payroll/loans,
    trainers/availability/assignments, member checkout.
14. `014_inventory_purchasing_retail.js`: product stock metadata, locations/movements/balances,
    purchasing, bills/payments, retail sales, accounting mappings.
15. `015_file_manager.js`: attendance correction and file/folder/document/attachment metadata.
16. `016_reporting.js`: report permissions and operational query indexes.
17. `017_completion_workflows.js`: purchasing/sales returns, receipt/bill reversal, inventory
    transfer, payroll/loan completion mappings and workflows.
18. `018_staff_messaging.js`: message threads, participants, messages, read markers.
19. `019_appearance_settings.js`: tenant appearance JSON, manager permission, and audit ownership.

Migrations 013 onward intentionally reject simple destructive rollback where business history
would require supervised archival/reconciliation. Always migrate before starting matching code.

## 19. Current permission catalog grouped by domain

- Administration: `users.read`, `users.create`, `users.update`, `users.status.manage`,
  `users.roles.manage`, `users.password_reset`, `roles.read`, `roles.create`, `roles.update`,
  `roles.delete`, `roles.permissions_manage`.
- People: `people.read`, `people.create`, `people.update`, `employees.read`, `employees.create`,
  `employees.update`, `customers.read`, `customers.create`, `customers.update`, `vendors.read`,
  `vendors.create`, `vendors.update`.
- Members/plans/subscriptions: `members.read`, `members.create`, `members.update`,
  `members.status.manage`, `members.archive`, `membership_plans.read`, `membership_plans.create`,
  `membership_plans.update`, `membership_plans.status.manage`, `subscriptions.read`,
  `subscriptions.create`, `subscriptions.renew`, `subscriptions.cancel`.
- Admissions/attendance: `admissions.view`, `admissions.create`, `admissions.edit`,
  `admissions.cancel`, `attendance.read`, `attendance.check_in`, `attendance.check_out`,
  `attendance.correct`.
- Accounting: `accounting.ledger.view`, `accounting.transaction.view`,
  `accounting.transaction.create`, `accounting.accounts.manage`, `accounting.vouchers.manage`,
  `accounting.vouchers.post`, `accounting.reports.view`, `accounting.reports.export`,
  `customers.ledger.view`, `customers.payment.receive`, `vouchers.view`, `vouchers.create`,
  `vouchers.cancel`, `vouchers.reverse`.
- HR: `hr.departments.read`, `hr.departments.create`, `hr.departments.update`,
  `hr.departments.status.manage`, `hr.employees.manage`, `hr.attendance.read`,
  `hr.attendance.manage`, `hr.leave.read`, `hr.leave.manage`, `hr.leave.review`,
  `hr.tasks.read`, `hr.tasks.manage`, `hr.payroll.read`, `hr.payroll.manage`,
  `hr.payroll.approve`, `hr.payroll.reverse`, `hr.loans.read`, `hr.loans.manage`.
- Trainers: `trainers.read`, `trainers.manage`.
- Products/commerce: `products.read`, `products.create`, `products.update`, `products.delete`,
  `inventory.read`, `inventory.manage`, `inventory.adjust`, `inventory.transfer`,
  `inventory.accounting.configure`, `purchasing.read`, `purchasing.manage`,
  `purchasing.approve`, `purchasing.receive`, `purchasing.pay`, `purchasing.reverse`,
  `retail.read`, `retail.sell`, `retail.refund`.
- Files: `files.read`, `files.manage`, `files.sensitive`.
- Reports: `reports.view`, `reports.financial`, `reports.hr_sensitive`, `reports.export`.
- Settings: `settings.appearance.manage` controls organization appearance writes. All active staff
  can read the active theme; system administrators and authorized Manager roles can save/reset it.
- Messaging, Games, Dashboard, Profile, and Personal AI use authenticated active-membership access
  plus their own ownership/participant rules rather than catalog permissions.

Do not authorize from these grouped labels in new code. Use the exact keys already present in the
permission catalog and existing middleware patterns.

## 20. Frontend routes

- Public: `/login`.
- Authenticated: `/dashboard`, `/ai`, `/messages`, `/games`, individual game routes, `/profile`,
  `/access-denied`.
- Permission guarded: `/people`, `/members`, `/membership-plans`, `/attendance`, `/admissions`,
  `/hr`, `/hr/departments`, `/trainers`, `/products`, `/commerce`, `/files`, `/reports`,
  `/accounting`, `/accounting/customer-ledgers`, `/accounting/vouchers`,
  `/accounting/reports`, `/users`, `/roles`.
- Unknown routes redirect to `/dashboard`.

Chess and Ludo pages are lazy-loaded. The organization selector remounts the route outlet so page
state cannot accidentally carry between tenants.

## 21. API route families

All are under `/api/v1` except root and health:

- `/auth`: login/session/profile/password.
- `/dashboard`: organization summary.
- `/people`, `/employees`, `/retail-customers`, `/vendors`: shared identity and profiles.
- `/members`, `/membership-plans`, `/members/:memberId/subscriptions`: membership domain.
- `/attendance`: gym-member attendance, eligibility, analytics, reports, export, correction.
- `/admissions`: admission create/list/detail/cancel.
- `/accounting`: accounts, transactions, vouchers/drafts/posting/reversal, customer payments and
  statements, accounting reports/trial balance.
- `/hr`: departments, employees, catalogs, employee attendance, leave, tasks, payroll, loans.
- `/trainers`: profiles, availability, assignments/history/end.
- `/products`: product CRUD.
- `/commerce`: inventory items/locations/adjustments/mappings/transfers, purchase orders/receipts/
  returns/bills/payments/reversals, retail sales/returns.
- `/files`: folders, list/search, upload/download/update/trash/restore/attachment.
- `/reports`: financial/HR/gym/commerce/documents and CSV export.
- `/messages`: staff contacts, thread list/create/detail, send, mark-read.
- `/games`: final result submission and leaderboard.
- `/ai`: provider capabilities, conversations/messages/streaming, actions, voice, explicit
  unsupported video endpoint, media, and memories.
- `/users`, `/roles`: access administration.

Inspect route and validation modules for exact request schemas. Do not invent fields from UI labels.

## 22. Environment and operation

Essential development values:

```dotenv
NODE_ENV=development
PORT=5000
CLIENT_ORIGIN=http://localhost:5173
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=gymflow
DB_USER=root
DB_PASSWORD=
SESSION_TTL_HOURS=12
```

AI provider, realtime, transcription, voice, media, rate-limit, file storage, database TLS, and
proxy settings live only in server environment variables. Never put provider secrets in `VITE_*`
variables or source control.

Typical local commands:

```powershell
cd server
npm install
npm run db:check
npm run migrate
npm run bootstrap:admin
npm start

cd ..\client
npm install
npm run dev
```

Open `http://localhost:5173/login`. The bootstrap command prints a generated initial password only
on first creation and is idempotent afterward.

## 23. Testing and current evidence

Commands:

```powershell
cd server
npm test
npm run test:isolated

cd ..\client
npm test
npm run lint
npm run build
node scripts/verify-messages-browser.mjs
```

- Never point `RUN_DB_TESTS=true` at production/shared data. Prefer `npm run test:isolated`, which
  creates a random local database, migrates it, runs tests serially, and removes that database.
- Full isolated backend regression after messaging was introduced: 171 passed, 0 failed, 0 skipped.
- A later focused messaging suite added a long-history regression and passed 3/3.
- Frontend suite: 196 passed, 0 failed.
- Client lint passes with no findings.
- Production build passes; there is a non-failing main-chunk size warning (about 603 kB minified,
  165 kB gzip).
- Hidden Chrome messaging verification passes using production React output and fixture auth/API:
  incoming messages without navigation, draft preservation, sending, contacts, mobile layout,
  and zero runtime exceptions. It is not a live-database authenticated browser test.
- The configured local database has been queried successfully after migration across all nine
  organizations for employee directory/designations, chart, voucher drafts, journal lists, trial
  balance, and messaging. No unbalanced accounting transactions were found.
- OpenAI/Gemini provider tests use mocks unless explicit credentials/live verification are configured.

## 24. Important product boundaries

- Private staff system; no public registration/invitations.
- Tenant isolation and permission checks must remain server-enforced.
- Posted financial records and stock movements are corrected with reversals, returns, or adjustments,
  not deletion/editing.
- No formal fiscal-period closing, statutory tax/accounting certification, general customer-credit
  advance allocation, inventory tax/discount engine, scheduled reports, PDF reports, or organization
  consolidation.
- No malware scanner; files require operational backup and access controls.
- Messaging is internal polling-based text only.
- AI raw video/live video is unsupported; voice never uses camera.
- Games are recreation and scores, not HR/member performance records.
- No unknown PostgreSQL business-data migration is included. The runtime is MySQL/MariaDB.

## 25. Rules for future Gemini changes

1. Inspect relevant code, route validation, migrations, tests, and the most recent handoff section
   before proposing or editing.
2. Preserve tenant scope, CSRF, permission/ownership checks, parameterized SQL, audit events,
   idempotency, exact money, transaction boundaries, and immutable history.
3. Do not reuse browser-supplied organization/user identity as authority.
4. Reuse existing domain services for cross-module financial/business actions.
5. Add migrations rather than rewriting applied migrations. Do not automatically roll back tables
   containing business history.
6. Do not modify a real/shared database without explicit authorization and a verified target/backup.
7. Use `apply_patch` for focused file edits, preserve unrelated changes, and avoid repository resets.
8. Test the smallest relevant scope first, then run appropriate regression, lint, and build checks.
9. State honestly when browser/provider/live-environment checks are fixtures or unavailable.
10. Update `PROJECT_HANDOFF.md` with actual results and limitations after material work.

## 26. Primary reference files

- `README.md`: setup, operations, base architecture, authentication and deployment.
- `PROJECT_HANDOFF.md`: chronological implementation and verification state; newer sections override
  older status statements.
- `docs/accounting.md`, `docs/identity.md`, `docs/hr-gym-operations.md`,
  `docs/inventory-purchasing-retail.md`, `docs/file-manager.md`, `docs/reporting.md`,
  `docs/games.md`, `docs/personal-ai.md`, `docs/staff-messaging.md`,
  `docs/appearance-settings.md`.
- `client/src/App.jsx`: actual routed pages and permission guards.
- `client/src/layouts/AppLayout.jsx`: actual navigation and organization behavior.
- `server/src/app.js`: actual API mount points and middleware/parser order.
- `server/src/modules/**/**.routes.js`: actual endpoint and permission enforcement.
- `server/migrations/001...019`: actual schema evolution.
- `server/test/` and `client/test/`: verified behavior and edge cases.

When a prose statement conflicts with current code or a later migration/test, follow current code and
record the discrepancy before changing behavior.

## Appendix A. Current database table map

- Access and identity: `organizations`, `users`, `user_credentials`, `user_sessions`,
  `organization_memberships`, `roles`, `permissions`, `role_permissions`, `membership_roles`,
  `people`, `employee_profiles`, `retail_customer_profiles`, `vendor_profiles`.
- Member operations: `gym_members`, `membership_plans`, `member_subscriptions`,
  `attendance_check_ins`, `attendance_corrections`, `admissions`.
- Accounting: `accounting_ledgers`, `accounting_voucher_sequences`, `accounting_transactions`,
  `accounting_vouchers`, `accounting_transaction_entries`, `accounting_payments`,
  `accounting_voucher_drafts`, `accounting_voucher_draft_lines`.
- HR: `hr_departments`, `hr_designations`, `hr_shifts`, `hr_employee_attendance`,
  `hr_attendance_corrections`, `hr_leave_types`, `hr_leave_requests`, `hr_tasks`,
  `hr_pay_components`, `hr_employee_pay_components`, `hr_payroll_periods`,
  `hr_payroll_records`, `hr_payroll_lines`, `hr_employee_loans`, `hr_loan_repayments`.
- Trainers: `trainer_profiles`, `trainer_availability`, `trainer_member_assignments`.
- Inventory/purchasing/retail: `products`, `inventory_locations`, `inventory_movements`,
  `inventory_balances`, `inventory_account_mappings`, `inventory_transfers`,
  `inventory_transfer_lines`, `purchase_orders`, `purchase_order_lines`, `goods_receipts`,
  `purchase_bills`, `vendor_payments`, `purchase_returns`, `purchase_return_lines`,
  `retail_sales`, `retail_sale_lines`, `retail_returns`, `retail_return_lines`.
- Documents: `document_folders`, `documents`, `document_attachments`.
- Messaging: `staff_message_threads`, `staff_message_participants`, `staff_messages`.
- Settings: `organization_appearance_settings`.
- AI: `ai_conversations`, `ai_messages`, `ai_memories`, `ai_action_approvals`.
- Games and platform: `game_results`, `security_audit_logs`, `schema_migrations`.

## Appendix B. Accounting examples

For a PKR 10,000 membership charge:

```text
Debit  Customer receivable       10,000
Credit Membership Revenue        10,000
```

For a PKR 4,000 receipt:

```text
Debit  Selected Cash/Bank         4,000
Credit Customer receivable        4,000
```

Outstanding becomes PKR 6,000. A later PKR 6,000 receipt makes it zero. Discounts reduce the
charge before posting; additional charges increase it. Each transaction remains balanced and its
entries remain immutable.
