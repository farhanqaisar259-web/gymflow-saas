# GymFlow

GymFlow is a private, organization-scoped gym management application. React/Vite calls an Express API; the API is the only application component that accesses MySQL 8.x. phpMyAdmin is an optional administration interface for that MySQL database.

## Architecture and requirements

- Node.js 20.19 or newer
- MySQL 8.0.16 or newer, or the XAMPP-provided MariaDB 10.4+
- phpMyAdmin when browser-based database administration is desired
- React 19 and Vite 8 in `client/`
- Express 5 and `mysql2` in `server/`

Gym owners can create a workspace from `/signup`. Signup creates an organization-scoped owner account, seeds 6 role templates (`admin`, `manager`, `receptionist`, `trainer`, `cleaner`, `member`), and starts a 14-day trial. Staff accounts can be provisioned in one step from **Gym SaaS Hub** (`/gym-hub`) or **Users**. Paid plans support Safepay-hosted recurring checkout & verified webhooks as well as local invoice/renewal/cancellation tracking (`saas_invoices`), with active trial and member-limit enforcement. See [SaaS billing](docs/saas-billing.md) for required merchant setup and launch steps.

## Admission and double-entry accounting

GymFlow includes an atomic gym-admission, customer-receivable, voucher, and payment workflow. Charges post balanced journal vouchers, receipts post balanced receipt vouchers against the selected cash/bank ledger, and customer outstanding is derived from immutable accounting entries. Posted records are corrected through linked reversals rather than edits or deletion.

See [GymFlow admission and accounting](docs/accounting.md) for the data model, API, permissions, Rs. 10,000 lifecycle example, security rules, reports, verification, and current boundaries.

## Human Resources

The first incremental HR phase provides organization-scoped gym staff departments with permission-controlled management, tenant isolation, active/inactive lifecycle, and audit events. HR employees, job positions, compensation, approvals, and Payroll are intentionally not part of this phase.

See [GymFlow Human Resources architecture](docs/hr.md) for the HR-01 contract, historical-record direction, and Payroll boundary.

## Inventory, retail and documents

The incremental operations workspace includes movement-ledger inventory, purchase orders and
receipts, vendor bills/payments, weighted-average retail costing, and a tenant-scoped local file
manager. See [inventory and retail](docs/inventory-purchasing-retail.md) and
[file manager](docs/file-manager.md). Configure `FILE_STORAGE_ROOT` and `FILE_MAX_BYTES` for the
deployment and include file bytes and MySQL metadata in coordinated backups.

Tenant-scoped operational and financial reporting is available under `/reports`; see
[reporting](docs/reporting.md) for permissions, date rules, CSV security, and accounting scope.

## Games

The authenticated application includes a responsive Games hub and complete implementations of Gym Reaction, Memory Challenge, Target Trainer, Gym Snake, Gym Runner, and Emoji Bounce. Completed results are persisted for the authenticated user and active organization through the Games migrations; the hub provides a paginated organization leaderboard with game, difficulty, and period filters.

See [GymFlow Games](docs/games.md) for routes, controls, difficulty rules, scoring concepts, persistence, leaderboard ranking, security boundaries, and current limitations.

## Personal AI

The authenticated `/ai` workspace provides organization- and user-private conversations with GymFlow AI. It accepts up to four explicitly submitted JPEG, PNG, WEBP, or non-animated GIF images (2 MiB each, 6 MiB total), streams Responses API text through authenticated SSE, supports cancellation, and persists one retry-safe assistant message only after successful completion. Image bytes are validated, sent only through the server, and never stored; history retains bounded attachment descriptors. For freshness-sensitive text questions, the model may use hosted `web_search` and display persisted, HTTPS-validated citations. Voice uses browser WebRTC and OpenAI Realtime; only completed transcript pairs are saved, and GymFlow never stores call audio. Media Studio, personal memory, read-only GymFlow intelligence, and Stage 20 Agent mode are implemented. Agent mode uses Responses API function calling with a fixed server allowlist and can prepare five approval-backed actions: create/update member, check in a member, assign a subscription, and renew a subscription. No write runs until the authenticated user confirms an exact, expiring, one-time proposal. Raw confirmation secrets are hash-only in MySQL and are not persisted in chat metadata. Raw video and live AI video are not supported; legacy video requests fail explicitly.

