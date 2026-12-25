# GymFlow repository audit and upgrade checklist

Audit date: 2026-10-12. This document records the pre-upgrade application rather than replacing
older domain documentation. Source, migrations, and executable tests remain authoritative.

## Safety checkpoint

The workspace has no `.git` directory, so a Git commit could not be created without inventing new
repository history. Before implementation, the source was archived to the ignored local backup:

`C:\Users\Kaleem\my-app\.local-backups\gymflow-source-pre-upgrade-20261012-172951.zip`

- Size: 1,385,765 bytes
- SHA-256: `25AB948EA5AA5EEEEA604DCC61A2A7A04C22A58E8D8F2D626DE06BD11818663F`
- Excluded: dependency folders, generated client build, previous backups, and `.env` secrets.

No database was copied, reset, dropped, or written as part of this checkpoint.

## Architecture and dependencies

- 437 non-generated repository files were inventoried; the frontend audit covered 158 source files
  (86 JSX, 64 JavaScript, 5 CSS) and 30 client test files.
- Client: React 19, React Router 7, Vite 8, JavaScript, plain CSS, local/context state, and
  `chess.js`. There is no Redux, Tailwind, query cache, form framework, or WebSocket library.
- Server: Node/CommonJS, Express 5, `mysql2`, CORS, dotenv, OpenAI SDK, and 21 ordered migrations.
- Runtime: authenticated React SPA -> `/api/v1` Express API -> MySQL/MariaDB. Only the API accesses
  the database.
- Shared API behavior: cookie session, active `X-Organization-Id`, double-submit/server-bound CSRF,
  structured errors, SSE, downloads, and global handling of expired authentication.
- Security middleware: request IDs/logging, security headers, bounded body parsers, authentication,
  active organization membership, live role permissions, CSRF, validation, rate limits, safe 404
  and error envelopes.
- Business services use parameterized SQL. Financial, stock, and many lifecycle operations use
  transactions, row locks, idempotency, immutable entries/movements, linked reversals, and audit
  events.

## Complete client route and page inventory

Public route:

- `/login`: staff login.

Authenticated routes without a catalog permission (ownership/participation rules may still apply):

- `/dashboard`, `/ai`, `/messages`, `/games`, `/profile`, `/access-denied`.
- Games: `/games/chess`, `/games/ludo`, `/games/reaction`, `/games/memory`,
  `/games/target-trainer`, `/games/snake`, `/games/runner`, `/games/emoji-bounce`.

Permission-routed pages:

| Route | Page | Route permission |
| --- | --- | --- |
| `/people` | Shared identity and business profiles | `people.read` |
| `/members` | Members, subscriptions, member history | `members.read` |
| `/membership-plans` | Membership plan catalog | `membership_plans.read` |
| `/attendance` | Member check-in, register, analytics/export | `attendance.read` |
| `/admissions` | Atomic admission/accounting workflow | `admissions.view` |
| `/hr` | Employee/HR operations | `employees.read` |
| `/hr/departments` | Department lifecycle | `hr.departments.read` |
| `/trainers` | Trainer directory | `trainers.read` |
| `/products` | Product catalog | `products.read` |
| `/commerce` | Inventory, purchasing and retail | `inventory.read` |
| `/files` | File manager | `files.read` |
| `/reports` | Cross-domain reports | `reports.view` |
| `/accounting` | Chart, journal drafts, trial balance | `accounting.ledger.view` |
| `/accounting/customer-ledgers` | Customer statements/receipts | `customers.ledger.view` |
| `/accounting/vouchers` | Posted voucher register/reversal | `vouchers.view` |
| `/accounting/reports` | Accounting summaries | `accounting.reports.view` |
| `/users` | Staff access administration | `users.read` |
| `/roles` | Roles and permission catalog | `roles.read` |
| `/settings/appearance` | Organization appearance studio | `settings.appearance.manage` |

The index and unknown routes redirect to `/dashboard`. Chess and Ludo are lazy-loaded. Switching
organization remounts the active route outlet to prevent tenant state leakage.

## Navigation inventory before this phase

- Workspace: Dashboard, Personal AI, Messages, Games, People, Members, Attendance, Membership
  plans, Admissions, Products.
- Human Resources: Employees, Departments.
- Training: Trainers.
- Operations: Inventory & retail, Files.
- Reporting: Reports.
- Accounting: Chart & journals, Customer ledgers, Vouchers, Reports.
- Administration: User, Role.
- Settings: Appearance.
- Account: My profile.

The header contains mobile navigation, page context, organization switching, profile/account menu,
and safe logout. The mobile drawer has Escape and focus-loop behavior. The first upgrade phase
reorganizes the same destinations into accessible collapsible groups; it does not remove a route.

## Shared client components

