const { sendData } = require("../../shared/responses");
const lookupRepository = require("./accounting.repository");

async function customers(req, res) {
  const result = await lookupRepository.listCustomers(req.organization.id, req.validated.query);
  return sendData(res, result.items, 200, { ...req.validated.query, total: result.total });
}
async function paymentLedgers(req, res) {
  const rows = await lookupRepository.listLedgers(req.organization.id, "");
  return sendData(res, rows.filter((row) => row.status === "active" && ["cash", "bank"].includes(row.ledger_type))
    .map(({ id, code, name, ledger_type }) => ({ id, code, name, ledger_type })));
}

const service = require("./accounting.service");
const payments = require("./payments.service");

const ledgers = async (req, res) => sendData(res, await service.listLedgers({
  organizationId: req.organization.id, type: req.validated.query.type,
}));
const createLedger = async (req, res) => sendData(res, await service.createLedger({
  organizationId: req.organization.id, actorUserId: req.user.id, data: req.validated.body,
  requestId: res.locals.requestId,
}), 201);
const transactions = async (req, res) => sendData(res, await service.listTransactions({
  organizationId: req.organization.id, filters: req.validated.query,
}));
const vouchers = transactions;
const memberLedger = async (req, res) => sendData(res, await service.getMemberLedger({
  organizationId: req.organization.id, memberId: req.validated.params.memberId,
  filters: req.validated.query,
}));
const exportLedger = async (req, res) => {
  const statement = await service.getMemberLedger({ organizationId: req.organization.id,
    memberId: req.validated.params.memberId, filters: req.validated.query });
  res.set({ "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="customer-ledger-${req.validated.params.memberId}.csv"`,
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  return res.status(200).send(service.ledgerCsv(statement));
};
const receivePayment = async (req, res) => sendData(res, await payments.receive({
  organizationId: req.organization.id, memberId: req.validated.params.memberId,
  actorUserId: req.user.id, data: req.validated.body,
  idempotencyKey: req.validated.idempotencyKey, requestId: res.locals.requestId,
}), 201);
const reverse = async (req, res) => sendData(res, await service.reverseTransaction({
  organizationId: req.organization.id, transactionId: req.validated.params.transactionId,
  actorUserId: req.user.id, transactionDate: req.validated.body.transactionDate,
  reason: req.validated.body.reason, idempotencyKey: req.validated.idempotencyKey,
  requestId: res.locals.requestId,
}), 201);
const outstanding = async (req, res) => sendData(res, await service.outstanding({
  organizationId: req.organization.id,
}));
const summary = async (req, res) => sendData(res, await service.summary({
  organizationId: req.organization.id, startDate: req.validated.query.startDate,
  endDate: req.validated.query.endDate,
}));
const daily = async (req, res) => sendData(res, await service.dailySummary({
  organizationId: req.organization.id, startDate: req.validated.query.startDate,
  endDate: req.validated.query.endDate,
}));
const drafts = async (req,res)=>sendData(res,await service.listVoucherDrafts({organizationId:req.organization.id}));
const draft = async (req,res)=>sendData(res,await service.getVoucherDraft({organizationId:req.organization.id,draftId:req.validated.params.draftId}));
const createDraft = async (req,res)=>sendData(res,await service.saveVoucherDraft({organizationId:req.organization.id,
  actorUserId:req.user.id,data:req.validated.body,requestId:res.locals.requestId}),201);
const updateDraft = async (req,res)=>sendData(res,await service.saveVoucherDraft({organizationId:req.organization.id,
  actorUserId:req.user.id,draftId:req.validated.params.draftId,data:req.validated.body,requestId:res.locals.requestId}));
const postDraft = async (req,res)=>sendData(res,await service.postVoucherDraft({organizationId:req.organization.id,
  actorUserId:req.user.id,draftId:req.validated.params.draftId,idempotencyKey:req.validated.idempotencyKey,
  requestId:res.locals.requestId}),201);
const deleteDraft = async (req,res)=>sendData(res,await service.deleteVoucherDraft({organizationId:req.organization.id,
  actorUserId:req.user.id,draftId:req.validated.params.draftId,requestId:res.locals.requestId}));
const accountStatement = async(req,res)=>sendData(res,await service.getAccountStatement({organizationId:req.organization.id,
  ledgerId:req.validated.params.ledgerId,filters:req.validated.query}));
const trialBalance = async(req,res)=>sendData(res,await service.getTrialBalance({organizationId:req.organization.id,
  startDate:req.validated.query.startDate,endDate:req.validated.query.endDate}));

module.exports = { customers, paymentLedgers, ledgers, createLedger, transactions, vouchers, memberLedger, exportLedger,
  receivePayment, reverse, outstanding, summary, daily, drafts, draft, createDraft,
  updateDraft, postDraft, deleteDraft, accountStatement, trialBalance };
