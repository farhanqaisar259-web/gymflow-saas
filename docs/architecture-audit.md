# GymFlow architecture audit and implementation record

## Scope and initial plan

This is an incremental audit of the existing application, not a rewrite. AI and
games are regression-only in this task. No live provider requests are needed.
Production readiness is conditional on the verification and limitations below.

The repository is React 19/Vite 8 -> Express 5 -> **MySQL/MariaDB**, using mysql2,
not PostgreSQL. Existing data and migrations must be preserved.

### Architecture map established from source

- `client/src/App.jsx`: protected routes, permission-gated business pages, lazy
  Chess/Ludo routes. `AuthProvider` owns session/organization state; feature pages
  use React local state and the shared CSRF-aware API client.
- `server/src/app.js`: request IDs/logging/security headers/CORS, bounded JSON,
  domain routers, health check, safe error envelope.
- Each business module separates routes, validators, controllers, services and
  parameterized repositories. Services coordinate SQL transactions and audit rows.
- Authentication: private staff accounts, scrypt passwords, random opaque sessions
  stored hashed, HttpOnly cookies, CSRF double-submit plus server-side hash.
  Organization memberships reference organization-owned roles and permission keys.
- MySQL schema: UUID identities, composite tenant foreign keys, decimal amounts,
  unique daily attendance, subscription snapshots, immutable accounting entries,
  linked reversals, AI request and game-run idempotency. Twenty-one numbered migrations.
- Implemented business areas: dashboard, members, plans, assignment/renewal/cancel,
  attendance/history/CSV, admission charges, partial receipts, ledgers/vouchers/
  reports, products, user/role administration, HR departments.
- AI: Gemini/OpenAI provider selection, POST SSE, private history/memory, explicit
  approval-backed actions, image input, separate voice transport. Media Studio
  requires its own configured provider. Live video is explicitly unsupported.
- Games: eight registered routes; six arcade games persist results/leaderboards;
  Chess and Ludo are local-state games with computer and local multiplayer modes.

### Confirmed findings before changes

| Severity | Finding | Evidence / boundary |
| --- | --- | --- |
| Critical | Tenant administrator can reset a shared account's global credential | `users.service.resetPassword` updates `user_credentials` without the multi-membership guard already used for email changes |
| High | Delegated account/role administration can grant or take control of more privileged accounts | User creation/role assignment and password reset check only operation permission, not target authority; role permission replacement accepts all catalog keys |
| High | Filtered ledger closing balance presented as current outstanding and used for payment validation | `CustomerLedgersPage` uses `statement.closingBalance` even with date/voucher filters; payment backend independently checks true balance |
| High | Production transport documentation promises database encryption with no TLS configuration | `config/env.js` and `db/pool.js` have no TLS options |
| Medium | Malformed JSON/oversize ordinary body becomes 500; raw development errors can enter logs | `error-handler.js` recognizes only AppError/SQL conflicts and logs unknown error message/stack |
| Medium | Logout clears UI even when server revocation failed; click rejects without handling | `AuthProvider.logout` finally clears session; `AppLayout` passes it directly to onClick |
| Medium | Ledger CSV download rejection is unhandled; stale statement can survive selection changes | `CustomerLedgersPage.exportCsv` has no catch; async statement requests have no stale-response protection |
| Medium | Integration suite safety relies only on RUN_DB_TESTS | Existing fixtures mutate/delete rows without independently requiring a disposable database name |
| Medium | Documentation omits implemented Chess/Ludo and Gemini paths | README/handoff describe six games and OpenAI-only AI |

### Ordered implementation plan

1. Guard shared global credentials and restrict delegated authority to the actor's
   server-resolved permissions; add negative regression tests.
2. Separate current ledger balance from filtered closing balance, repair confirmed
   financial workflow validation and prevent stale cross-organization UI results.
3. Sanitize parser errors/logging, repair logout/download failures, configure verified
   database TLS without changing local defaults or secrets.
4. Add an isolated database test runner and guards; run full backend/frontend tests,
   migration checks, browser regressions, lint and production build.
5. Update architecture/deployment/backup documentation and record exact results and
   remaining product/deployment limitations. Do not add speculative modules.

## Product boundaries

No platform super-admin exists. Organization
administrators are not platform administrators. Trainer assignment and member
self-service are not implemented: granting `members.read` means organization-wide
staff access, not assigned-member-only access. No membership freeze workflow,
workout/progress assignment, reminder delivery, full employee/payroll module or
general invoice/expense/refund product is implemented. Accounting reversals are
not a complete refund approval/disbursement workflow. These require explicit
product rules and must not be represented as completed features.

Organization self-signup, a 14-day trial, tier-based member limits, and Safepay
recurring checkout/webhook handling are now implemented. Production payment
readiness still depends on merchant onboarding, live plan IDs and credentials,
and the Sandbox-to-Live checkout sequence in [SaaS billing](saas-billing.md).

## Verification and final disposition

Implementation and test results will be recorded here after execution. Initial
findings above are source-confirmed; they are not claims that production data was
exploited or that every possible security issue has been discovered.
