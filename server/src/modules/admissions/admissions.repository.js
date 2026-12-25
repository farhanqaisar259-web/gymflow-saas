const pool = require("../../db/pool");

async function findMember(organizationId, memberId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, member_number, first_name, last_name,
    status, joined_on FROM gym_members WHERE organization_id=? AND id=? ${lock ? "FOR UPDATE" : ""}`,
  [organizationId, memberId]);
  return result.rows[0] || null;
}

async function insertAdmission(data, db = pool) {
  const result = await db.query(`INSERT INTO admissions (organization_id, member_id, plan_id, subscription_id,
    admission_date, start_on, end_on, currency_code, gross_amount, discount_amount,
    additional_amount, net_amount, paid_amount, idempotency_key, charge_transaction_id,
    initial_receipt_transaction_id, notes, created_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  [data.organizationId, data.memberId, data.planId, data.subscriptionId,
    data.admissionDate, data.startOn, data.endOn, data.currencyCode, data.grossAmount,
    data.discountAmount, data.additionalAmount, data.netAmount, data.paidAmount,
    data.idempotencyKey, data.chargeTransactionId, data.initialReceiptTransactionId || null,
    data.notes || null, data.actorUserId]);
  return result.insertId;
}

async function insertPayment(data, db = pool) {
  const result = await db.query(`INSERT INTO accounting_payments (organization_id, member_id,
    payment_ledger_id, receipt_transaction_id, payment_date, amount, payment_mode,
    reference_number, notes, idempotency_key, created_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [data.organizationId,
    data.memberId, data.paymentLedgerId, data.receiptTransactionId, data.paymentDate,
    data.amount, data.paymentMode, data.referenceNumber || null, data.notes || null,
    data.idempotencyKey, data.actorUserId]);
  return result.insertId;
}

async function find(organizationId, admissionId, db = pool, lock = false) {
  const result = await db.query(`SELECT admissions.*, gym_members.member_number,
      CONCAT(gym_members.first_name,' ',gym_members.last_name) AS member_name,
      membership_plans.name AS plan_name, charge_voucher.voucher_number AS charge_voucher_number,
      receipt_voucher.voucher_number AS receipt_voucher_number,
      (SELECT COALESCE(SUM(entries.debit_amount - entries.credit_amount), 0)
        FROM accounting_ledgers customer_ledger
        LEFT JOIN accounting_transaction_entries entries
          ON entries.organization_id=customer_ledger.organization_id
          AND entries.ledger_id=customer_ledger.id
        WHERE customer_ledger.organization_id=admissions.organization_id
          AND customer_ledger.member_id=admissions.member_id
          AND customer_ledger.ledger_type='customer_receivable') AS customer_outstanding
    FROM admissions JOIN gym_members ON gym_members.id=admissions.member_id
    JOIN membership_plans ON membership_plans.id=admissions.plan_id
    JOIN accounting_vouchers charge_voucher
      ON charge_voucher.transaction_id=admissions.charge_transaction_id
    LEFT JOIN accounting_vouchers receipt_voucher
      ON receipt_voucher.transaction_id=admissions.initial_receipt_transaction_id
    WHERE admissions.organization_id=? AND admissions.id=? ${lock ? "FOR UPDATE" : ""}`,
  [organizationId, admissionId]);
  return result.rows[0] || null;
}

async function list(organizationId, { startDate, endDate, memberId }, db = pool) {
  const result = await db.query(`SELECT admissions.id, admissions.admission_date,
      admissions.start_on, admissions.end_on, admissions.net_amount, admissions.paid_amount,
      admissions.currency_code, admissions.status, gym_members.id AS member_id,
      gym_members.member_number,
      CONCAT(gym_members.first_name,' ',gym_members.last_name) AS member_name,
      membership_plans.name AS plan_name, vouchers.voucher_number AS charge_voucher_number,
      (SELECT COALESCE(SUM(entries.debit_amount - entries.credit_amount), 0)
        FROM accounting_ledgers customer_ledger
        LEFT JOIN accounting_transaction_entries entries
          ON entries.organization_id=customer_ledger.organization_id
          AND entries.ledger_id=customer_ledger.id
        WHERE customer_ledger.organization_id=admissions.organization_id
          AND customer_ledger.member_id=admissions.member_id
          AND customer_ledger.ledger_type='customer_receivable') AS customer_outstanding
    FROM admissions JOIN gym_members ON gym_members.id=admissions.member_id
    JOIN membership_plans ON membership_plans.id=admissions.plan_id
    JOIN accounting_vouchers vouchers ON vouchers.transaction_id=admissions.charge_transaction_id
    WHERE admissions.organization_id=? AND (?='' OR admissions.admission_date>=?)
      AND (?='' OR admissions.admission_date<=?) AND (?='' OR admissions.member_id=?)
    ORDER BY admissions.admission_date DESC, admissions.created_at DESC`,
  [organizationId, startDate, startDate, endDate, endDate, memberId, memberId]);
  return result.rows;
}

async function cancel(organizationId, admissionId, actorUserId, chargeReversalId,
  receiptReversalId, db = pool) {
  await db.query(`UPDATE admissions SET status='cancelled', cancelled_at=CURRENT_TIMESTAMP(3),
    cancelled_by_user_id=?, charge_reversal_transaction_id=?, receipt_reversal_transaction_id=?
    WHERE organization_id=? AND id=? AND status='active'`,
  [actorUserId, chargeReversalId, receiptReversalId || null, organizationId, admissionId]);
}

module.exports = { findMember, insertAdmission, insertPayment, find, list, cancel };
