const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./departments.controller");
const validation = require("./departments.validation");
const operations = require("./operations.controller");
const requireMappedPermission = require("../../middleware/require-mapped-permission");

const recordReadPermission = {
  attendance: "hr.attendance.read",
  leave: "hr.leave.read",
  tasks: "hr.tasks.read",
  payroll: "hr.payroll.read",
  loans: "hr.loans.read",
};

const router = express.Router();
router.use(authenticate);
router.get("/departments", requirePermission("hr.departments.read"),
  validate(validation.validateList), controller.list);
router.get("/departments/:departmentId", requirePermission("hr.departments.read"),
  validate(validation.validateId), controller.show);
router.post("/departments", csrf, requirePermission("hr.departments.create"),
  validate(validation.validateBody), controller.create);
router.put("/departments/:departmentId", csrf, requirePermission("hr.departments.update"),
  validate(validation.validateUpdate), controller.update);
router.patch("/departments/:departmentId/status", csrf,
  requirePermission("hr.departments.status.manage"),
  validate(validation.validateStatus), controller.updateStatus);
router.get("/employees", requirePermission("employees.read"), operations.employees);
router.get("/employees/:employeeId", requirePermission("employees.read"), operations.employee);
router.put("/employees/:employeeId", csrf, requirePermission("hr.employees.manage"), operations.updateEmployee);
router.get("/catalog/:kind", requirePermission("employees.read"), operations.catalog);
router.post("/catalog/:kind", csrf, requirePermission("hr.employees.manage"), operations.createCatalog);
router.post("/employees/:employeeId/attendance/check-in", csrf, requirePermission("hr.attendance.manage"), operations.checkIn);
router.post("/attendance/:attendanceId/check-out", csrf, requirePermission("hr.attendance.manage"), operations.checkOut);
router.post("/employees/:employeeId/leave", csrf, requirePermission("hr.leave.manage"), operations.leave);
router.post("/leave/:leaveId/review", csrf, requirePermission("hr.leave.review"), operations.reviewLeave);
router.post("/tasks", csrf, requirePermission("hr.tasks.manage"), operations.task);
router.patch("/tasks/:taskId", csrf, requirePermission("hr.tasks.manage"), operations.updateTask);
router.post("/employees/:employeeId/payroll", csrf, requirePermission("hr.payroll.manage"), operations.payroll);
router.post("/payroll/:payrollId/approve", csrf, requirePermission("hr.payroll.approve"), operations.approvePayroll);
router.get("/records/:type", requireMappedPermission("type", recordReadPermission), operations.listRecords);
router.patch("/attendance/:attendanceId/correction", csrf, requirePermission("hr.attendance.manage"), operations.correctAttendance);
router.post("/leave/:leaveId/cancel", csrf, requirePermission("hr.leave.manage"), operations.cancelLeave);
router.post("/payroll/:payrollId/pay", csrf, requirePermission("hr.payroll.approve"), operations.payPayroll);
router.post("/employees/:employeeId/loans", csrf, requirePermission("hr.loans.manage"), operations.requestLoan);
router.post("/loans/:loanId/review", csrf, requirePermission("hr.loans.manage"), operations.reviewLoan);
router.post("/loans/:loanId/disburse", csrf, requirePermission("hr.loans.manage"), operations.disburseLoan);
router.post("/loans/:loanId/repayments", csrf, requirePermission("hr.loans.manage"), operations.repayLoan);
router.post("/payroll/:payrollId/reverse", csrf, requirePermission("hr.payroll.reverse"), operations.reversePayroll);

module.exports = router;
