const express = require("express");
const authenticate = require("../../middleware/authenticate");
const csrf = require("../../middleware/csrf");
const requirePermission = require("../../middleware/require-permission");
const validate = require("../../middleware/validate");
const controller = require("./accounting.controller");
const validation = require("./accounting.validation");
const memberValidation = require("../members/members.validation");

const router = express.Router();
router.use(authenticate);
router.get("/customers", requirePermission("customers.ledger.view"),
  validate(memberValidation.validateList), controller.customers);
router.get("/payment-ledgers", requirePermission("customers.payment.receive"), controller.paymentLedgers);
router.get("/ledgers", requirePermission("accounting.ledger.view"),
  validate(validation.validateLedgerList), controller.ledgers);
router.post("/ledgers", csrf, requirePermission("accounting.transaction.create"),
  validate(validation.validateLedgerCreate), controller.createLedger);
router.get("/transactions", requirePermission("accounting.transaction.view"),
  validate(validation.validateFilters), controller.transactions);
router.get("/vouchers", requirePermission("vouchers.view"),
  validate(validation.validateFilters), controller.vouchers);
router.get("/voucher-drafts", requirePermission("vouchers.view"), controller.drafts);
router.post("/voucher-drafts", csrf, requirePermission("accounting.vouchers.manage"),
  validate(validation.validateVoucherCreate), controller.createDraft);
router.get("/voucher-drafts/:draftId", requirePermission("vouchers.view"),
  validate(validation.validateVoucherId), controller.draft);
router.put("/voucher-drafts/:draftId", csrf, requirePermission("accounting.vouchers.manage"),
  validate(validation.validateVoucherUpdate), controller.updateDraft);
router.post("/voucher-drafts/:draftId/post", csrf, requirePermission("accounting.vouchers.post"),
  validate(validation.validateVoucherPost), controller.postDraft);
router.delete("/voucher-drafts/:draftId", csrf, requirePermission("accounting.vouchers.manage"),
  validate(validation.validateVoucherId), controller.deleteDraft);
router.post("/transactions/:transactionId/reverse", csrf, requirePermission("vouchers.reverse"),
  validate(validation.validateReversal), controller.reverse);
router.get("/members/:memberId/ledger", requirePermission("customers.ledger.view"),
  validate(validation.validateMemberLedger), controller.memberLedger);
router.get("/members/:memberId/ledger.csv", requirePermission("accounting.reports.export"),
  validate(validation.validateMemberLedger), controller.exportLedger);
router.post("/members/:memberId/payments", csrf, requirePermission("customers.payment.receive"),
  validate(validation.validatePayment), controller.receivePayment);
router.get("/reports/outstanding", requirePermission("accounting.reports.view"),
  controller.outstanding);
router.get("/reports/summary", requirePermission("accounting.reports.view"),
  validate(validation.validateReport), controller.summary);
router.get("/reports/daily", requirePermission("accounting.reports.view"),
  validate(validation.validateReport), controller.daily);
router.get("/reports/trial-balance", requirePermission("accounting.reports.view"),
  validate(validation.validateReport), controller.trialBalance);
router.get("/accounts/:ledgerId/statement", requirePermission("accounting.ledger.view"),
  validate(validation.validateAccountStatement), controller.accountStatement);
module.exports = router;
