# GymFlow Human Resources architecture

GymFlow HR is an organization-scoped bounded context for gym staff records. It is separate from gym customers (`gym_members`), application authorization (`users`, `organization_memberships`, and `roles`), customer attendance, accounting, and the future Payroll module.

## HR-01: Departments

HR-01 provides the organizational department catalog used by later job-position and employment-assignment work. Examples include Fitness Operations, Front Desk, Personal Training, Member Services, Facility Operations, and Administration.

`hr_departments` contains an organization-owned UUID, code, name, optional description, active/inactive status, actor references, and timestamps. Department code and name are independently unique within an organization. There is no delete route: deactivation prevents future use while retaining a stable record for later historical references.

The API is mounted at `/api/v1/hr`:

- `GET /departments`
- `GET /departments/:departmentId`
- `POST /departments`
- `PUT /departments/:departmentId`
- `PATCH /departments/:departmentId/status`

Mutations use the existing authenticated session and CSRF middleware. Organization ownership is taken from the authenticated `X-Organization-Id` context, never a request body. Repository queries always include `organization_id`.

Permissions are `hr.departments.read`, `hr.departments.create`, `hr.departments.update`, and `hr.departments.status.manage`. System administrator roles receive them during migration; custom roles receive only explicitly selected permissions.

Audit events are `hr.department.created`, `hr.department.updated`, and `hr.department.status_changed`.

## Historical employment direction

Audit records are evidence of who performed an operation, but they will not be the source of truth for employee history. Later approved phases should introduce stable employee identities and effective-dated history records:

- Department, job position, salary grade, employment type, and employment-status assignments.
- Base compensation history.
- Versioned contracts.
- Effective-dated allowances and deductions.
- Transfer, increment, and separation business records linked to the resulting history.

Changes should close the current effective row and insert its successor in one database transaction. Inactive departments remain available to existing historical rows.

An employee may later have an optional link to an organization membership for application access. Gym members must not be converted into employees, and roles must not be reused as job positions.

## Payroll boundary

HR owns employee, employment, compensation-structure, history, and approval inputs. It does not calculate pay runs, taxes, net pay, payslips, or salary accounting entries. A separately approved Payroll module may later consume effective, approved HR data.

No job-position, employee, compensation, approval, or Payroll tables are part of HR-01.