See [GymFlow Personal AI](docs/personal-ai.md) for architecture, setup, endpoints, storage, security, capability boundaries, and the next-stage direction.

## MySQL setup with XAMPP and phpMyAdmin

1. Install XAMPP, open the XAMPP Control Panel, and start **MySQL**. Apache is not required for the GymFlow API.
2. Open `http://localhost/phpmyadmin` and create/select a database named `gymflow` using `utf8mb4` and `utf8mb4_unicode_ci`.
3. Copy `server/.env.example` to the untracked `server/.env`. The unchanged local XAMPP defaults are `127.0.0.1:3306`, database `gymflow`, user `root`, and a blank password. Confirm your own phpMyAdmin/XAMPP authentication settings rather than guessing. Use a separate least-privilege account outside local XAMPP.
4. From `server/`, run `npm run db:check` to verify the connection, selected database, `SELECT`, and transaction rollback.
5. Run `npm run migrate`. This applies [`database/mysql/gymflow.sql`](database/mysql/gymflow.sql) and records every migration. You may instead import the SQL file through phpMyAdmin, but should still run the migration command afterward to apply/record later migrations.
6. Run `npm run bootstrap:admin`. If the initial administrator does not exist, the command creates it and prints a strong random password once. Store that password securely; it is not written to source, migrations, README, or `.env`.
7. Run `npm start`, then start the frontend with `npm run dev` from `client/`.
8. Open `http://localhost:5173/login` and sign in as `admin` / `admin@gymflow.local` with the one-time displayed password.

The application never drops or modifies an existing PostgreSQL database. This repository contains the MySQL runtime and schema conversion; PostgreSQL data remains outside this application until a separately designed, tested data-migration project is approved.

The phpMyAdmin SQL file and migration runner use the same schema file. Importing it is sufficient for a new database. Running `npm run migrate` afterward is safe because table creation and permission seeding are idempotent; it also records the migration in `schema_migrations`.

Alternatively, create an empty `gymflow` database in phpMyAdmin and run:

```powershell
cd server
npm install
npm run migrate
```

To verify the XAMPP connection directly:

```powershell
cd server
npm run db:check
```

## Environment variables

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
TRUST_PROXY_HOPS=

# Server-only Personal AI configuration:
OPENAI_API_KEY=
OPENAI_MODEL=gpt-6-astra
OPENAI_MAX_OUTPUT_TOKENS=1200
OPENAI_REALTIME_MODEL=gpt-realtime-2.1
OPENAI_REALTIME_TRANSCRIPTION_MODEL=gpt-transcribe
OPENAI_REALTIME_VOICE=marin
AI_VOICE_MAX_DURATION_SECONDS=600
AI_VOICE_SESSION_RATE_LIMIT=5
OPENAI_IMAGE_MODEL=dall-e-3
OPENAI_IMAGE_EDIT_MODEL=dall-e-2
AI_MEDIA_RATE_LIMIT=10

# Optional identity overrides for npm run bootstrap:admin:
# BOOTSTRAP_USERNAME=admin
# BOOTSTRAP_FULL_NAME=GymFlow Administrator
# BOOTSTRAP_EMAIL=admin@gymflow.local
# BOOTSTRAP_PHONE=03000000000
# BOOTSTRAP_ORGANIZATION_NAME=GymFlow
# BOOTSTRAP_ORGANIZATION_SLUG=gymflow
```

Never commit real credentials. Production must use an HTTPS `CLIENT_ORIGIN` and `APP_URL`, secure secret delivery, TLS to MySQL where required, and the correct `TRUST_PROXY_HOPS` value. SaaS signup and billing configuration are documented in [SaaS billing](docs/saas-billing.md).

## Bootstrap and run

After migrating the schema, create the first organization administrator once:

```powershell
cd server
npm run bootstrap:admin
npm start
```

The bootstrap command is idempotent for the same username/email and organization. On its first successful run it generates and displays a strong random password once; later runs make no changes and do not display another password. In another terminal:

```powershell
cd client
npm install
npm run dev
```

Open `http://localhost:5173/login`, sign in as the bootstrap administrator, then:

