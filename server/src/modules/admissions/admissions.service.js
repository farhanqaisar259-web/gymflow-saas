const { ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const audit = require("../audit/audit.repository");
const plans = require("../membership-plans/plans.repository");
const subscriptions = require("../subscriptions/subscriptions.repository");
const dates = require("../subscriptions/subscription-dates");
const accounting = require("../accounting/accounting.service");
const accountingRepository = require("../accounting/accounting.repository");
const { fromCents, toCents } = require("../accounting/money");
const repository = require("./admissions.repository");
const { enforceActiveSubscription } = require("../saas/saas.service");

function map(row) {
  return { id: row.id, memberId: row.member_id, memberNumber: row.member_number,
    memberName: row.member_name, planId: row.plan_id, planName: row.plan_name,
    subscriptionId: row.subscription_id, admissionDate: row.admission_date,
    startOn: row.start_on, endOn: row.end_on, currencyCode: row.currency_code?.trim(),
    grossAmount: Number(row.gross_amount), discountAmount: Number(row.discount_amount),
    additionalAmount: Number(row.additional_amount), netAmount: Number(row.net_amount),
    paidAmount: Number(row.paid_amount),
    outstanding: Number(row.customer_outstanding ?? (row.net_amount - row.paid_amount)),
    status: row.status, chargeTransactionId: row.charge_transaction_id,
    receiptTransactionId: row.initial_receipt_transaction_id,
    chargeVoucherNumber: row.charge_voucher_number,
    receiptVoucherNumber: row.receipt_voucher_number, notes: row.notes,
    cancelledAt: row.cancelled_at, createdAt: row.created_at };
}

async function create({ organizationId, actorUserId, data, idempotencyKey, requestId }) {
  try {
    return await withTransaction(async (db) => {
      await accountingRepository.lockOrganization(organizationId, db);
      await enforceActiveSubscription(organizationId, {}, db);
      const member = await repository.findMember(organizationId, data.memberId, db, true);
      if (!member) throw new NotFoundError("Customer not found.");
      if (member.status !== "active") throw new ConflictError("Only active customers can be admitted.");
      const plan = await plans.findById(organizationId, data.planId, db, true);
      if (!plan) throw new NotFoundError("Membership plan not found.");
      if (plan.status !== "active") throw new ConflictError("Only active plans can be used for admission.");
      if (plan.currency_code.trim() !== "PKR") {
        throw new ValidationError({ planId: ["Accounting admissions currently support PKR plans only; other currencies cannot be mixed into this ledger."] });
      }
      if (data.startOn < member.joined_on) {
        throw new ValidationError({ startOn: ["Admission cannot start before the customer joined."] });
      }
      if (await subscriptions.hasLiveForMember(organizationId, member.id, db)) {
        throw new ConflictError("Customer already has an active or scheduled membership.");
      }
      const grossCents = toCents(plan.price_amount, "grossAmount");
      const discountCents = toCents(data.discountAmount, "discountAmount");
      const additionalCents = toCents(data.additionalAmount, "additionalAmount");
      const paidCents = toCents(data.paidAmount, "paidAmount");
      const netCents = grossCents - discountCents + additionalCents;
      if (netCents <= 0) throw new ValidationError({ discountAmount: ["Net admission charge must be greater than zero."] });
      if (paidCents > netCents) throw new ConflictError("Immediate payment cannot exceed the admission charge.");
      const endOn = dates.endOn(data.startOn, plan.duration_days);
      if (!dates.validDate(endOn) || endOn < dates.today()) {
        throw new ValidationError({ startOn: ["A new admission must have a valid end date and must not already be expired."] });
      }
      if (await subscriptions.hasOverlap(organizationId, member.id, data.startOn, endOn, db)) {
        throw new ConflictError("The requested dates overlap an existing subscription.");
      }
      const customerLedger = await accounting.ensureCustomerLedger(organizationId, member, db);
      const revenueLedger = await accountingRepository.findSystemLedger(
        organizationId, "membership_revenue", db, true
      );
      if (!revenueLedger) throw new ConflictError("Membership Revenue ledger is not configured.");
      let paymentLedger = null;
      if (paidCents > 0) {
        paymentLedger = await accountingRepository.findLedger(organizationId, data.paymentLedgerId, db, true);
        if (!paymentLedger || !["cash", "bank"].includes(paymentLedger.ledger_type)
          || paymentLedger.status !== "active") {
          throw new ValidationError({ paymentLedgerId: ["Select an active cash or bank ledger."] });
        }
      }
      const subscription = await subscriptions.create(organizationId, member.id, plan,
        data.startOn, endOn, actorUserId, null, db);
      const charge = await accounting.postTransaction({ organizationId, actorUserId,
        transactionDate: data.admissionDate, transactionType: "membership_charge",
        description: `Membership admission - ${plan.name}`, voucherType: "JV",
        sourceType: "admission_charge", sourceId: "0",
        idempotencyKey: `${idempotencyKey}:charge`, notes: data.notes,
        entries: [
          { ledgerId: customerLedger.id, debit: fromCents(netCents), credit: "0",
            description: `${plan.name} charge` },
          { ledgerId: revenueLedger.id, debit: "0", credit: fromCents(netCents),
            description: "Membership revenue" },
        ], db });
      let receipt = null;
      if (paidCents > 0) {
        receipt = await accounting.postTransaction({ organizationId, actorUserId,
          transactionDate: data.admissionDate, transactionType: "customer_receipt",
          description: `Immediate payment - ${member.first_name} ${member.last_name}`,
          voucherType: "RV", sourceType: "admission_receipt", sourceId: "0",
          idempotencyKey: `${idempotencyKey}:receipt`, referenceNumber: data.referenceNumber,
          notes: data.notes, entries: [
            { ledgerId: paymentLedger.id, debit: fromCents(paidCents), credit: "0",
              description: "Money received" },
            { ledgerId: customerLedger.id, debit: "0", credit: fromCents(paidCents),
              description: "Customer payment" },
          ], db });
        const paymentId = await repository.insertPayment({ organizationId, memberId: member.id,
          paymentLedgerId: paymentLedger.id, receiptTransactionId: receipt.transactionId,
          paymentDate: data.admissionDate, amount: fromCents(paidCents),
          paymentMode: paymentLedger.ledger_type, referenceNumber: data.referenceNumber,
          notes: data.notes, idempotencyKey: `${idempotencyKey}:payment`, actorUserId }, db);
        await db.query("UPDATE accounting_transactions SET source_id = ? WHERE id = ?", [String(paymentId), receipt.transactionId]);
      }
      const admissionId = await repository.insertAdmission({ organizationId, memberId: member.id,
        planId: plan.id, subscriptionId: subscription.id, admissionDate: data.admissionDate,
        startOn: data.startOn, endOn, currencyCode: plan.currency_code,
        grossAmount: fromCents(grossCents), discountAmount: fromCents(discountCents),
        additionalAmount: fromCents(additionalCents), netAmount: fromCents(netCents),
        paidAmount: fromCents(paidCents), idempotencyKey,
        chargeTransactionId: charge.transactionId,
        initialReceiptTransactionId: receipt?.transactionId, notes: data.notes, actorUserId }, db);
      await db.query("UPDATE accounting_transactions SET source_id = ? WHERE id = ?", [String(admissionId), charge.transactionId]);
      await audit.record({ organizationId, actorUserId, eventType: "admission.created",
        metadata: { admissionId, memberId: member.id, subscriptionId: subscription.id,
          grossAmount: fromCents(grossCents), discountAmount: fromCents(discountCents),
          netAmount: fromCents(netCents), paidAmount: fromCents(paidCents) }, requestId }, db);
      await audit.record({ organizationId, actorUserId, eventType: "accounting.charge_posted",
        metadata: { admissionId, transactionId: charge.transactionId,
          voucherNumber: charge.voucherNumber }, requestId }, db);
      if (receipt) await audit.record({ organizationId, actorUserId,
        eventType: "accounting.receipt_posted", metadata: { admissionId,
          transactionId: receipt.transactionId, voucherNumber: receipt.voucherNumber }, requestId }, db);
      return map(await repository.find(organizationId, admissionId, db));
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") throw new ConflictError("This admission request was already posted.");
    throw error;
  }
}

async function cancel({ organizationId, admissionId, actorUserId, transactionDate,
  reason, idempotencyKey, requestId }) {
  return withTransaction(async (db) => {
    const admission = await repository.find(organizationId, admissionId, db, true);
    if (!admission) throw new NotFoundError("Admission not found.");
    if (admission.status === "cancelled") throw new ConflictError("Admission is already cancelled.");
    let receiptReversal = null;
    if (admission.initial_receipt_transaction_id) {
      const receipt = await accountingRepository.findTransaction(organizationId, admission.initial_receipt_transaction_id, db, true);
      if (receipt?.status === "reversed") {
        const existing = await accountingRepository.findReversal(organizationId, receipt.id, db);
        if (!existing) throw new ConflictError("The prior receipt reversal is missing. Reconcile the ledger before cancellation.");
        receiptReversal = { reversal: { transactionId: existing.id } };
      } else {
        receiptReversal = await accounting.reverseWithinTransaction({ organizationId,
          transactionId: admission.initial_receipt_transaction_id, actorUserId, transactionDate,
          reason, idempotencyKey: `${idempotencyKey}:receipt`, db });
      }
    }
    const chargeReversal = await accounting.reverseWithinTransaction({ organizationId,
      transactionId: admission.charge_transaction_id, actorUserId, transactionDate,
      reason, idempotencyKey: `${idempotencyKey}:charge`, db });
    await subscriptions.cancel(organizationId, admission.member_id,
      admission.subscription_id, actorUserId, db);
    await repository.cancel(organizationId, admissionId, actorUserId,
      chargeReversal.reversal.transactionId, receiptReversal?.reversal.transactionId, db);
    await audit.record({ organizationId, actorUserId, eventType: "admission.cancelled",
      metadata: { admissionId, reason,
        chargeReversalTransactionId: chargeReversal.reversal.transactionId,
        receiptReversalTransactionId: receiptReversal?.reversal.transactionId || null },
      requestId }, db);
    return map(await repository.find(organizationId, admissionId, db));
  });
}

const list = ({ organizationId, filters }) => repository.list(organizationId, filters);
async function get({ organizationId, admissionId }) {
  const admission = await repository.find(organizationId, admissionId);
  if (!admission) throw new NotFoundError("Admission not found.");
  return map(admission);
}

module.exports = { create, cancel, list, get };
