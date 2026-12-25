const pool = require("../../db/pool");

const READ_ONLY_TOOLS = Object.freeze([
  {
    type: "function",
    function: {
      name: "get_member_summary",
      description: "Returns summary metrics on gym members in the organization (total, active, inactive, joined in past 30 days).",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_attendance_summary",
      description: "Returns summary attendance metrics (check-ins today, this week, and this month).",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_subscription_summary",
      description: "Returns active subscription metrics and expiring soon subscriptions count.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_recent_activity_summary",
      description: "Returns recent activity metrics including total check-ins past 7 days and new member signups.",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_member_attendance",
      description: "Returns attendance summary for a specific member name query.",
      parameters: {
        type: "object",
        properties: {
          memberName: {
            type: "string",
            description: "The name of the gym member to check attendance for.",
          },
        },
        required: ["memberName"],
        additionalProperties: false,
      },
    },
  },
]);

async function executeGymFlowTool({ organizationId, toolName, args = {} }, db = pool) {
  if (!organizationId) {
    throw new Error("Organization scope is required for tool execution.");
  }

  switch (toolName) {
    case "get_member_summary": {
      const res = await db.query(`SELECT
          COUNT(*) AS totalMembers,
          SUM(IF(status = 'active', 1, 0)) AS activeMembers,
          SUM(IF(status = 'inactive', 1, 0)) AS inactiveMembers,
          SUM(IF(joined_on >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY), 1, 0)) AS joinedPast30Days
        FROM gym_members
        WHERE organization_id = ? AND archived_at IS NULL`, [organizationId]);
      const row = res.rows[0] || {};
      return {
        totalMembers: Number(row.totalMembers || 0),
        activeMembers: Number(row.activeMembers || 0),
        inactiveMembers: Number(row.inactiveMembers || 0),
        joinedPast30Days: Number(row.joinedPast30Days || 0),
      };
    }

    case "get_attendance_summary": {
      const res = await db.query(`SELECT
          SUM(IF(business_date = CURRENT_DATE(), 1, 0)) AS checkInsToday,
          SUM(IF(business_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY), 1, 0)) AS checkInsThisWeek,
          SUM(IF(business_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 30 DAY), 1, 0)) AS checkInsThisMonth
        FROM attendance_check_ins
        WHERE organization_id = ?`, [organizationId]);
      const row = res.rows[0] || {};
      return {
        checkInsToday: Number(row.checkInsToday || 0),
        checkInsThisWeek: Number(row.checkInsThisWeek || 0),
        checkInsThisMonth: Number(row.checkInsThisMonth || 0),
      };
    }

    case "get_subscription_summary": {
      const res = await db.query(`SELECT
          COUNT(*) AS totalSubscriptions,
          SUM(IF(cancelled_at IS NULL AND end_on >= CURRENT_DATE(), 1, 0)) AS activeSubscriptions,
          SUM(IF(cancelled_at IS NULL AND end_on BETWEEN CURRENT_DATE() AND DATE_ADD(CURRENT_DATE(), INTERVAL 7 DAY), 1, 0)) AS expiringNext7Days
        FROM member_subscriptions
        WHERE organization_id = ?`, [organizationId]);
      const row = res.rows[0] || {};
      return {
        totalSubscriptions: Number(row.totalSubscriptions || 0),
        activeSubscriptions: Number(row.activeSubscriptions || 0),
        expiringNext7Days: Number(row.expiringNext7Days || 0),
      };
    }

    case "get_recent_activity_summary": {
      const checkInsRes = await db.query(`SELECT COUNT(*) AS total
        FROM attendance_check_ins
        WHERE organization_id = ? AND business_date >= DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY)`, [organizationId]);
      const newMembersRes = await db.query(`SELECT COUNT(*) AS total
        FROM gym_members
        WHERE organization_id = ? AND joined_on >= DATE_SUB(CURRENT_DATE(), INTERVAL 7 DAY) AND archived_at IS NULL`, [organizationId]);

      return {
        checkInsPast7Days: Number(checkInsRes.rows[0]?.total || 0),
        newMembersPast7Days: Number(newMembersRes.rows[0]?.total || 0),
      };
    }

    case "get_member_attendance": {
      const nameQuery = String(args.memberName || "").trim();
      if (!nameQuery) {
        return { message: "Member name query is required." };
      }
      const membersRes = await db.query(`SELECT id, first_name AS firstName, last_name AS lastName, status
        FROM gym_members
        WHERE organization_id = ? AND (first_name LIKE ? OR last_name LIKE ? OR CONCAT(first_name, ' ', last_name) LIKE ?) AND archived_at IS NULL
        LIMIT 5`, [organizationId, `%${nameQuery}%`, `%${nameQuery}%`, `%${nameQuery}%`]);

      if (!membersRes.rows.length) {
        return { message: `No active members found matching "${nameQuery}".` };
      }

      const results = [];
      for (const m of membersRes.rows) {
        const attRes = await db.query(`SELECT COUNT(*) AS totalCheckIns, MAX(checked_in_at) AS lastCheckIn
          FROM attendance_check_ins
          WHERE organization_id = ? AND member_id = ?`, [organizationId, m.id]);
        const attRow = attRes.rows[0] || {};
        results.push({
          name: `${m.firstName} ${m.lastName}`,
          status: m.status,
          totalCheckIns: Number(attRow.totalCheckIns || 0),
          lastCheckIn: attRow.lastCheckIn ? new Date(attRow.lastCheckIn).toISOString().split("T")[0] : "Never",
        });
      }

      return { members: results };
    }

    default:
      throw new Error(`Unsupported tool: ${toolName}`);
  }
}

const AGENT_TOOL_ALLOWLIST = Object.freeze([...READ_ONLY_TOOLS]);

module.exports = {
  READ_ONLY_TOOLS,
  AGENT_TOOL_ALLOWLIST,
  executeGymFlowTool,
};
