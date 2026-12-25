# HR and gym operations (Commands 3 and 4)

Migration `013_hr_gym_operations.js` extends shared `people` identities and
`employee_profiles`; it never creates a second employee identity. Employees may exist without
login accounts and may also reference the existing `gym_members` profile.

HR adds designations, shifts, employment compensation metadata, employee attendance,
attendance correction history, leave types/requests, focused employee tasks, reusable pay
components, payroll periods/records/lines, and employee loan/repayment journals. Employee
attendance is separate from gym-member attendance. One employee attendance row is permitted
per business date; checkout must follow check-in. Leave is inclusive by calendar day, overlapping
pending/approved requests are rejected, and an employee-linked user cannot approve their own request.

Payroll uses integer cents for server calculations. Percentage components apply to base salary;
fixed components apply once per effective assignment. A unique employee/period constraint prevents
duplicate runs. Approval is distinct from calculation and posts payroll expense versus the employee
payable subledger through the Command 2 posting service. Approval does not mean salary was paid.
Formal salary payment and loan disbursement endpoints remain intentionally blocked until their cash,
advance, and deduction account mappings are configured.

Trainer profiles extend active employee profiles. Availability ranges reject overlaps for a weekday.
A member can have one active trainer assignment; completed/reassigned records remain historical.
Existing admissions, price-snapshot subscriptions, renewals, receivables, partial receipts, reversals,
and active-membership check-in policy are reused. Migration 013 adds member checkout without changing
the historical check-in identity.

All new APIs use authenticated organization context, CSRF middleware for mutations, tenant-composite
foreign keys, dedicated permissions, transactions for state transitions, and security audit events.
Migration 013 has no automatic destructive rollback because HR/payroll history requires supervised
archival and reconciliation.

Known initial limitations: no automatic absence marking, leave accrual scheduler, overnight/multiple
shift attendance, complex trainer calendar sessions, or automatic payroll proration. These policies
must be selected explicitly rather than inferred.
