const { ValidationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");
const { validDate, today, addDays } = require("../subscriptions/subscription-dates");
const { toCents } = require("./money");

function uuid(value, field) {
  const id = positiveInteger(value);
  if (!id) throw new ValidationError({ [field]: [`${field} must be a valid ID.`] });
  return id;
}
function idempotency(req) {
  const key = req.get("idempotency-key")?.trim() || "";
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(key)) throw new ValidationError({
    idempotencyKey: ["Provide an Idempotency-Key of 8 to 100 safe characters."],
  });
  return key;
}
function filters(req) {
  const startDate = req.query.startDate || "";
  const endDate = req.query.endDate || "";
  const voucherType = req.query.voucherType || "";
  const transactionType = req.query.transactionType || "";
  const fields = {};
  if (startDate && !validDate(startDate)) fields.startDate = ["Enter a valid start date."];
  if (endDate && !validDate(endDate)) fields.endDate = ["Enter a valid end date."];
  if (startDate && endDate && startDate > endDate) fields.startDate = ["Start date must precede end date."];
  if (voucherType && !["JV", "RV", "CV", "TV", "PV"].includes(voucherType)) fields.voucherType = ["Invalid voucher type."];
  if (transactionType.length > 40) fields.transactionType = ["Invalid transaction type."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { startDate, endDate, voucherType, transactionType };
}
function validateFilters(req) { return { query: filters(req) }; }
function validateLedgerList(req) {
  const type = req.query.type || "";
  const allowed = ["", "customer_receivable", "vendor_payable", "employee_payable", "revenue", "cash", "bank", "expense", "liability", "equity", "other"];
  if (!allowed.includes(type)) throw new ValidationError({ type: ["Invalid ledger type."] });
  return { query: { type } };
}
function validateLedgerCreate(req) {
  const code = typeof req.body?.code === "string" ? req.body.code.trim().toUpperCase() : "";
  const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
  const ledgerType = req.body?.ledgerType;
  const accountCategory = req.body?.accountCategory || ({ cash: "asset", bank: "asset",
    expense: "expense", liability: "liability", equity: "equity", other: "asset" }[ledgerType]);
  const parentLedgerId = req.body?.parentLedgerId ? positiveInteger(req.body.parentLedgerId) : null;
  const isPostable = req.body?.isPostable !== false;
  const fields = {};
  if (!/^[A-Z0-9][A-Z0-9_-]{1,39}$/.test(code)) fields.code = ["Use 2 to 40 uppercase letters, numbers, hyphens, or underscores."];
  if (!name || name.length > 180) fields.name = ["Ledger name is required and must be 180 characters or fewer."];
  if (!["cash", "bank", "expense", "liability", "equity", "other"].includes(ledgerType)) {
    fields.ledgerType = ["Select an allowed configurable ledger type."];
  }
  if (!["asset", "liability", "equity", "income", "expense"].includes(accountCategory)) {
    fields.accountCategory = ["Select a valid account category."];
  }
  if (req.body?.parentLedgerId && !parentLedgerId) fields.parentLedgerId = ["Select a valid parent account."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { body: { code, name, ledgerType, accountCategory, parentLedgerId, isPostable } };
}

function voucherBody(req) {
  const data=req.body||{}; const fields={};
  const voucherType=data.voucherType;
  const transactionDate=data.transactionDate||today();
  const description=typeof data.description==="string"?data.description.trim():"";
  if(!["JV","RV","PV","CV"].includes(voucherType)) fields.voucherType=["Select RV, PV, JV, or CV."];
  if(!validDate(transactionDate)) fields.transactionDate=["Enter a valid transaction date."];
  if(!description||description.length>500) fields.description=["Description is required and must be 500 characters or fewer."];
  if(!Array.isArray(data.entries)||data.entries.length<2) fields.entries=["Enter at least two voucher lines."];
  const entries=[];
  for(const [index,line] of (Array.isArray(data.entries)?data.entries:[]).entries()){
    const ledgerId = positiveInteger(line?.ledgerId);
    if(!ledgerId){fields[`entries.${index}.ledgerId`]=["Select a valid account."];continue;}
    try{
      const debit=toCents(line.debit??0,`entries.${index}.debit`);
      const credit=toCents(line.credit??0,`entries.${index}.credit`);
      if((debit>0)===(credit>0)) throw new Error();
      entries.push({ledgerId,debit:(debit/100).toFixed(2),credit:(credit/100).toFixed(2),
        description:typeof line.description==="string"?line.description.trim().slice(0,500):null});
    }catch{fields[`entries.${index}.amount`]=["Enter exactly one positive debit or credit amount."];}
  }
  if(Object.keys(fields).length) throw new ValidationError(fields);
  return {voucherType,transactionDate,description,referenceNumber:typeof data.referenceNumber==="string"?data.referenceNumber.trim().slice(0,100):null,
    notes:typeof data.notes==="string"?data.notes.trim().slice(0,1000):null,entries};
}
function validateVoucherCreate(req){return {body:voucherBody(req)};}
function validateVoucherUpdate(req){return {params:{draftId:uuid(req.params.draftId,"draftId")},body:voucherBody(req)};}
function validateVoucherId(req){return {params:{draftId:uuid(req.params.draftId,"draftId")}};}
function validateVoucherPost(req){return {params:{draftId:uuid(req.params.draftId,"draftId")},idempotencyKey:idempotency(req)};}
function validateAccountStatement(req){return {params:{ledgerId:uuid(req.params.ledgerId,"ledgerId")},query:filters(req)};}
function validateMemberLedger(req) {
  return { params: { memberId: uuid(req.params.memberId, "memberId") }, query: filters(req) };
}
function validatePayment(req) {
  const fields = {};
  const amount = req.body?.amount;
  const paymentDate = req.body?.paymentDate || today();
  const paymentLedgerId = positiveInteger(req.body?.paymentLedgerId);
  const referenceNumber = typeof req.body?.referenceNumber === "string" ? req.body.referenceNumber.trim() : "";
  const notes = typeof req.body?.notes === "string" ? req.body.notes.trim() : "";
  try { toCents(amount, "amount", { allowZero: false }); } catch (error) { fields.amount = error.fields.amount; }
  if (!validDate(paymentDate)) fields.paymentDate = ["Enter a valid payment date."];
  if (!paymentLedgerId) fields.paymentLedgerId = ["Select a cash or bank ledger."];
  if (referenceNumber.length > 100) fields.referenceNumber = ["Reference must be 100 characters or fewer."];
  if (notes.length > 1000) fields.notes = ["Notes must be 1,000 characters or fewer."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { memberId: uuid(req.params.memberId, "memberId") }, body: {
    amount: String(amount), paymentDate, paymentLedgerId,
    referenceNumber: referenceNumber || null, notes: notes || null,
  }, idempotencyKey: idempotency(req) };
}
function validateReversal(req) {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const transactionDate = req.body?.transactionDate || today();
  const fields = {};
  if (!reason || reason.length > 500) fields.reason = ["Reason is required and must be 500 characters or fewer."];
  if (!validDate(transactionDate)) fields.transactionDate = ["Enter a valid reversal date."];
  if (Object.keys(fields).length) throw new ValidationError(fields);
  return { params: { transactionId: uuid(req.params.transactionId, "transactionId") },
    body: { reason, transactionDate }, idempotencyKey: idempotency(req) };
}
function validateReport(req) {
  const startDate = req.query.startDate || addDays(today(), -30);
  const endDate = req.query.endDate || today();
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) {
    throw new ValidationError({ dateRange: ["Enter a valid report date range."] });
  }
  return { query: { startDate, endDate } };
}

module.exports = { validateFilters, validateLedgerList, validateLedgerCreate,
  validateMemberLedger, validatePayment, validateReversal, validateReport,
  validateVoucherCreate, validateVoucherUpdate, validateVoucherId, validateVoucherPost,
  validateAccountStatement };
