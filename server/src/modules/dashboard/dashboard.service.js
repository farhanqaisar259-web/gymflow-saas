const repository = require("./dashboard.repository");

function mapActivity(row) {
  return {
    id: row.id,
    eventType: row.event_type,
    actorName: row.actor_name,
    targetName: row.target_name,
    createdAt: row.created_at,
  };
}

async function getDashboard({ organization, permissions }) {
  const canReadUsers = permissions.includes("users.read");
  const canReadProducts = permissions.includes("products.read");
  const canReadMembers = permissions.includes("members.read");
  const canReadSubscriptions = permissions.includes("subscriptions.read");
  const canReadAttendance = permissions.includes("attendance.read");
  const [users, products, members, subscriptions, attendance, activity] = await Promise.all([
    canReadUsers ? repository.getUserSummary(organization.id) : null,
    canReadProducts ? repository.getProductSummary(organization.id) : null,
    canReadMembers ? repository.getMemberSummary(organization.id) : null,
    canReadSubscriptions ? repository.getSubscriptionSummary(organization.id) : null,
    canReadAttendance ? repository.getAttendanceSummary(organization.id) : null,
    canReadUsers ? repository.getRecentActivity(organization.id) : null,
  ]);

  return {
    organization: { id: organization.id, name: organization.name },
    users: users && {
      total: users.total,
      active: users.active,
      suspended: users.suspended,
    },
    products: products && {
      total: products.total,
      recent: products.recent.map((product) => ({
        id: product.id,
        name: product.name,
        price: product.price,
        createdAt: product.created_at,
      })),
    },
    members: members && {
      total: members.total,
      active: members.active,
      inactive: members.inactive,
      archived: members.archived,
    },
    subscriptions: subscriptions && {
      active: subscriptions.active,
      upcoming: subscriptions.upcoming,
    },
    attendance: attendance && { today: attendance.today },
    recentActivity: activity?.map(mapActivity) ?? null,
  };
}

module.exports = { getDashboard };