`Alert`, `Badge`, `Button`, `Celebration`, `ConfirmDialog`, `EmptyState`, `ErrorState`,
`FormField`/`Input`/`Select`/`Textarea`, `Icon`, `LoadingState`, `Modal`, `PageHeader`, and
`Toast`. Shared Modal already provides dialog semantics, focus trap, Escape close, and focus
restoration. Authentication, toast, and appearance providers are application-wide.

## Existing user workflows

- Authentication/account: login, session restore, organization switch, profile update, own password
  change, logout, and access-denied handling.
- Dashboard: permission-aware organization metrics, shortcuts, recent activity/products, skeletons.
- People: canonical identity search/filter/pagination, create/edit, account provisioning, linked
  member/employee/customer/vendor profiles, profile addition, and associated ledgers.
- Members: create/edit/status/archive, history, subscription current/upcoming/history,
  assign/renew/cancel, eligibility and attendance history.
- Plans: create/edit/search/sort/status with historical term snapshots.
- Admissions: member/plan selection, discounts/additional charges, payment ledger, preview,
  idempotent charge/receipt, history, cancellation and linked reversals.
- Member attendance: search, eligibility, daily check-in, checkout/correction API, register,
  analytics, presets, per-member history, CSV, successful-check-in celebration.
- HR: department management; employee list/update APIs; designations, shifts, leave types, pay
  components; employee attendance/correction, leave/review/cancel, tasks, payroll approval/payment/
  reversal, loans/repayments; trainer availability and member assignment. The current `/hr` screen
  exposes only employee listing/search and designation creation, so much of the working API remains
  without operational UI.
- Products/commerce: product CRUD; stock locations, balances/movements, adjustments, mappings and
  transfers; purchase order approval/receipts/returns/bills/payments/reversals; retail sale/refund.
  The current Commerce screen exposes inventory rows plus order/sale counts only.
- Accounting: chart/ledger creation, multi-line voucher drafts/posting, trial balance, customer
  statements/CSV/receipts, voucher list and reversal, daily/summary/outstanding reports.
- Files: folder browse/breadcrumb/search/create, upload/download, rename, soft trash; backend also
  supports restore and attachments. Current UI has no trash/recovery screen, preview, bulk action,
  move, metadata detail, upload progress, or confirmation before trash.
- Reports: financial, HR, gym, commerce and document datasets with summaries/tables and permission-
  controlled CSV.
- Messages: active staff contacts, private/group threads, unread counts, participant-only access,
  send/read, conversation search, responsive two-pane view, and 3-second updates without reload.
- Games: Chess, Ludo, Gym Reaction, Memory Challenge, Target Trainer, Gym Snake, Gym Runner and
  Emoji Bounce. Six arcade games persist one result per run and provide filtered leaderboards;
  Chess/Ludo remain local games by design.
- Personal AI: conversations, streaming/stop/retry, citations/research, images, voice, media studio,
  memory, read-only GymFlow tools, and approval-backed agent actions. Raw/live video remains
  deliberately unsupported.
- Access/settings: user lifecycle/password/role administration, role permission editor, and
  organization appearance customization.

## API route-family inventory

All business APIs are under `/api/v1`:

- `/auth`: login, identity/session, logout, profile and own password.
- `/dashboard`: organization metrics.
- `/people`, `/employees`, `/retail-customers`, `/vendors`: shared identity and profiles.
- `/members`, `/membership-plans`, `/members/:memberId/subscriptions`: member lifecycle.
- `/attendance`: member search, eligibility/history, check-in/out/correction, register, analytics,
  reports and CSV.
- `/admissions`: list/detail/create/cancel.
- `/accounting`: ledgers, transactions, voucher drafts/post/reverse, customer payments/statements,
  account statements, summaries and trial balance.
- `/hr`: departments, employees/catalogs, employee attendance, leave, tasks, payroll and loans.
- `/trainers`: profiles, availability, assignment/history/end.
- `/products`: product CRUD.
- `/commerce`: inventory reads/locations/adjustments/mappings/transfers, purchase orders/receipts/
  returns/bills/payments/reversals, sales/refunds and movement lists.
- `/files`: list/search, folders, upload/download/update/trash/restore and attachments.
- `/reports`: financial/HR/gym/commerce/document reports and exports.
- `/messages`: contacts, thread list/create/detail, messages and read marker.
- `/games`: result submission and leaderboard.
- `/ai`: providers, conversations/messages/streams, action approvals, voice, intentionally rejected
  video, media and memories.
- `/users`, `/roles`: organization access control.
- `/settings`: organization appearance.

## Database tables and principal relationships

- Access/identity: `organizations`, `users`, `user_credentials`, `user_sessions`, `permissions`,
  `roles`, `role_permissions`, `organization_memberships`, `membership_roles`, `people`,
  `employee_profiles`, `retail_customer_profiles`, `vendor_profiles`.
