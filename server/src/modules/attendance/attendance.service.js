const { ConflictError, NotFoundError } = require("../../shared/errors");
const { withTransaction } = require("../../db/transaction");
const auditRepository = require("../audit/audit.repository");
const subscriptionRepository = require("../subscriptions/subscriptions.repository");
const repository = require("./attendance.repository");
const { ValidationError } = require("../../shared/errors");
const { MAX_EXPORT_RECORDS, serializeAttendanceCsv } = require("./attendance.csv");
const { today } = require("../subscriptions/subscription-dates");

function mapMember(row) {
  return { id: row.id, memberNumber: row.member_number,
    fullName: `${row.first_name} ${row.last_name}`, status: row.status };
}

function mapRecord(row) {
  return { id: row.id, memberId: row.member_id, memberNumber: row.member_number,
    memberName: `${row.first_name} ${row.last_name}`, subscriptionId: row.subscription_id,
    planName: row.plan_name_snapshot, checkedInAt: row.checked_in_at,
    checkedOutAt: row.checked_out_at,
    businessDate: row.business_date, checkedInByUserId: row.checked_in_by_user_id };
}

function mapReportRecord(row) {
  return {
    id: row.id,
    businessDate: row.business_date,
    checkedInAt: row.checked_in_at,
    memberNumber: row.member_number,
    memberName: `${row.first_name} ${row.last_name}`,
    memberId: row.member_id,
    subscriptionId: row.subscription_id,
    planName: row.plan_name_snapshot,
  };
}

function reasonFor(member, subscription, existing, latest) {
  if (member.status === "archived") return ["archived", "Member is archived."];
  if (member.status === "inactive") return ["inactive", "Member profile is inactive."];
  if (existing) return ["already_checked_in", "Member already checked in today."];
  if (subscription) return [null, null];
  if (latest?.lifecycle === "upcoming") return ["future", "Membership has not started yet."];
  if (latest?.lifecycle === "expired") return ["expired", "Membership expired."];
  if (latest?.lifecycle === "cancelled") return ["cancelled", "Membership was cancelled."];
  return ["no_subscription", "Member has no active membership."];
}

async function eligibility({ organizationId, memberId, db }) {
  const member = await repository.findMember(organizationId, memberId, db);
  if (!member) throw new NotFoundError("Member not found.");
  const [live, existing, latest] = await Promise.all([
    subscriptionRepository.currentAndUpcoming(organizationId, memberId, db),
    repository.findToday(organizationId, memberId, db),
    subscriptionRepository.latestForMember(organizationId, memberId, db),
  ]);
  const current = live.find((item) => item.lifecycle === "active") || null;
  const [reasonCode, reason] = reasonFor(member, current, existing, latest);
  return { member: mapMember(member), eligible: !reasonCode, reasonCode, reason,
    businessDate: today(), checkedInToday: Boolean(existing),
    lastCheckIn: existing && mapRecord(existing),
    subscription: current && { id: current.id, planName: current.plan_name_snapshot,
      startOn: current.start_on, endOn: current.end_on, lifecycle: current.lifecycle } };
}