1. Open **Roles**, create a role, and select **Permissions**.
2. Assign only the required feature/action permissions.
3. Open **Users**, select **Create user**, and enter full name, father name, email, phone,
   initial password, role, and active/inactive status.
4. Give the employee their credentials through an appropriate secure channel.

Inactive organization users cannot authenticate unless they retain another active organization membership. Deactivation revokes their current sessions immediately.

## Authorization model

`USER -> ORGANIZATION MEMBERSHIP -> ROLE -> PERMISSIONS`

Roles are organization-owned. Role permissions are resolved on every access check, so changing a role changes its users' effective authorization without copying permissions into user records. The server validates all permission keys against the `permissions` catalog and enforces tenant scope and permissions on every protected endpoint. UI visibility is convenience only.

The system Administrator role is created per organization by bootstrap, receives the complete catalog, cannot have permissions reduced, and cannot be deleted. The final active administrator cannot be deactivated or demoted. Custom roles cannot be deleted while assigned.

Important administration APIs under `/api/v1` include:

- `GET/POST /users`
- `GET /users/:membershipId`
- `PATCH /users/:membershipId`
- `PATCH /users/:membershipId/status`
- `PATCH /users/:membershipId/role`
- `PATCH /users/:membershipId/password`
- `GET/POST /roles`
- `PATCH/DELETE /roles/:roleId`
- `GET/PUT /roles/:roleId/permissions`

All mutations require authentication, the selected `X-Organization-Id`, CSRF validation, the corresponding permission, validation, and parameterized SQL.

## PostgreSQL backup and migration boundary

The old PostgreSQL database is never dropped or modified by this project. Before changing infrastructure, create and verify a backup, for example:

```powershell
pg_dump --format=custom --file=gymflow-postgresql-backup.dump YOUR_OLD_DATABASE
pg_restore --list gymflow-postgresql-backup.dump
```

The delivered MySQL work is a **schema and application-runtime conversion**. It does not claim to migrate unknown production rows. Do not import a PostgreSQL dump into MySQL or apply string replacements to it. For business-data migration:

1. Freeze writes and retain the verified PostgreSQL backup.
2. Export each source table as typed data.
3. Transform UUIDs, UTC timestamps, booleans, JSON, and relationships explicitly.
4. Load parent tables before children into a separate MySQL staging database.
5. Validate row counts, unique constraints, foreign keys, tenant ownership, subscription dates, attendance uniqueness, and sampled business records.
6. Run the application test/manual checklist before cutover and keep PostgreSQL read-only until acceptance.

Role data requires special mapping because the former global fixed roles became organization-scoped roles. Invitation and one-time reset-token rows have no active destination because those workflows were deliberately retired.

## Verification

```powershell
cd server
npm test

cd ..\client
npm test
npm run lint
npm run build
```

Database integration tests are destructive to their fixture rows and must only target a migrated, disposable MySQL database:

```powershell
$env:RUN_DB_TESTS='true'
cd server
npm test
```

Never set `RUN_DB_TESTS=true` against production or a shared development database.

## Production operations

- Use a dedicated least-privilege MySQL account and encrypted connections.
- Back up MySQL on a tested schedule with protected off-host retention and restoration drills.
- Run migrations before starting the new API version.
- Terminate HTTPS at the trusted proxy and use secure cookies (`NODE_ENV=production`).
- Centralize JSON logs and alert on authentication, authorization, migration, and database failures.
- Keep application and MySQL clocks synchronized to UTC.