- Members: `gym_members`, `membership_plans`, `member_subscriptions`, `attendance_check_ins`,
  `attendance_corrections`, `admissions`.
- Accounting: `accounting_ledgers`, `accounting_voucher_sequences`, `accounting_transactions`,
  `accounting_vouchers`, `accounting_transaction_entries`, `accounting_payments`,
  `accounting_voucher_drafts`, `accounting_voucher_draft_lines`.
- HR/trainers: `hr_departments`, `hr_designations`, `hr_shifts`, `hr_employee_attendance`,
  `hr_attendance_corrections`, `hr_leave_types`, `hr_leave_requests`, `hr_tasks`,
  `hr_pay_components`, `hr_employee_pay_components`, `hr_payroll_periods`, `hr_payroll_records`,
  `hr_payroll_lines`, `hr_employee_loans`, `hr_loan_repayments`, `trainer_profiles`,
  `trainer_availability`, `trainer_member_assignments`.
- Commerce: `products`, `inventory_locations`, `inventory_movements`, `inventory_balances`,
  `inventory_account_mappings`, `inventory_transfers`, `inventory_transfer_lines`,
  `purchase_orders`, `purchase_order_lines`, `goods_receipts`, `purchase_bills`, `vendor_payments`,
  `purchase_returns`, `purchase_return_lines`, `retail_sales`, `retail_sale_lines`,
  `retail_returns`, `retail_return_lines`.
- Files/messaging: `document_folders`, `documents`, `document_attachments`,
  `staff_message_threads`, `staff_message_participants`, `staff_messages`.
- AI/settings/platform: `ai_conversations`, `ai_messages`, `ai_memories`, `ai_action_approvals`,
  `organization_appearance_settings`, `game_results`, `security_audit_logs`, `schema_migrations`.

Relationships are generally tenant-composite: organization-owned child rows reference the same
organization and parent identifier. People link one identity to employee/customer/vendor/member and
optional user records. Accounting ledgers may link party profiles; immutable entries belong to a
posted transaction/voucher. Inventory balance is a cache backed by immutable movements per product/
location. Purchase/retail/HR financial events point to accounting transactions. Corrections,
reversals and returns preserve original history. Documents attach to supported domain records.
Message content is readable only through thread participation.

## Permission inventory

- Administration: `users.read/create/update/status.manage/roles.manage/password_reset`,
  `roles.read/create/update/delete/permissions_manage`.
- Identity: `people.read/create/update`, `employees.read/create/update`,
  `customers.read/create/update`, `vendors.read/create/update`.
- Membership: `members.read/create/update/status.manage/archive`,
  `membership_plans.read/create/update/status.manage`,
  `subscriptions.read/create/renew/cancel`.
- Admission/attendance: `admissions.view/create/edit/cancel`,
  `attendance.read/check_in/check_out/correct`.
- Accounting: `accounting.ledger.view`, `accounting.transaction.view/create`,
  `accounting.accounts.manage`, `accounting.vouchers.manage/post`,
  `accounting.reports.view/export`, `customers.ledger.view/payment.receive`,
  `vouchers.view/create/cancel/reverse`.
- HR/training: `hr.departments.read/create/update/status.manage`, `hr.employees.manage`,
  `hr.attendance.read/manage`, `hr.leave.read/manage/review`, `hr.tasks.read/manage`,
  `hr.payroll.read/manage/approve/reverse`, `hr.loans.read/manage`,
  `trainers.read/manage`.
- Commerce: `products.read/create/update/delete`, `inventory.read/manage/adjust/transfer`,
  `inventory.accounting.configure`, `purchasing.read/manage/approve/receive/pay/reverse`,
  `retail.read/sell/refund`.
- Files/reports/settings: `files.read/manage/sensitive`,
  `reports.view/financial/hr_sensitive/export`, `settings.appearance.manage`.
- Dashboard, profile, Messages, Games and Personal AI use authenticated active membership plus
  ownership/participant rules rather than feature permissions.

## Comparison to the requested upgrade areas

