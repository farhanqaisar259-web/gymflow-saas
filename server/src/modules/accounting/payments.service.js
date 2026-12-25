const { ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const audit = require("../audit/audit.repository");
const admissionsRepository = require("../admissions/admissions.repository");
const accounting = require("./accounting.service");
const repository = require("./accounting.repository");
const { fromCents, toCents } = require("./money");

async function receive({ organizationId, memberId, actorUserId, data, idempotencyKey, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const member = await admissionsRepository.findMember(organizationId, memberId, db, true);
      if (!member) throw new NotFoundError("Customer not found.");
      const customerLedger = await repository.findCustomerLedger(organizationId, memberId, db, true);
      if (!customerLedger) throw new ConflictError("Customer has no posted charges.");
      const outstandingCents = await accounting.getBalanceCents(organizationId, customerLedger.id, db);
      const amountCents = toCents(data.amount, "amount", { allowZero: false });
      if (outstandingCents <= 0) throw new ConflictError("Customer has no outstanding receivable.");
      if (amountCents > outstandingCents) {
        throw new ConflictError("Payment cannot exceed the current outstanding amount.");
      }
      const paymentLedger = await repository.findLedger(organizationId, data.paymentLedgerId, db, true);
      if (!paymentLedger || !["cash", "bank"].includes(paymentLedger.ledger_type)
        || paymentLedger.status !== "active") {
        throw new ValidationError({ paymentLedgerId: ["Select an active cash or bank ledger."] });
      }
      const receipt = await accounting.postTransaction({ organizationId, actorUserId,
        transactionDate: data.paymentDate, transactionType: "customer_receipt",
        description: `Payment received - ${member.first_name} ${member.last_name}`,
        voucherType: "RV", sourceType: "customer_payment", sourceId: "0",
        idempotencyKey: `${idempotencyKey}:receipt`, referenceNumber: data.referenceNumber,
        notes: data.notes, entries: [
          { ledgerId: paymentLedger.id, debit: fromCents(amountCents), credit: "0",
            description: "Money received" },
          { ledgerId: customerLedger.id, debit: "0", credit: fromCents(amountCents),
            description: "Customer payment" },
        ], db });
      const paymentId = await admissionsRepository.insertPayment({ organizationId, memberId,
        paymentLedgerId: paymentLedger.id, receiptTransactionId: receipt.transactionId,
        paymentDate: data.paymentDate, amount: fromCents(amountCents),
        paymentMode: paymentLedger.ledger_type, referenceNumber: data.referenceNumber,
        notes: data.notes, idempotencyKey, actorUserId }, db);
      await db.query("UPDATE accounting_transactions SET source_id = ? WHERE id = ?", [String(paymentId), receipt.transactionId]);
      await audit.record({ organizationId, actorUserId, eventType: "accounting.receipt_posted",
        metadata: { paymentId, memberId, transactionId: receipt.transactionId,
          voucherNumber: receipt.voucherNumber, amount: fromCents(amountCents) }, requestId }, db);
      return { id: paymentId, memberId, amount: Number(fromCents(amountCents)),
        paymentMode: paymentLedger.ledger_type, paymentLedger: { id: paymentLedger.id,
          code: paymentLedger.code, name: paymentLedger.name }, paymentDate: data.paymentDate,
        transactionId: receipt.transactionId, voucherNumber: receipt.voucherNumber,
        outstanding: Number(fromCents(outstandingCents - amountCents)) };
    });
  } catch (error) {
    if (["CONFLICT", "VALIDATION_ERROR"].includes(error.code)) {
      await audit.record({ organizationId, actorUserId, eventType: "accounting.payment_rejected",
        metadata: { memberId, reasonCode: error.code }, requestId }).catch(() => {});
    }
    if (error.code === "ER_DUP_ENTRY") throw new ConflictError("This payment request was already posted.");
    throw error;
  }
}

module.exports = { receive };
