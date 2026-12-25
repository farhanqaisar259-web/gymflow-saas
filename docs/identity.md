# GymFlow Shared Identity & Multi-Role Architecture (Command 1)

This document describes the canonical identity system, multi-role profile relationships, user account provisioning rules, and ledger foundation implemented in GymFlow ERP (Command 1 of 8).

## Architecture Overview

In GymFlow, **People** and **User Accounts** are distinct conceptual entities:

- **Person (`people`)**: Represents a real-world individual within an organization (name, contact info, father name, date of birth, gender, address). Scoped strictly per organization (`organization_id`, `id`).
- **User Account (`users`)**: Authentication credentials and login identity (`email`, `username`, `password_hash`). Stored globally in `users` and linked to organizations via `organization_memberships`.
- **Role Profiles**: Business relationships linked to a shared `person_id`:
  - **Employee Profile (`employee_profiles`)**: Job title, department, code, hire date, employment type, trainer flag.
  - **Gym Membership Profile (`gym_members`)**: Member number, status, join date, attendance, subscriptions.
  - **Retail Customer Profile (`retail_customer_profiles`)**: Customer code, retail purchase history.
  - **Vendor Profile (`vendor_profiles`)**: Individual or company supplier details, tax ID.
- **Ledger Relationships (`accounting_ledgers`)**: Subledgers connected to a business party (`person_id`, `member_id`, `vendor_id`) representing receivable (`customer_receivable`) or payable (`employee_payable`, `vendor_payable`) accounts.

## Multi-Role Behavior

A single real-world person can simultaneously hold multiple business roles without duplicating their underlying identity.

Example:
1. **Alex Morgan** is registered as a Staff Employee (Trainer).
2. Later, Alex signs up for a Gym Membership.
3. The system links the new `gym_members` record to Alex's existing `person_id`.
4. Alex also purchases retail products as a Retail Customer (`retail_customer_profiles`).
5. All three profiles reference `people.id`.

### Account Provisioning Rules
- A person does **not** automatically receive a user account.
- User accounts are created only when explicitly requested (`createAccount: true`).
- If a person already has a user account, assigning additional profiles reuses the existing user identity rather than creating duplicate accounts.
- Adding a profile never grants administrative privileges automatically.

## Tenant Isolation & Security Rules

1. **Organization Scoping**:
   - `people`, `employee_profiles`, `retail_customer_profiles`, `vendor_profiles`, `gym_members`, and `accounting_ledgers` are strictly scoped by `organization_id`.
   - Database foreign key constraints enforce composite tenant keys: `FOREIGN KEY (organization_id, person_id) REFERENCES people(organization_id, id) ON DELETE RESTRICT`.
2. **Cross-Tenant Linking**:
   - Backend services explicitly validate that `personId`, `departmentId`, and role references belong to the authenticated organization.
   - Every API endpoint requires `authenticate` and `requirePermission` middleware.

## Ledger Prerequisites for Command 2

- Financial ledger relationships are established in `accounting_ledgers` linking `person_id`, `member_id`, or `vendor_id`.
- Creating a person, member, employee, or vendor **does not** create fake accounting vouchers or opening balances.
- Voucher posting, payroll calculations, and balance tracking will be implemented by the Accounting Engine in Command 2.

## Migrations

- Migration `011_shared_identity_roles_ledger.js`:
  - Adds `people`, `employee_profiles`, `retail_customer_profiles`, `vendor_profiles` tables.
  - Adds `person_id` column and FK to `gym_members`.
  - Adds `person_id` and `vendor_id` columns to `accounting_ledgers`.
  - Safely backfills existing `gym_members` and staff users into `people`.
  - Inserts permissions (`people.read`, `people.create`, `people.update`, `employees.read`, `employees.create`, `employees.update`, `customers.read`, `customers.create`, `customers.update`, `vendors.read`, `vendors.create`, `vendors.update`).
