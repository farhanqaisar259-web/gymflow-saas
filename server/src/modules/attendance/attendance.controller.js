const { sendData } = require("../../shared/responses");
const service = require("./attendance.service");
const { MAX_EXPORT_RECORDS } = require("./attendance.csv");

async function searchMembers(req, res) {
  const { page, pageSize, search } = req.validated.query;
  const result = await service.searchMembers({ organizationId: req.organization.id,
    page, pageSize, search });
  return sendData(res, result.items, 200, { page, pageSize, total: result.total });
}

async function eligibility(req, res) {
  return sendData(res, await service.eligibility({ organizationId: req.organization.id,
    memberId: req.validated.params.memberId }));
}

async function checkIn(req, res) {
  return sendData(res, await service.checkIn({ organizationId: req.organization.id,
    memberId: req.validated.body.memberId, actorUserId: req.user.id,
    requestId: res.locals.requestId }), 201);
}

async function list(req, res) {
  const result = await service.listForDate({ organizationId: req.organization.id,
    query: req.validated.query });
  const { page, pageSize } = req.validated.query;
  return sendData(res, result.items, 200, { page, pageSize, total: result.total });
}

async function report(req, res) {
  const result = await service.getReport({ organizationId: req.organization.id,
    query: req.validated.query });
  const { page, pageSize } = req.validated.query;
  return sendData(res, { summary: result.summary, items: result.items }, 200,
    { page, pageSize, total: result.total });
}

async function analytics(req, res) {
  return sendData(res, await service.getAnalytics({ organizationId: req.organization.id,
    query: req.validated.query }));
}

async function exportCsv(req, res) {
  const { start_date: startDate, end_date: endDate } = req.validated.query;
  const csv = await service.exportAttendance({ organizationId: req.organization.id,
    query: req.validated.query });
  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="gymflow-attendance-${startDate}-to-${endDate}.csv"`,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Export-Max-Records": String(MAX_EXPORT_RECORDS),
  });
  return res.status(200).send(csv);
}

async function history(req, res) {
  const { page, pageSize } = req.validated.query;
  const result = await service.listForMember({ organizationId: req.organization.id,
    memberId: req.validated.params.memberId, page, pageSize });
  return sendData(res, { member: result.member, items: result.items }, 200,
    { page, pageSize, total: result.total });
}

async function show(req, res) {
  return sendData(res, await service.getById({ organizationId: req.organization.id,
    checkInId: req.validated.params.checkInId }));
}
async function checkOut(req,res){return sendData(res,await service.checkOut({organizationId:req.organization.id,
  checkInId:req.validated.params.checkInId,actorUserId:req.user.id,requestId:res.locals.requestId}));}
async function correct(req,res){return sendData(res,await service.correct({organizationId:req.organization.id,
  checkInId:req.params.checkInId,actorUserId:req.user.id,data:req.body,requestId:res.locals.requestId}));}

module.exports = { searchMembers, eligibility, checkIn, list, report, analytics, exportCsv,
  history, show, checkOut, correct };