async function checkIn({ organizationId, memberId, actorUserId, requestId }) {
  try {
    return await withTransaction(async (db) => {
      const member = await repository.findMember(organizationId, memberId, db, true);
      if (!member) throw new NotFoundError("Member not found.");
      const result = await eligibility({ organizationId, memberId, db });
      if (!result.eligible) throw new ConflictError(result.reason);
      const record = await repository.create(organizationId, memberId,
        result.subscription.id, actorUserId, db);
      await auditRepository.record({ organizationId, actorUserId,
        eventType: "attendance.checked_in",
        metadata: { checkInId: record.id, memberId, subscriptionId: record.subscription_id,
          businessDate: record.business_date }, requestId }, db);
      return mapRecord(record);
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      throw new ConflictError("Member already checked in today.");
    }
    throw error;
  }
}

async function searchMembers({ organizationId, search, page, pageSize }) {
  const result = await repository.searchMembers(organizationId, search, page, pageSize);
  return { items: result.items.map(mapMember), total: result.total };
}

async function listForDate({ organizationId, query }) {
  const result = await repository.listForDate(organizationId, query);
  return { items: result.items.map(mapRecord), total: result.total };
}

async function listForMember({ organizationId, memberId, page, pageSize }) {
  const member = await repository.findMember(organizationId, memberId);
  if (!member) throw new NotFoundError("Member not found.");
  const result = await repository.listForMember(organizationId, memberId, page, pageSize);
  return { member: mapMember(member), items: result.items.map(mapRecord), total: result.total };
}

async function getReport({ organizationId, query }) {
  const result = await repository.getReport(organizationId, query);
  return {
    summary: result.summary,
    items: result.items.map(mapReportRecord),
    total: result.total,
  };
}

async function getAnalytics({ organizationId, query }) {
  const result = await repository.getAnalytics(organizationId, query);
  const totalCheckIns = Number(result.attendance.total_check_ins);
  const uniqueMembers = Number(result.attendance.unique_members);
  const activeMembersAttended = Number(result.attendance.active_members_attended);
  const daily = result.daily.map((row) => ({
    businessDate: row.business_date,
    checkIns: Number(row.check_ins),
  }));
  const calendarDays = (Date.parse(`${query.end_date}T00:00:00.000Z`)
    - Date.parse(`${query.start_date}T00:00:00.000Z`)) / 86400000 + 1;
  const peak = totalCheckIns === 0 ? null : daily.reduce((highest, day) =>
    day.checkIns > highest.checkIns ? day : highest, daily[0]);
  return {
    summary: {
      totalCheckIns,
      uniqueMembers,
      averageDailyCheckIns: Number((totalCheckIns / calendarDays).toFixed(2)),
      peakAttendanceDay: peak,
      activeMembersAttended,
      averageCheckInsPerAttendingMember: uniqueMembers
        ? Number((totalCheckIns / uniqueMembers).toFixed(2)) : 0,
      activeMembers: Number(result.membership.active_members),
      activeSubscriptions: Number(result.membership.active_subscriptions),
      scheduledRenewals: Number(result.membership.scheduled_renewals),
      expiringSoon: Number(result.membership.expiring_soon),
    },
    daily,
    filters: { startDate: query.start_date, endDate: query.end_date, search: query.search },
  };
}

async function exportAttendance({ organizationId, query }) {
  const records = await repository.getExportRecords(organizationId, query);
  if (records.length > MAX_EXPORT_RECORDS) {
    throw new ValidationError({ export: [`Export exceeds ${MAX_EXPORT_RECORDS.toLocaleString()} records. Narrow the date range or member search.`] });
  }
  return serializeAttendanceCsv(records);
}

async function getById({ organizationId, checkInId }) {
  const record = await repository.findById(organizationId, checkInId);
  if (!record) throw new NotFoundError("Attendance record not found.");
  return mapRecord(record);
}
async function checkOut({organizationId,checkInId,actorUserId,requestId}){return withTransaction(async db=>{
  const existing=await repository.findById(organizationId,checkInId,db);if(!existing)throw new NotFoundError("Attendance record not found.");
  if(existing.checked_out_at)throw new ConflictError("Member is already checked out.");const record=await repository.checkOut(organizationId,checkInId,actorUserId,db);
  await auditRepository.record({organizationId,actorUserId,eventType:"attendance.checked_out",metadata:{checkInId,memberId:existing.member_id},requestId},db);return mapRecord(record);
});}
async function correct({organizationId,checkInId,actorUserId,data,requestId}){return withTransaction(async db=>{const current=await repository.findById(organizationId,checkInId,db);if(!current)throw new NotFoundError("Attendance record not found.");if(typeof data.reason!=="string"||!data.reason.trim()||data.reason.trim().length>500)throw new ValidationError({reason:["A correction reason is required."]});const checkedInAt=data.checkedInAt||current.checked_in_at,checkedOutAt=data.checkedOutAt===undefined?current.checked_out_at:data.checkedOutAt;if(checkedOutAt&&new Date(checkedOutAt)<new Date(checkedInAt))throw new ValidationError({checkedOutAt:["Check-out cannot precede check-in."]});await db.query("INSERT INTO attendance_corrections(organization_id,check_in_id,old_checked_in_at,old_checked_out_at,new_checked_in_at,new_checked_out_at,reason,corrected_by_user_id) VALUES(?,?,?,?,?,?,?,?)",[organizationId,checkInId,current.checked_in_at,current.checked_out_at,checkedInAt,checkedOutAt,data.reason.trim(),actorUserId]);await db.query("UPDATE attendance_check_ins SET checked_in_at=?,checked_out_at=? WHERE organization_id=? AND id=?",[checkedInAt,checkedOutAt,organizationId,checkInId]);await auditRepository.record({organizationId,actorUserId,eventType:"attendance.corrected",metadata:{checkInId,reason:data.reason.trim()},requestId},db);return mapRecord(await repository.findById(organizationId,checkInId,db))})}

module.exports = { eligibility, checkIn, searchMembers, listForDate, listForMember,
  getReport, getAnalytics, exportAttendance, getById, checkOut, correct };
