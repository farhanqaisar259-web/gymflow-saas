async function up(db) {
  await db.query(`CREATE TABLE IF NOT EXISTS organization_saas_billing (
    organization_id INT UNSIGNED PRIMARY KEY,
    plan_id VARCHAR(20) CHARACTER SET ascii NOT NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL,
    trial_ends_at TIMESTAMP(3) NULL,
    pending_plan_id VARCHAR(20) CHARACTER SET ascii NULL,
    checkout_reference CHAR(36) CHARACTER SET ascii NULL,
    provider_subscription_id VARCHAR(120) CHARACTER SET ascii NULL,
    current_period_end TIMESTAMP(3) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE(checkout_reference),
    UNIQUE(provider_subscription_id),
    FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CHECK(plan_id IN ('starter','pro','enterprise')),
    CHECK(pending_plan_id IS NULL OR pending_plan_id IN ('starter','pro','enterprise')),
    CHECK(status IN ('trial','active','past_due','cancelled','expired'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`INSERT IGNORE INTO organization_saas_billing (organization_id, plan_id, status)
    SELECT id, 'pro', 'active' FROM organizations`);
  await db.query(`CREATE TABLE IF NOT EXISTS saas_billing_checkouts (
    reference CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id INT UNSIGNED NOT NULL,
    plan_id VARCHAR(20) CHARACTER SET ascii NOT NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'pending',
    provider_subscription_id VARCHAR(120) CHARACTER SET ascii NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    UNIQUE(provider_subscription_id),
    FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CHECK(plan_id IN ('starter','pro','enterprise')),
    CHECK(status IN ('pending','active','failed','cancelled')),
    INDEX saas_billing_checkouts_org_created_idx (organization_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE IF NOT EXISTS saas_payment_webhook_events (
    event_id VARCHAR(160) CHARACTER SET ascii PRIMARY KEY,
    event_type VARCHAR(100) CHARACTER SET ascii NOT NULL,
    payload_json LONGTEXT NOT NULL,
    processed_at TIMESTAMP(3) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX saas_payment_events_unprocessed_idx (processed_at, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE IF NOT EXISTS saas_signup_rate_limits (
    ip_hash CHAR(64) CHARACTER SET ascii PRIMARY KEY,
    window_started_at TIMESTAMP(3) NOT NULL,
    attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    INDEX saas_signup_rate_limits_window_idx (window_started_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE IF NOT EXISTS saas_invoices (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    organization_id INT UNSIGNED NOT NULL,
    invoice_number VARCHAR(40) CHARACTER SET ascii NOT NULL,
    plan_id VARCHAR(20) CHARACTER SET ascii NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    currency CHAR(3) CHARACTER SET ascii NOT NULL DEFAULT 'USD',
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'paid',
    provider_ref VARCHAR(120) CHARACTER SET ascii NULL,
    period_start TIMESTAMP(3) NOT NULL,
    period_end TIMESTAMP(3) NOT NULL,
    paid_at TIMESTAMP(3) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY saas_invoices_number_uq (invoice_number),
    INDEX saas_invoices_org_idx (organization_id, created_at),
    FOREIGN KEY(organization_id) REFERENCES organizations(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
}

async function down() {
  throw new Error("SaaS billing history cannot be removed without a supervised financial-data export and rollback.");
}

module.exports = { up, down };
