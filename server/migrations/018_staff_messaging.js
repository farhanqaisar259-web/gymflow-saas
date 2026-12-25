async function up(db) {
  await db.query(`CREATE TABLE staff_message_threads (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    subject VARCHAR(160) NOT NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE(organization_id,id),
    FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    FOREIGN KEY(organization_id,created_by_user_id) REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
    INDEX staff_threads_org_updated_idx(organization_id,updated_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE staff_message_participants (
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    thread_id CHAR(36) CHARACTER SET ascii NOT NULL,
    user_id CHAR(36) CHARACTER SET ascii NOT NULL,
    joined_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    last_read_at TIMESTAMP(3) NULL,
    PRIMARY KEY(organization_id,thread_id,user_id),
    FOREIGN KEY(organization_id,thread_id) REFERENCES staff_message_threads(organization_id,id) ON DELETE CASCADE,
    FOREIGN KEY(organization_id,user_id) REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
    INDEX staff_participants_user_idx(organization_id,user_id,thread_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE staff_messages (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    thread_id CHAR(36) CHARACTER SET ascii NOT NULL,
    sender_user_id CHAR(36) CHARACTER SET ascii NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(organization_id,id),
    FOREIGN KEY(organization_id,thread_id) REFERENCES staff_message_threads(organization_id,id) ON DELETE CASCADE,
    FOREIGN KEY(organization_id,sender_user_id) REFERENCES organization_memberships(organization_id,user_id) ON DELETE RESTRICT,
    CHECK(CHAR_LENGTH(body) BETWEEN 1 AND 4000),
    INDEX staff_messages_thread_created_idx(organization_id,thread_id,created_at,id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function down() {
  throw new Error("Staff messages are communication records and require supervised retention-aware rollback.");
}

module.exports = { up, down };
