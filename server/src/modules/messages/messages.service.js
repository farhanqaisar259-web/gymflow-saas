const pool = require("../../db/pool");
const { withTransaction } = require("../../db/transaction");
const audit = require("../audit/audit.repository");
const { ValidationError, NotFoundError, AuthorizationError } = require("../../shared/errors");
const { positiveInteger } = require("../../shared/validation");
function text(value, field, max) {
  const result = typeof value === "string" ? value.trim() : "";
  if (!result || result.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result)) {
    throw new ValidationError({ [field]: [`${field} must contain 1 to ${max} safe characters.`] });
  }
  return result;
}
async function member(organizationId, userId, db = pool) {
  return (await db.query(`SELECT m.user_id,u.display_name,u.email,GROUP_CONCAT(DISTINCT r.name ORDER BY r.name SEPARATOR ', ') roles
    FROM organization_memberships m JOIN users u ON u.id=m.user_id
    LEFT JOIN membership_roles mr ON mr.organization_id=m.organization_id AND mr.organization_membership_id=m.id
    LEFT JOIN roles r ON r.organization_id=mr.organization_id AND r.id=mr.role_id
    WHERE m.organization_id=? AND m.user_id=? AND m.status='active' AND u.status='active'
    GROUP BY m.user_id,u.display_name,u.email`, [organizationId,userId])).rows[0] || null;
}
async function requireParticipant(organizationId, threadId, userId, db = pool) {
  const parsedThreadId = positiveInteger(threadId);
  if (!parsedThreadId) throw new NotFoundError("Conversation not found.");
  const row = (await db.query(`SELECT t.* FROM staff_message_threads t
    JOIN staff_message_participants p ON p.organization_id=t.organization_id AND p.thread_id=t.id
    WHERE t.organization_id=? AND t.id=? AND p.user_id=?`, [organizationId,parsedThreadId,userId])).rows[0];
  if (!row) throw new NotFoundError("Conversation not found.");
  return row;
}
async function listPeople({organizationId,userId,search=""}) {
  const query = String(search).trim();
  if (query.length > 100) throw new ValidationError({search:["Search is too long."]});
  const like = `%${query}%`;
  return (await pool.query(`SELECT m.user_id id,u.display_name displayName,u.email,
      GROUP_CONCAT(DISTINCT r.name ORDER BY r.name SEPARATOR ', ') roles
    FROM organization_memberships m JOIN users u ON u.id=m.user_id
    LEFT JOIN membership_roles mr ON mr.organization_id=m.organization_id AND mr.organization_membership_id=m.id
    LEFT JOIN roles r ON r.organization_id=mr.organization_id AND r.id=mr.role_id
    WHERE m.organization_id=? AND m.status='active' AND u.status='active' AND m.user_id<>?
      AND (?='' OR u.display_name LIKE ? OR u.email LIKE ? OR r.name LIKE ?)
    GROUP BY m.user_id,u.display_name,u.email ORDER BY u.display_name LIMIT 100`,
    [organizationId,userId,query,like,like,like])).rows;
}
async function listThreads({organizationId,userId}) {
  return (await pool.query(`SELECT t.id,t.subject,t.updated_at updatedAt,
      (SELECT body FROM staff_messages lm WHERE lm.organization_id=t.organization_id AND lm.thread_id=t.id ORDER BY lm.created_at DESC,lm.id DESC LIMIT 1) lastMessage,
      (SELECT lm.created_at FROM staff_messages lm WHERE lm.organization_id=t.organization_id AND lm.thread_id=t.id ORDER BY lm.created_at DESC,lm.id DESC LIMIT 1) lastMessageAt,
      COUNT(DISTINCT CASE WHEN m.sender_user_id<>? AND (p.last_read_at IS NULL OR m.created_at>p.last_read_at) THEN m.id END) unreadCount,
      GROUP_CONCAT(DISTINCT CASE WHEN pp.user_id<>? THEN u.display_name END ORDER BY u.display_name SEPARATOR ', ') participantNames
    FROM staff_message_threads t JOIN staff_message_participants p ON p.organization_id=t.organization_id AND p.thread_id=t.id AND p.user_id=?
    JOIN staff_message_participants pp ON pp.organization_id=t.organization_id AND pp.thread_id=t.id
    JOIN users u ON u.id=pp.user_id LEFT JOIN staff_messages m ON m.organization_id=t.organization_id AND m.thread_id=t.id
    WHERE t.organization_id=? GROUP BY t.id ORDER BY COALESCE(lastMessageAt,t.created_at) DESC LIMIT 100`,
    [userId,userId,userId,organizationId])).rows;
}
async function createThread({organizationId,userId,data,requestId}) {
  return withTransaction(async db => {
    if (!await member(organizationId,userId,db)) throw new AuthorizationError();
    const rawRequested = Array.isArray(data.participantUserIds) ? data.participantUserIds : [];
    const requested = [...new Set(rawRequested.map((v) => positiveInteger(v)).filter(Boolean))];
    if (!requested.length || requested.length !== new Set(rawRequested).size || requested.length > 19 || requested.some(id => id === userId)) {
      throw new ValidationError({participantUserIds:["Select 1 to 19 other active staff members."]});
    }
    for (const id of requested) if (!await member(organizationId,id,db)) throw new ValidationError({participantUserIds:["Every participant must be active staff in this organization."]});
    const subject = text(data.subject,"subject",160), body = text(data.message,"message",4000);
    const threadRes = await db.query("INSERT INTO staff_message_threads(organization_id,subject,created_by_user_id) VALUES(?,?,?)",[organizationId,subject,userId]);
    const id = threadRes.insertId;
    for (const participant of [userId,...requested]) await db.query("INSERT INTO staff_message_participants(organization_id,thread_id,user_id,last_read_at) VALUES(?,?,?,IF(?=?,CURRENT_TIMESTAMP(3),NULL))",[organizationId,id,participant,participant,userId]);
    await db.query("INSERT INTO staff_messages(organization_id,thread_id,sender_user_id,body) VALUES(?,?,?,?)",[organizationId,id,userId,body]);
    await audit.record({organizationId,actorUserId:userId,eventType:"messages.thread_created",metadata:{threadId:id,participantCount:requested.length+1},requestId},db);
    return {id,subject};
  });
}
async function getMessages({organizationId,userId,threadId}) {
  const thread=await requireParticipant(organizationId,threadId,userId);
  const [messages,participants]=await Promise.all([
    pool.query(`SELECT m.id,m.sender_user_id senderUserId,u.display_name senderName,m.body,m.created_at createdAt
      FROM staff_messages m JOIN users u ON u.id=m.sender_user_id WHERE m.organization_id=? AND m.thread_id=?
      ORDER BY m.created_at DESC,m.id DESC LIMIT 500`,[organizationId,threadId]),
    pool.query(`SELECT p.user_id id,u.display_name displayName,u.email FROM staff_message_participants p JOIN users u ON u.id=p.user_id
      WHERE p.organization_id=? AND p.thread_id=? ORDER BY u.display_name`,[organizationId,threadId])]);
  return {thread:{id:thread.id,subject:thread.subject},participants:participants.rows,messages:messages.rows.reverse()};
}
async function send({organizationId,userId,threadId,data,requestId}) {
  return withTransaction(async db=>{await requireParticipant(organizationId,threadId,userId,db);const body=text(data.message,"message",4000);
    const msgRes = await db.query("INSERT INTO staff_messages(organization_id,thread_id,sender_user_id,body) VALUES(?,?,?,?)",[organizationId,threadId,userId,body]);
    const id = msgRes.insertId;
    await db.query("UPDATE staff_message_threads SET updated_at=CURRENT_TIMESTAMP(3) WHERE organization_id=? AND id=?",[organizationId,threadId]);
    await db.query("UPDATE staff_message_participants SET last_read_at=CURRENT_TIMESTAMP(3) WHERE organization_id=? AND thread_id=? AND user_id=?",[organizationId,threadId,userId]);
    await audit.record({organizationId,actorUserId:userId,eventType:"messages.sent",metadata:{threadId,messageId:id},requestId},db);return{id,body};});
}
async function markRead({organizationId,userId,threadId}) {await requireParticipant(organizationId,threadId,userId);await pool.query("UPDATE staff_message_participants SET last_read_at=CURRENT_TIMESTAMP(3) WHERE organization_id=? AND thread_id=? AND user_id=?",[organizationId,threadId,userId]);return{read:true};}
module.exports={listPeople,listThreads,createThread,getMessages,send,markRead};