| Requested area | Existing state | Upgrade direction |
| --- | --- | --- |
| Games | Eight complete games; six persisted/leaderboard | Preserve; polish and regression-check |
| Chat | Staff polling chat and feature-rich Personal AI | Preserve; reduce duplicate read writes, later evaluate SSE/WebSocket |
| Motion Lab | No route, schema, permission, or defined ownership/completion rules | Blocked on product definition; no placeholder will be invented |
| File Manager | Core folder/file lifecycle; backend restore/attachment support | Add safe confirmations, trash/restore UI, details and responsive polish |
| Inventory/purchases/sales | Strong transactional backend; thin screen | Expose existing APIs in staged permission-aware workflows |
| Vouchers/ledgers | Core accounting UI and integrity paths exist | Add draft register/reopen and consistent responsive UI |
| Employees/attendance | Backend workflows exist; employee UI is thin | Employee details, attendance and approvals first |
| Allowances/payroll | Effective-dated components and payroll backend exist | Build UI on exact current contracts; preserve accounting posting/reversal |
| Members | Mature member/subscription/admission/attendance UI | Consistency and responsive/accessibility polish |
| Global UI/navigation | Shared system exists but usage is inconsistent | Collapsible groups, correct guards, shared fields/badges/buttons/tables |

## Findings and prioritized implementation plan

### Phase 1 — correctness, least privilege, and shared navigation (complete)

- [x] Create and hash a recoverable source checkpoint.
- [x] Repair employee attendance correction to match the existing immutable JSON correction table.
- [x] Apply type-specific read permissions to HR record and Commerce list routes.
- [x] Repair receipt listing to sort by its actual `received_at` column.
- [x] Repair People Add Role runtime state/notes and mutation visibility.
- [x] Fix HR/accounting sidebar permission mismatches.
- [x] Reorganize all existing links into accessible collapsible navigation without route loss.
- [x] Run focused and full isolated database, client, lint, build and browser/regression checks.

### Phase 2 — responsive/shared UI foundation

- [ ] Migrate handcrafted People dialogs to shared accessible Modal.
- [x] Prevent unlabeled mobile tables from losing their headers: explicitly labeled tables use the
  card layout and all other tables retain semantic headers inside horizontal scroll containers.
- [ ] Normalize skeleton/error/empty/form/action patterns across HR, Trainers, Commerce, Files,
  Accounting and Reports.
- [x] Require an accessible confirmation dialog before File Manager trash mutations.
- [ ] Replace the remaining File Manager rename prompts and add a backend-supported trash register.
- [ ] Complete custom-theme token usage and remove obsolete/hard-coded surface variables.

### Phase 3 — expose existing business workflows

- [ ] Commerce location/balance/movement/adjustment/transfer UI.
- [ ] Purchase order, receipt, bill/payment, return and reversal UI.
- [ ] Retail cart/sale/refund UI.
- [ ] Employee details/edit, attendance correction, leave/task workflows.
- [ ] Allowance/deduction assignment, payroll run/approval/payment/reversal and loan UI.
- [x] Voucher draft register/reopen UI with posted-state visibility and permission-aware actions.
- [ ] File trash/restore, attachment and metadata workflows.

### Pending/blocked decisions

- [ ] Motion Lab requires an explicit definition: whether it is a member workout planner, exercise
  motion-analysis feature, trainer programming workspace, or game/animation lab; its ownership,
  permissions, data retention and completion rules cannot be safely inferred.
- [ ] File root-name uniqueness needs an additive migration design because nullable MySQL unique-key
  columns currently allow duplicate root folder/file names. Existing data must be preflighted before
  adding normalized generated keys/indexes.
- [ ] Real-time Messages transport (SSE/WebSocket), delivery receipts, attachments and retention need
  deployment/product decisions; existing polling chat remains preserved.
- [ ] No destructive schema change is approved or planned.

## Implemented resume evidence (2026-10-13)

- The People add-role workflow now uses the focus-trapped shared Modal; the create/edit and detail
  dialogs remain listed in Phase 2 because they still use handcrafted shells.
- HR and Trainers now use shared loading, error and empty states, responsive labeled tables and
  retry behavior. Other listed workspaces remain a staged consistency task.
- Full backend regression in a freshly generated isolated database migrated through 019:
  **175 passed, 0 failed, 0 skipped**. The runner removed only that generated database.
- The dedicated inventory race starts two simultaneous seven-unit transfers from the same ten-unit
  product/location. Exactly one commits; total quantity and valuation remain unchanged; the loser
  leaves no transfer, line, movement or audit residue. Cross-tenant transfer is rejected, transfer
  accounting remains unchanged, the global journal check is balanced, and the endpoint remains
  authenticated, CSRF-protected and guarded by `inventory.transfer`.
- Frontend regression: **196 passed, 0 failed**; lint passed with no findings; final production build
  passed (619.19 kB main JavaScript / 169.71 kB gzip) with the existing non-failing chunk warning.
- Real hidden Chrome with fixture authentication/API data passed for all 24 preserved sidebar
  destinations and grouped navigation, staff messages updating without page reload, and manager-
  only appearance settings at desktop/mobile widths. These are real production-bundle/browser
  checks, but not live-database end-to-end sessions.
- Read-only configured-database migration status reports migrations 001 through 019 as applied.
  No configured/shared database was written during this resume.
