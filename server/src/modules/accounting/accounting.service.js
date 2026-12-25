const { randomUUID } = require("node:crypto");
const { ConflictError, NotFoundError, ValidationError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const audit = require("../audit/audit.repository");
const repository = require("./accounting.repository");
const { fromCents, toCents } = require("./money");

const voucherTypes = new Set(["JV", "RV", "CV", "TV", "PV"]);

function validateBalancedTransaction(entries) {
  if (!Array.isArray(entries) || entries.length < 2) {
    throw new ValidationError({ entries: ["A transaction requires at least two entries."] });
  }
  let debit = 0;
  let credit = 0;
  for (const [index, entry] of entries.entries()) {
    const debitCents = toCents(entry.debit ?? 0, `entries.${index}.debit`);
    const creditCents = toCents(entry.credit ?? 0, `entries.${index}.credit`);
    if ((debitCents > 0) === (creditCents > 0)) {
      throw new ValidationError({ entries: ["Each entry must contain exactly one positive debit or credit."] });
    }
    debit += debitCents;
    credit += creditCents;
  }
  if (debit !== credit) throw new ValidationError({ entries: ["Total debit must equal total credit."] });
  return { debit, credit };
}

async function postTransaction({ organizationId, actorUserId, transactionDate, description,
  transactionType, voucherType, sourceType, sourceId, idempotencyKey, referenceNumber,
  notes, entries, reversalOfTransactionId, reversalOfVoucherId, db }) {
  if (!db) throw new Error("Posting requires an active database transaction.");
  if (!voucherTypes.has(voucherType)) throw new ValidationError({ voucherType: ["Invalid voucher type."] });
  validateBalancedTransaction(entries);
  const ledgerIds = [...new Set(entries.map((entry) => entry.ledgerId))];
  if (ledgerIds.length < 2) throw new ValidationError({ entries: ["Use at least two distinct ledgers."] });
  const ledgers = [];
  for (const ledgerId of ledgerIds) {
    const ledger = await repository.findLedger(organizationId, ledgerId, db, true);
    if (!ledger || ledger.status !== "active") {
      throw new ValidationError({ ledgerId: ["Every ledger must be active and belong to this organization."] });
    }
    if (!ledger.is_postable || ledger.is_control_account) {
      throw new ValidationError({ ledgerId: ["Grouping and control accounts cannot be posted directly."] });
    }
    if (["customer_receivable","vendor_payable","employee_payable"].includes(ledger.ledger_type)
      && !ledger.control_account_id) {
      throw new ValidationError({ ledgerId: ["Party subledgers must be mapped to a control account."] });
    }
    ledgers.push(ledger);
  }
  if (["CV","TV"].includes(voucherType) && ledgers.some((ledger) => !["cash","bank"].includes(ledger.ledger_type))) {
    throw new ValidationError({ voucherType: ["Contra vouchers may contain only cash and bank accounts."] });
  }
  const voucherNumber = await repository.nextVoucherNumber(organizationId, voucherType, db);
  const transactionId = await repository.createTransaction(organizationId, {
    transactionDate, description, transactionType, sourceType, sourceId, idempotencyKey,
    reversalOfTransactionId, actorUserId,
  }, db);
  const voucher = await repository.createVoucher(organizationId, transactionId, {
    voucherType, voucherNumber, transactionDate, referenceNumber, notes, reversalOfVoucherId,
  }, db);
  await repository.createEntries(organizationId, transactionId, entries, db);
  return { transactionId, ...voucher, amount: entries.reduce((sum, entry) =>
    sum + Number(entry.debit || 0), 0).toFixed(2) };
}

async function ensureCustomerLedger(organizationId, member, db) {
  const existing = await repository.findCustomerLedger(organizationId, member.id, db, true);
  if (existing) return existing;
  return repository.createCustomerLedger(organizationId, member, db);
}

async function getBalanceCents(organizationId, ledgerId, db) {
  const rows = await repository.lockedLedgerEntries(organizationId, ledgerId, db);
  return rows.reduce((balance, row) => balance
    + toCents(row.debit_amount, "debit") - toCents(row.credit_amount, "credit"), 0);
}

async function reverseWithinTransaction({ organizationId, transactionId, actorUserId,
  transactionDate, reason, idempotencyKey, db }) {
  const original = await repository.findTransaction(organizationId, transactionId, db, true);
  if (!original) throw new NotFoundError("Accounting transaction not found.");
  if (original.status === "reversed") throw new ConflictError("Transaction has already been reversed.");
  if (original.reversal_of_transaction_id) throw new ConflictError("A reversal cannot be reversed directly.");
  const reversal = await postTransaction({ organizationId, actorUserId, transactionDate,
    description: `Reversal of ${original.voucher_number}: ${reason}`,
    transactionType: "reversal", voucherType: original.voucher_type,
    sourceType: "transaction_reversal", sourceId: randomUUID(), idempotencyKey,
    referenceNumber: original.voucher_number, notes: reason,
    reversalOfTransactionId: original.id, reversalOfVoucherId: original.voucher_id,
    entries: original.entries.map((entry) => ({ ledgerId: entry.ledger_id,
      description: `Reversal: ${entry.description || original.description}`,
      debit: entry.credit_amount, credit: entry.debit_amount })), db });
  await repository.markReversed(organizationId, original.id, original.voucher_id, db);
  return { original, reversal };
}

async function reverseTransaction({ organizationId, transactionId, actorUserId,
  transactionDate, reason, idempotencyKey, requestId }) {
  return withTransaction(async (db) => {
    const original = await repository.findTransaction(organizationId, transactionId, db, true);
    if (!original) throw new NotFoundError("Accounting transaction not found.");
    if (original.source_type === "admission_charge") {
      throw new ConflictError("Cancel the admission to reverse its charge and linked receipt atomically.");
    }
    const result = await reverseWithinTransaction({ organizationId, transactionId, actorUserId,
      transactionDate, reason, idempotencyKey, db });
    await audit.record({ organizationId, actorUserId, eventType: "accounting.transaction_reversed",
      metadata: { transactionId, reversalTransactionId: result.reversal.transactionId,
        voucherNumber: result.original.voucher_number }, requestId }, db);
    return result.reversal;
  });
}

function mapLedgerResult(result) {
  let balanceCents = Math.round(Number(result.opening) * 100);
  const rows = result.rows.map((row) => {
    balanceCents += toCents(row.debit_amount) - toCents(row.credit_amount);
    return { transactionId: row.transaction_id, date: row.transaction_date,
      voucherNumber: row.voucher_number, voucherType: row.voucher_type,
      transactionType: row.transaction_type, description: row.description,
      debit: Number(row.debit_amount), credit: Number(row.credit_amount),
      balance: Number(fromCents(balanceCents)), status: row.status };
  });
  return { customer: result.customer && { id: result.customer.id,
    memberNumber: result.customer.member_number,
    name: `${result.customer.first_name} ${result.customer.last_name}`,
    phone: result.customer.phone, email: result.customer.email, status: result.customer.status },
  membership: result.membership && { admissionDate: result.membership.admission_date,
    startOn: result.membership.start_on, endOn: result.membership.end_on,
    planName: result.membership.plan_name, admissionStatus: result.membership.admission_status,
    subscriptionStatus: result.membership.subscription_status },
  ledger: result.ledger && { id: result.ledger.id, code: result.ledger.code,
    name: result.ledger.name, type: result.ledger.ledger_type },
  openingBalance: Number(result.opening), entries: rows, closingBalance: Number(fromCents(balanceCents)),
  currentOutstanding: Number(result.currentOutstanding || 0) };
}

async function getMemberLedger({ organizationId, memberId, filters }) {
  return mapLedgerResult(await repository.memberLedger(organizationId, memberId, filters));
}

const listLedgers = ({ organizationId, type = "" }) => repository.listLedgers(organizationId, type);
const listTransactions = ({ organizationId, filters }) => repository.listTransactions(organizationId, filters);
const outstanding = ({ organizationId }) => repository.outstanding(organizationId);
const summary = ({ organizationId, startDate, endDate }) => repository.summary(organizationId, startDate, endDate);
const dailySummary = ({ organizationId, startDate, endDate }) =>
  repository.dailySummary(organizationId, startDate, endDate);

async function createLedger({ organizationId, actorUserId, data, requestId }) {
  return withTransaction(async (db) => {
    await repository.lockOrganization(organizationId, db);
    if (data.parentLedgerId) {
      const parent = await repository.findLedger(organizationId, data.parentLedgerId, db, true);
      if (!parent) throw new ValidationError({ parentLedgerId: ["Parent account must belong to this organization."] });
      if (parent.account_category !== data.accountCategory) {
        throw new ValidationError({ parentLedgerId: ["Parent and child accounts must use the same category."] });
      }
    }
    let ledger;
    try { ledger = await repository.createLedger(organizationId, data, db); }
    catch (error) {
      if (error.code === "ER_DUP_ENTRY") throw new ConflictError("A ledger with this code already exists.");
      throw error;
    }
    await audit.record({ organizationId, actorUserId, eventType: "accounting.configuration_changed",
      metadata: { action: "ledger.created", ledgerId: ledger.id, ledgerType: ledger.ledger_type },
      requestId }, db);
    return ledger;
  });
}

async function saveVoucherDraft({organizationId,actorUserId,draftId=null,data,requestId}){
  return withTransaction(async(db)=>{
    if(draftId){const current=await repository.findDraft(organizationId,draftId,db,true);
      if(!current) throw new NotFoundError("Voucher draft not found.");
      if(current.posted_transaction_id) throw new ConflictError("A posted voucher cannot be modified.");}
    for(const line of data.entries){const ledger=await repository.findLedger(organizationId,line.ledgerId,db,true);
      if(!ledger||ledger.status!=="active"||!ledger.is_postable||ledger.is_control_account)
        throw new ValidationError({ledgerId:["Every line must use an active postable account in this organization."]});}
    const result=await repository.saveDraft(organizationId,draftId,data,actorUserId,db);
    await audit.record({organizationId,actorUserId,eventType:draftId?"accounting.draft_updated":"accounting.draft_created",
      metadata:{draftId:result.id,voucherType:result.voucher_type},requestId},db); return result;
  });
}
async function postVoucherDraft({organizationId,actorUserId,draftId,idempotencyKey,requestId}){
  return withTransaction(async(db)=>{
    const draft=await repository.findDraft(organizationId,draftId,db,true);
    if(!draft) throw new NotFoundError("Voucher draft not found.");
    if(draft.posted_transaction_id) throw new ConflictError("Voucher has already been posted.");
    const posted=await postTransaction({organizationId,actorUserId,transactionDate:draft.voucher_date,
      description:draft.description,transactionType:"manual_voucher",voucherType:draft.voucher_type,
      sourceType:"voucher_draft",sourceId:draft.id,idempotencyKey,referenceNumber:draft.reference_number,
      notes:draft.notes,entries:draft.entries.map((line)=>({ledgerId:line.ledger_id,description:line.description,
        debit:line.debit_amount,credit:line.credit_amount})),db});
    if(!await repository.markDraftPosted(organizationId,draftId,posted.transactionId,db))
      throw new ConflictError("Voucher has already been posted.");
    await audit.record({organizationId,actorUserId,eventType:"accounting.voucher_posted",
      metadata:{draftId,transactionId:posted.transactionId,voucherNumber:posted.voucherNumber},requestId},db);
    return posted;
  });
}
const getVoucherDraft=async({organizationId,draftId})=>{
  const draft=await repository.findDraft(organizationId,draftId); if(!draft)throw new NotFoundError("Voucher draft not found."); return draft;};
const listVoucherDrafts=({organizationId})=>repository.listDrafts(organizationId);
async function deleteVoucherDraft({ organizationId, actorUserId, draftId, requestId }) {
  return withTransaction(async (db) => {
    const current = await repository.findDraft(organizationId, draftId, db, true);
    if (!current) throw new NotFoundError("Voucher draft not found.");
    if (current.posted_transaction_id) throw new ConflictError("A posted voucher cannot be deleted.");
    await db.query("DELETE FROM accounting_voucher_draft_lines WHERE organization_id=? AND draft_id=?", [organizationId, draftId]);
    await db.query("DELETE FROM accounting_voucher_drafts WHERE organization_id=? AND id=? AND posted_transaction_id IS NULL", [organizationId, draftId]);
    await audit.record({ organizationId, actorUserId, eventType: "accounting.voucher_draft_deleted", metadata: { draftId }, requestId }, db);
    return { deleted: true, id: draftId };
  });
}
const getAccountStatement=async({organizationId,ledgerId,filters})=>{
  const result=await repository.accountStatement(organizationId,ledgerId,filters);if(!result)throw new NotFoundError("Account not found.");return result;};
async function getTrialBalance({organizationId,startDate,endDate}){
  const rows=await repository.trialBalance(organizationId,startDate,endDate);let debit=0,credit=0;
  const accounts=rows.map((row)=>{const d=toCents(row.debits),c=toCents(row.credits);debit+=d;credit+=c;
    const normalDebit=["asset","expense"].includes(row.account_category);const net=normalDebit?d-c:c-d;
    return {...row,debits:Number(fromCents(d)),credits:Number(fromCents(c)),balance:Number(fromCents(net)),normalSide:normalDebit?"debit":"credit"};});
  return {accounts,totalDebits:Number(fromCents(debit)),totalCredits:Number(fromCents(credit)),balanced:debit===credit};
}

function ledgerCsv(statement) {
  const cell = (value) => {
    let text = String(value ?? "");
    if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const lines = [["Date", "Voucher", "Type", "Description", "Debit", "Credit", "Balance"]];
  for (const row of statement.entries) lines.push([row.date, row.voucherNumber, row.voucherType,
    row.description, row.debit.toFixed(2), row.credit.toFixed(2), row.balance.toFixed(2)]);
  return `\uFEFF${lines.map((line) => line.map(cell).join(",")).join("\r\n")}\r\n`;
}

module.exports = { validateBalancedTransaction, postTransaction, ensureCustomerLedger,
  getBalanceCents, reverseWithinTransaction, reverseTransaction, getMemberLedger,
  listLedgers, listTransactions, outstanding, summary, dailySummary, createLedger, ledgerCsv, fromCents,
  saveVoucherDraft, postVoucherDraft, getVoucherDraft, listVoucherDrafts, deleteVoucherDraft,
  getAccountStatement, getTrialBalance };
