const pool = require("../../db/pool");

async function listCustomers(organizationId, { page, pageSize, search }, db = pool) {
  const pattern = `%${search}%`;
  const where = "organization_id=? AND (?='' OR CONCAT(first_name,' ',last_name) LIKE ? OR CAST(member_number AS CHAR) LIKE ?)";
  const args = [organizationId, search, pattern, pattern];
  const items = await db.query(`SELECT id, member_number AS memberNumber,
    CONCAT(first_name,' ',last_name) AS fullName FROM gym_members WHERE ${where}
    ORDER BY first_name, last_name, id LIMIT ? OFFSET ?`, [...args, pageSize, (page - 1) * pageSize]);
  const count = await db.query(`SELECT COUNT(*) AS total FROM gym_members WHERE ${where}`, args);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function lockOrganization(organizationId, db = pool) {
  const result = await db.query("SELECT id FROM organizations WHERE id = ? FOR UPDATE", [organizationId]);
  return result.rows[0] || null;
}

async function findLedger(organizationId, ledgerId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, member_id, person_id, vendor_id, code, name, ledger_type,
    account_category, parent_ledger_id, control_account_id, is_postable, is_control_account,
    system_key, status, is_system FROM accounting_ledgers
    WHERE organization_id = ? AND id = ? ${lock ? "FOR UPDATE" : ""}`, [organizationId, ledgerId]);
  return result.rows[0] || null;
}

async function findSystemLedger(organizationId, systemKey, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, member_id, code, name, ledger_type,
    system_key, status, is_system FROM accounting_ledgers
    WHERE organization_id = ? AND system_key = ? ${lock ? "FOR UPDATE" : ""}`,
  [organizationId, systemKey]);
  return result.rows[0] || null;
}

async function findCustomerLedger(organizationId, memberId, db = pool, lock = false) {
  const result = await db.query(`SELECT id, organization_id, member_id, code, name, ledger_type,
    system_key, status, is_system FROM accounting_ledgers
    WHERE organization_id = ? AND member_id = ? ${lock ? "FOR UPDATE" : ""}`,
  [organizationId, memberId]);
  return result.rows[0] || null;
}

async function createCustomerLedger(organizationId, member, db = pool) {
  await db.query(`INSERT IGNORE INTO accounting_ledgers
    (organization_id,code,name,ledger_type,account_category,system_key,is_system,is_control_account)
    VALUES (?,'AR-CONTROL','Accounts Receivable','other','asset','accounts_receivable',TRUE,TRUE)`, [organizationId]);
  const control = await findSystemLedger(organizationId, "accounts_receivable", db, true);
  const code = `CUST-${String(member.member_number).padStart(6, "0")}`;
  const insertRes = await db.query(`INSERT INTO accounting_ledgers
    (organization_id, member_id, code, name, ledger_type, account_category,
      control_account_id, is_system)
    VALUES (?, ?, ?, ?, 'customer_receivable', 'asset', ?, TRUE)`,
  [organizationId, member.id, code, `${member.first_name} ${member.last_name}`, control.id]);
  return findLedger(organizationId, insertRes.insertId, db, true);
}

async function createLedger(organizationId, { code, name, ledgerType, accountCategory,
  parentLedgerId = null, isPostable = true }, db = pool) {
  const insertRes = await db.query(`INSERT INTO accounting_ledgers
    (organization_id, code, name, ledger_type, account_category, parent_ledger_id, is_postable)
    VALUES (?, ?, ?, ?, ?, ?, ?)`,
  [organizationId, code, name, ledgerType, accountCategory, parentLedgerId, isPostable]);
  return findLedger(organizationId, insertRes.insertId, db);
}

async function listLedgers(organizationId, type, db = pool) {
  const result = await db.query(`SELECT id, code, name, ledger_type, account_category,
      parent_ledger_id, control_account_id, is_postable, is_control_account,
      status, is_system, member_id, person_id, vendor_id
    FROM accounting_ledgers WHERE organization_id = ? AND (? = '' OR ledger_type = ?)
    ORDER BY ledger_type, code`, [organizationId, type, type]);
  return result.rows;
}

async function nextVoucherNumber(organizationId, voucherType, db = pool) {
  await db.query(`INSERT IGNORE INTO accounting_voucher_sequences
    (organization_id, voucher_type, next_number) VALUES (?, ?, 1)`, [organizationId, voucherType]);
  const sequence = await db.query(`SELECT next_number FROM accounting_voucher_sequences
    WHERE organization_id = ? AND voucher_type = ? FOR UPDATE`, [organizationId, voucherType]);
  const number = Number(sequence.rows[0].next_number);
  await db.query(`UPDATE accounting_voucher_sequences SET next_number = next_number + 1
    WHERE organization_id = ? AND voucher_type = ?`, [organizationId, voucherType]);
  return `${voucherType}-${String(number).padStart(6, "0")}`;
}

async function createTransaction(organizationId, data, db = pool) {
  const insertRes = await db.query(`INSERT INTO accounting_transactions
    (organization_id, transaction_date, description, transaction_type, source_type,
      source_id, idempotency_key, reversal_of_transaction_id, created_by_user_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [organizationId, data.transactionDate,
    data.description, data.transactionType, data.sourceType, data.sourceId,
    data.idempotencyKey, data.reversalOfTransactionId || null, data.actorUserId]);
  return insertRes.insertId;
}

async function createVoucher(organizationId, transactionId, data, db = pool) {
  const insertRes = await db.query(`INSERT INTO accounting_vouchers
    (organization_id, transaction_id, voucher_type, voucher_number, voucher_date,
      reference_number, notes, reversal_of_voucher_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [organizationId, transactionId,
    data.voucherType, data.voucherNumber, data.transactionDate, data.referenceNumber || null,
    data.notes || null, data.reversalOfVoucherId || null]);
  return { id: insertRes.insertId, voucherNumber: data.voucherNumber, voucherType: data.voucherType };
}

async function createEntries(organizationId, transactionId, entries, db = pool) {
  for (const [index, entry] of entries.entries()) {
    await db.query(`INSERT INTO accounting_transaction_entries
      (organization_id, transaction_id, ledger_id, line_number, description, debit_amount, credit_amount)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, [organizationId, transactionId, entry.ledgerId,
      index + 1, entry.description || null, entry.debit, entry.credit]);
  }
}

async function findTransaction(organizationId, transactionId, db = pool, lock = false) {
  const result = await db.query(`SELECT accounting_transactions.*, accounting_vouchers.id AS voucher_id,
      accounting_vouchers.voucher_number, accounting_vouchers.voucher_type,
      accounting_vouchers.status AS voucher_status
    FROM accounting_transactions JOIN accounting_vouchers
      ON accounting_vouchers.transaction_id = accounting_transactions.id
    WHERE accounting_transactions.organization_id = ? AND accounting_transactions.id = ?
    ${lock ? "FOR UPDATE" : ""}`, [organizationId, transactionId]);
  if (!result.rows[0]) return null;
  const entries = await db.query(`SELECT accounting_transaction_entries.*, accounting_ledgers.code,
      accounting_ledgers.name AS ledger_name, accounting_ledgers.ledger_type
    FROM accounting_transaction_entries JOIN accounting_ledgers
      ON accounting_ledgers.id = accounting_transaction_entries.ledger_id
    WHERE accounting_transaction_entries.organization_id = ?
      AND accounting_transaction_entries.transaction_id = ? ORDER BY line_number
    ${lock ? "FOR UPDATE" : ""}`, [organizationId, transactionId]);
  return { ...result.rows[0], entries: entries.rows };
}

async function markReversed(organizationId, transactionId, voucherId, db = pool) {
  await db.query("UPDATE accounting_transactions SET status = 'reversed' WHERE organization_id = ? AND id = ?",
    [organizationId, transactionId]);
  await db.query("UPDATE accounting_vouchers SET status = 'reversed' WHERE organization_id = ? AND id = ?",
    [organizationId, voucherId]);
  await db.query("UPDATE accounting_payments SET status = 'reversed' WHERE organization_id = ? AND receipt_transaction_id = ?",
    [organizationId, transactionId]);
}

async function lockedLedgerEntries(organizationId, ledgerId, db = pool) {
  const result = await db.query(`SELECT entries.debit_amount, entries.credit_amount
    FROM accounting_transaction_entries entries JOIN accounting_transactions transactions
      ON transactions.id = entries.transaction_id AND transactions.organization_id = entries.organization_id
    WHERE entries.organization_id = ? AND entries.ledger_id = ?
      AND transactions.status IN ('posted','reversed') FOR UPDATE`, [organizationId, ledgerId]);
  return result.rows;
}

async function memberLedger(organizationId, memberId, filters, db = pool) {
  const customerResult = await db.query(`SELECT id, member_number, first_name, last_name,
      phone, email, status FROM gym_members WHERE organization_id=? AND id=?`,
  [organizationId, memberId]);
  const customer = customerResult.rows[0] || null;
  if (!customer) return { customer: null, membership: null, ledger: null, opening: 0, rows: [] };
  const membershipResult = await db.query(`SELECT admissions.admission_date, admissions.start_on,
      admissions.end_on, admissions.status AS admission_status, membership_plans.name AS plan_name,
      CASE WHEN member_subscriptions.cancelled_at IS NOT NULL THEN 'cancelled'
        WHEN member_subscriptions.start_on > UTC_DATE() THEN 'scheduled'
        WHEN member_subscriptions.end_on < UTC_DATE() THEN 'expired'
        ELSE 'active' END AS subscription_status
    FROM admissions JOIN membership_plans ON membership_plans.id=admissions.plan_id
    JOIN member_subscriptions ON member_subscriptions.id=admissions.subscription_id
    WHERE admissions.organization_id=? AND admissions.member_id=?
    ORDER BY admissions.created_at DESC LIMIT 1`, [organizationId, memberId]);
  const membership = membershipResult.rows[0] || null;
  const ledger = await findCustomerLedger(organizationId, memberId, db);
  if (!ledger) return { customer, membership, ledger: null, opening: 0, rows: [] };
  const balanceResult = await db.query(`SELECT COALESCE(SUM(debit_amount-credit_amount),0) AS balance
    FROM accounting_transaction_entries WHERE organization_id=? AND ledger_id=?`, [organizationId, ledger.id]);
  const currentOutstanding = Number(balanceResult.rows[0].balance);
  const values = [organizationId, ledger.id];
  const clauses = [];
  if (filters.startDate) { clauses.push("transactions.transaction_date >= ?"); values.push(filters.startDate); }
  if (filters.endDate) { clauses.push("transactions.transaction_date <= ?"); values.push(filters.endDate); }
  if (filters.voucherType) { clauses.push("vouchers.voucher_type = ?"); values.push(filters.voucherType); }
  if (filters.transactionType) { clauses.push("transactions.transaction_type = ?"); values.push(filters.transactionType); }
  let opening = 0;
  if (filters.startDate) {
    const openingResult = await db.query(`SELECT COALESCE(SUM(entries.debit_amount - entries.credit_amount),0) AS balance
      FROM accounting_transaction_entries entries JOIN accounting_transactions transactions
        ON transactions.id=entries.transaction_id AND transactions.organization_id=entries.organization_id
      WHERE entries.organization_id=? AND entries.ledger_id=? AND transactions.transaction_date < ?`,
    [organizationId, ledger.id, filters.startDate]);
    opening = Number(openingResult.rows[0].balance);
  }
  const result = await db.query(`SELECT transactions.id AS transaction_id, transactions.transaction_date,
      transactions.transaction_type, transactions.description, transactions.status,
      vouchers.voucher_number, vouchers.voucher_type, vouchers.status AS voucher_status,
      entries.debit_amount, entries.credit_amount
    FROM accounting_transaction_entries entries JOIN accounting_transactions transactions
      ON transactions.id=entries.transaction_id AND transactions.organization_id=entries.organization_id
    JOIN accounting_vouchers vouchers ON vouchers.transaction_id=transactions.id
    WHERE entries.organization_id=? AND entries.ledger_id=?
      ${clauses.length ? `AND ${clauses.join(" AND ")}` : ""}
    ORDER BY transactions.transaction_date, transactions.created_at, entries.id`, values);
  return { customer, membership, ledger, opening, currentOutstanding, rows: result.rows };
}

async function findReversal(organizationId, transactionId, db = pool) {
  const result = await db.query(`SELECT id FROM accounting_transactions
    WHERE organization_id=? AND reversal_of_transaction_id=?`, [organizationId, transactionId]);
  return result.rows[0] || null;
}

async function listTransactions(organizationId, filters, db = pool) {
  const values = [organizationId];
  const clauses = [];
  if (filters.startDate) { clauses.push("t.transaction_date >= ?"); values.push(filters.startDate); }
  if (filters.endDate) { clauses.push("t.transaction_date <= ?"); values.push(filters.endDate); }
  if (filters.voucherType) { clauses.push("v.voucher_type = ?"); values.push(filters.voucherType); }
  const result = await db.query(`SELECT t.id, t.transaction_date, t.description, t.transaction_type,
      t.status, t.source_type, t.source_id, t.reversal_of_transaction_id,
      v.id AS voucher_id, v.voucher_number, v.voucher_type, v.status AS voucher_status,
      SUM(e.debit_amount) AS total_amount
    FROM accounting_transactions t JOIN accounting_vouchers v ON v.transaction_id=t.id
    JOIN accounting_transaction_entries e ON e.transaction_id=t.id
    WHERE t.organization_id=? ${clauses.length ? `AND ${clauses.join(" AND ")}` : ""}
    GROUP BY t.id, v.id ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT 500`, values);
  return result.rows;
}

async function outstanding(organizationId, db = pool) {
  const result = await db.query(`SELECT l.member_id, l.code, l.name,
      COALESCE(SUM(e.debit_amount-e.credit_amount),0) AS outstanding
    FROM accounting_ledgers l LEFT JOIN accounting_transaction_entries e
      ON e.organization_id=l.organization_id AND e.ledger_id=l.id
    WHERE l.organization_id=? AND l.ledger_type='customer_receivable'
    GROUP BY l.id HAVING outstanding <> 0 ORDER BY outstanding DESC`, [organizationId]);
  return result.rows;
}

async function summary(organizationId, startDate, endDate, db = pool) {
  const result = await db.query(`SELECT
      COALESCE(SUM(IF(l.ledger_type='revenue', e.credit_amount-e.debit_amount, 0)),0) AS revenue,
      COALESCE(SUM(IF(l.ledger_type='cash', e.debit_amount-e.credit_amount, 0)),0) AS cash_collection,
      COALESCE(SUM(IF(l.ledger_type='bank', e.debit_amount-e.credit_amount, 0)),0) AS bank_collection,
      COALESCE(SUM(IF(l.ledger_type='customer_receivable', e.debit_amount-e.credit_amount, 0)),0) AS receivable_movement
    FROM accounting_transaction_entries e JOIN accounting_transactions t
      ON t.id=e.transaction_id AND t.organization_id=e.organization_id
    JOIN accounting_ledgers l ON l.id=e.ledger_id AND l.organization_id=e.organization_id
    WHERE e.organization_id=? AND t.transaction_date BETWEEN ? AND ?`,
  [organizationId, startDate, endDate]);
  return result.rows[0];
}

async function dailySummary(organizationId, startDate, endDate, db = pool) {
  const result = await db.query(`SELECT t.transaction_date,
      COALESCE(SUM(IF(v.voucher_type='JV'
        AND l.ledger_type='customer_receivable', e.debit_amount-e.credit_amount, 0)),0) AS charges,
      COALESCE(SUM(IF(v.voucher_type='RV'
        AND l.ledger_type IN ('cash','bank'), e.debit_amount-e.credit_amount, 0)),0) AS receipts,
      COALESCE(SUM(IF(l.ledger_type='revenue', e.credit_amount-e.debit_amount, 0)),0) AS revenue,
      COALESCE(SUM(IF(l.ledger_type='cash', e.debit_amount-e.credit_amount, 0)),0) AS cash_collection,
      COALESCE(SUM(IF(l.ledger_type='bank', e.debit_amount-e.credit_amount, 0)),0) AS bank_collection
    FROM accounting_transactions t JOIN accounting_transaction_entries e
      ON e.transaction_id=t.id AND e.organization_id=t.organization_id
    JOIN accounting_vouchers v ON v.transaction_id=t.id AND v.organization_id=t.organization_id
    JOIN accounting_ledgers l ON l.id=e.ledger_id AND l.organization_id=e.organization_id
    WHERE t.organization_id=? AND t.transaction_date BETWEEN ? AND ?
    GROUP BY t.transaction_date ORDER BY t.transaction_date DESC`,
  [organizationId, startDate, endDate]);
  return result.rows;
}

async function findDraft(organizationId, draftId, db = pool, lock = false) {
  const draft = await db.query(`SELECT * FROM accounting_voucher_drafts
    WHERE organization_id=? AND id=? ${lock ? "FOR UPDATE" : ""}`, [organizationId, draftId]);
  if (!draft.rows[0]) return null;
  const lines = await db.query(`SELECT l.*,a.code,a.name AS account_name,a.ledger_type,
      a.account_category,a.control_account_id FROM accounting_voucher_draft_lines l
    JOIN accounting_ledgers a ON a.organization_id=l.organization_id AND a.id=l.ledger_id
    WHERE l.organization_id=? AND l.draft_id=? ORDER BY l.line_number`, [organizationId, draftId]);
  return { ...draft.rows[0], entries: lines.rows };
}

async function listDrafts(organizationId, db = pool) {
  const result = await db.query(`SELECT id,voucher_type,voucher_date,reference_number,description,
      posted_transaction_id,created_at,updated_at FROM accounting_voucher_drafts
    WHERE organization_id=? ORDER BY voucher_date DESC,created_at DESC LIMIT 500`, [organizationId]);
  return result.rows;
}

async function saveDraft(organizationId, draftId, data, actorUserId, db = pool) {
  if (draftId) {
    await db.query(`UPDATE accounting_voucher_drafts SET voucher_type=?,voucher_date=?,
      reference_number=?,description=?,notes=? WHERE organization_id=? AND id=? AND posted_transaction_id IS NULL`,
    [data.voucherType,data.transactionDate,data.referenceNumber,data.description,data.notes,organizationId,draftId]);
    await db.query("DELETE FROM accounting_voucher_draft_lines WHERE organization_id=? AND draft_id=?",
      [organizationId,draftId]);
  } else {
    const insertRes = await db.query(`INSERT INTO accounting_voucher_drafts
      (organization_id,voucher_type,voucher_date,reference_number,description,notes,created_by_user_id)
      VALUES (?,?,?,?,?,?,?)`, [organizationId,data.voucherType,data.transactionDate,
      data.referenceNumber,data.description,data.notes,actorUserId]);
    draftId = insertRes.insertId;
  }
  for (const [index,line] of data.entries.entries()) await db.query(`INSERT INTO accounting_voucher_draft_lines
    (organization_id,draft_id,ledger_id,line_number,description,debit_amount,credit_amount)
    VALUES (?,?,?,?,?,?,?)`, [organizationId,draftId,line.ledgerId,index+1,line.description||null,line.debit,line.credit]);
  return findDraft(organizationId,draftId,db);
}

async function markDraftPosted(organizationId, draftId, transactionId, db = pool) {
  const result = await db.query(`UPDATE accounting_voucher_drafts SET posted_transaction_id=?
    WHERE organization_id=? AND id=? AND posted_transaction_id IS NULL`, [transactionId,organizationId,draftId]);
  return result.rowCount === 1;
}

async function accountStatement(organizationId, ledgerId, { startDate="", endDate="" }, db = pool) {
  const account = await findLedger(organizationId,ledgerId,db);
  if (!account) return null;
  const ids = [ledgerId];
  if (account.is_control_account) {
    const children = await db.query("SELECT id FROM accounting_ledgers WHERE organization_id=? AND control_account_id=?",
      [organizationId,ledgerId]);
    ids.push(...children.rows.map((row) => row.id));
  }
  const placeholders = ids.map(() => "?").join(",");
  const clauses=[]; const args=[organizationId,...ids];
  if(startDate){clauses.push("t.transaction_date>=?");args.push(startDate);}
  if(endDate){clauses.push("t.transaction_date<=?");args.push(endDate);}
  const rows=await db.query(`SELECT t.id AS transaction_id,t.transaction_date,t.description,t.status,
      v.voucher_number,v.voucher_type,e.ledger_id,e.description AS line_description,e.debit_amount,e.credit_amount
    FROM accounting_transaction_entries e JOIN accounting_transactions t
      ON t.organization_id=e.organization_id AND t.id=e.transaction_id
    JOIN accounting_vouchers v ON v.organization_id=t.organization_id AND v.transaction_id=t.id
    WHERE e.organization_id=? AND e.ledger_id IN (${placeholders}) ${clauses.length?`AND ${clauses.join(" AND ")}`:""}
    ORDER BY t.transaction_date,t.created_at,e.id`,args);
  return { account, entries: rows.rows };
}

async function trialBalance(organizationId,startDate,endDate,db=pool){
  const result=await db.query(`SELECT COALESCE(l.control_account_id,l.id) AS account_id,
      COALESCE(c.code,l.code) AS code,COALESCE(c.name,l.name) AS name,
      COALESCE(c.account_category,l.account_category) AS account_category,
      SUM(e.debit_amount) AS debits,SUM(e.credit_amount) AS credits
    FROM accounting_transaction_entries e JOIN accounting_transactions t
      ON t.organization_id=e.organization_id AND t.id=e.transaction_id
    JOIN accounting_ledgers l ON l.organization_id=e.organization_id AND l.id=e.ledger_id
    LEFT JOIN accounting_ledgers c ON c.organization_id=l.organization_id AND c.id=l.control_account_id
    WHERE e.organization_id=? AND t.transaction_date BETWEEN ? AND ?
    GROUP BY COALESCE(l.control_account_id,l.id),COALESCE(c.code,l.code),COALESCE(c.name,l.name),
      COALESCE(c.account_category,l.account_category) ORDER BY code`,[organizationId,startDate,endDate]);
  return result.rows;
}

module.exports = { listCustomers, lockOrganization, findLedger, findSystemLedger, findCustomerLedger,
  createCustomerLedger, createLedger, listLedgers, nextVoucherNumber, createTransaction,
  createVoucher, createEntries, findTransaction, markReversed, lockedLedgerEntries,
  memberLedger, findReversal, listTransactions, outstanding, summary, dailySummary,
  findDraft, listDrafts, saveDraft, markDraftPosted, accountStatement, trialBalance };
