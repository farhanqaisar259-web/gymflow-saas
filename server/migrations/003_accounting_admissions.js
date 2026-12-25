const statements = [
  `CREATE TABLE IF NOT EXISTS accounting_ledgers (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii NULL,
    code VARCHAR(40) CHARACTER SET ascii NOT NULL,
    name VARCHAR(180) NOT NULL,
    ledger_type VARCHAR(30) CHARACTER SET ascii NOT NULL,
    system_key VARCHAR(60) CHARACTER SET ascii NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT accounting_ledgers_org_code_uq UNIQUE (organization_id, code),
    CONSTRAINT accounting_ledgers_org_member_uq UNIQUE (organization_id, member_id),
    CONSTRAINT accounting_ledgers_org_system_uq UNIQUE (organization_id, system_key),
    CONSTRAINT accounting_ledgers_org_id_uq UNIQUE (organization_id, id),
    CONSTRAINT accounting_ledgers_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT accounting_ledgers_member_fk FOREIGN KEY (organization_id, member_id) REFERENCES gym_members(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_ledgers_type_chk CHECK (ledger_type IN ('customer_receivable','revenue','cash','bank','expense','liability','equity','other')),
    CONSTRAINT accounting_ledgers_status_chk CHECK (status IN ('active','inactive')),
    CONSTRAINT accounting_ledgers_customer_chk CHECK ((ledger_type = 'customer_receivable' AND member_id IS NOT NULL) OR (ledger_type <> 'customer_receivable' AND member_id IS NULL)),
    INDEX accounting_ledgers_org_type_status_idx (organization_id, ledger_type, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS accounting_voucher_sequences (
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    voucher_type CHAR(2) CHARACTER SET ascii NOT NULL,
    next_number BIGINT UNSIGNED NOT NULL DEFAULT 1,
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (organization_id, voucher_type),
    CONSTRAINT accounting_voucher_sequences_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT accounting_voucher_sequences_type_chk CHECK (voucher_type IN ('JV','RV','TV','PV'))
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS accounting_transactions (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    transaction_date DATE NOT NULL,
    description VARCHAR(500) NOT NULL,
    transaction_type VARCHAR(40) CHARACTER SET ascii NOT NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'posted',
    source_type VARCHAR(50) CHARACTER SET ascii NOT NULL,
    source_id CHAR(36) CHARACTER SET ascii NOT NULL,
    idempotency_key VARCHAR(100) CHARACTER SET ascii NOT NULL,
    reversal_of_transaction_id CHAR(36) CHARACTER SET ascii NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    posted_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT accounting_transactions_org_source_uq UNIQUE (organization_id, source_type, source_id),
    CONSTRAINT accounting_transactions_org_idempotency_uq UNIQUE (organization_id, idempotency_key),
    CONSTRAINT accounting_transactions_org_id_uq UNIQUE (organization_id, id),
    CONSTRAINT accounting_transactions_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT accounting_transactions_reversal_fk FOREIGN KEY (organization_id, reversal_of_transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_transactions_creator_fk FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT accounting_transactions_status_chk CHECK (status IN ('posted','reversed')),
    INDEX accounting_transactions_org_date_idx (organization_id, transaction_date, created_at),
    INDEX accounting_transactions_reversal_idx (reversal_of_transaction_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS accounting_vouchers (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    transaction_id CHAR(36) CHARACTER SET ascii NOT NULL,
    voucher_type CHAR(2) CHARACTER SET ascii NOT NULL,
    voucher_number VARCHAR(30) CHARACTER SET ascii NOT NULL,
    voucher_date DATE NOT NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'posted',
    reference_number VARCHAR(100) NULL,
    notes VARCHAR(1000) NULL,
    reversal_of_voucher_id CHAR(36) CHARACTER SET ascii NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT accounting_vouchers_org_number_uq UNIQUE (organization_id, voucher_number),
    CONSTRAINT accounting_vouchers_transaction_uq UNIQUE (transaction_id),
    CONSTRAINT accounting_vouchers_org_id_uq UNIQUE (organization_id, id),
    CONSTRAINT accounting_vouchers_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT accounting_vouchers_transaction_fk FOREIGN KEY (organization_id, transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_vouchers_reversal_fk FOREIGN KEY (organization_id, reversal_of_voucher_id) REFERENCES accounting_vouchers(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_vouchers_type_chk CHECK (voucher_type IN ('JV','RV','TV','PV')),
    CONSTRAINT accounting_vouchers_status_chk CHECK (status IN ('posted','reversed','cancelled')),
    INDEX accounting_vouchers_org_date_type_idx (organization_id, voucher_date, voucher_type)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS accounting_transaction_entries (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    transaction_id CHAR(36) CHARACTER SET ascii NOT NULL,
    ledger_id CHAR(36) CHARACTER SET ascii NOT NULL,
    line_number SMALLINT UNSIGNED NOT NULL,
    description VARCHAR(500) NULL,
    debit_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    credit_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT accounting_entries_transaction_line_uq UNIQUE (transaction_id, line_number),
    CONSTRAINT accounting_entries_transaction_fk FOREIGN KEY (organization_id, transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_entries_ledger_fk FOREIGN KEY (organization_id, ledger_id) REFERENCES accounting_ledgers(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_entries_side_chk CHECK ((debit_amount > 0 AND credit_amount = 0) OR (credit_amount > 0 AND debit_amount = 0)),
    INDEX accounting_entries_org_ledger_idx (organization_id, ledger_id, transaction_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS admissions (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii NOT NULL,
    plan_id CHAR(36) CHARACTER SET ascii NOT NULL,
    subscription_id CHAR(36) CHARACTER SET ascii NOT NULL,
    admission_date DATE NOT NULL,
    start_on DATE NOT NULL,
    end_on DATE NOT NULL,
    currency_code CHAR(3) CHARACTER SET ascii NOT NULL,
    gross_amount DECIMAL(14,2) NOT NULL,
    discount_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    additional_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    net_amount DECIMAL(14,2) NOT NULL,
    paid_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'active',
    idempotency_key VARCHAR(100) CHARACTER SET ascii NOT NULL,
    charge_transaction_id CHAR(36) CHARACTER SET ascii NOT NULL,
    initial_receipt_transaction_id CHAR(36) CHARACTER SET ascii NULL,
    charge_reversal_transaction_id CHAR(36) CHARACTER SET ascii NULL,
    receipt_reversal_transaction_id CHAR(36) CHARACTER SET ascii NULL,
    notes VARCHAR(1000) NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    cancelled_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    cancelled_at TIMESTAMP(3) NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT admissions_org_idempotency_uq UNIQUE (organization_id, idempotency_key),
    CONSTRAINT admissions_subscription_uq UNIQUE (subscription_id),
    CONSTRAINT admissions_org_id_uq UNIQUE (organization_id, id),
    CONSTRAINT admissions_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT admissions_member_fk FOREIGN KEY (organization_id, member_id) REFERENCES gym_members(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT admissions_plan_fk FOREIGN KEY (organization_id, plan_id) REFERENCES membership_plans(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT admissions_subscription_fk FOREIGN KEY (organization_id, member_id, subscription_id) REFERENCES member_subscriptions(organization_id, member_id, id) ON DELETE RESTRICT,
    CONSTRAINT admissions_charge_fk FOREIGN KEY (organization_id, charge_transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT admissions_receipt_fk FOREIGN KEY (organization_id, initial_receipt_transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT admissions_charge_reversal_fk FOREIGN KEY (organization_id, charge_reversal_transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT admissions_receipt_reversal_fk FOREIGN KEY (organization_id, receipt_reversal_transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT admissions_creator_fk FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT admissions_canceller_fk FOREIGN KEY (cancelled_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT admissions_amounts_chk CHECK (gross_amount >= 0 AND discount_amount >= 0 AND additional_amount >= 0 AND net_amount >= 0 AND paid_amount >= 0 AND paid_amount <= net_amount),
    CONSTRAINT admissions_net_chk CHECK (net_amount = gross_amount - discount_amount + additional_amount),
    CONSTRAINT admissions_status_chk CHECK (status IN ('active','cancelled')),
    INDEX admissions_org_member_date_idx (organization_id, member_id, admission_date),
    INDEX admissions_org_date_status_idx (organization_id, admission_date, status)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS accounting_payments (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    member_id CHAR(36) CHARACTER SET ascii NOT NULL,
    payment_ledger_id CHAR(36) CHARACTER SET ascii NOT NULL,
    receipt_transaction_id CHAR(36) CHARACTER SET ascii NOT NULL,
    payment_date DATE NOT NULL,
    amount DECIMAL(14,2) NOT NULL,
    payment_mode VARCHAR(20) CHARACTER SET ascii NOT NULL,
    reference_number VARCHAR(100) NULL,
    notes VARCHAR(1000) NULL,
    status VARCHAR(20) CHARACTER SET ascii NOT NULL DEFAULT 'posted',
    idempotency_key VARCHAR(100) CHARACTER SET ascii NOT NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT accounting_payments_org_idempotency_uq UNIQUE (organization_id, idempotency_key),
    CONSTRAINT accounting_payments_receipt_uq UNIQUE (receipt_transaction_id),
    CONSTRAINT accounting_payments_org_id_uq UNIQUE (organization_id, id),
    CONSTRAINT accounting_payments_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT accounting_payments_member_fk FOREIGN KEY (organization_id, member_id) REFERENCES gym_members(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_payments_ledger_fk FOREIGN KEY (organization_id, payment_ledger_id) REFERENCES accounting_ledgers(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_payments_transaction_fk FOREIGN KEY (organization_id, receipt_transaction_id) REFERENCES accounting_transactions(organization_id, id) ON DELETE RESTRICT,
    CONSTRAINT accounting_payments_creator_fk FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT accounting_payments_amount_chk CHECK (amount > 0),
    CONSTRAINT accounting_payments_mode_chk CHECK (payment_mode IN ('cash','bank')),
    CONSTRAINT accounting_payments_status_chk CHECK (status IN ('posted','reversed')),
    INDEX accounting_payments_org_member_date_idx (organization_id, member_id, payment_date),
    INDEX accounting_payments_org_date_mode_idx (organization_id, payment_date, payment_mode)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const permissions = [
  ["admissions.view", "View admissions"], ["admissions.create", "Create admissions"],
  ["admissions.edit", "Edit admission drafts"], ["admissions.cancel", "Cancel and reverse admissions"],
  ["customers.ledger.view", "View customer ledgers and statements"],
  ["customers.payment.receive", "Receive customer payments"],
  ["vouchers.view", "View accounting vouchers"], ["vouchers.create", "Create vouchers through approved workflows"],
  ["vouchers.cancel", "Cancel eligible vouchers"], ["vouchers.reverse", "Reverse posted vouchers"],
  ["accounting.ledger.view", "View accounting ledgers"],
  ["accounting.transaction.view", "View accounting transactions"],
  ["accounting.transaction.create", "Create accounting ledgers and transactions"],
  ["accounting.reports.view", "View accounting reports"],
  ["accounting.reports.export", "Export accounting reports"],
];

async function up(client) {
  for (const statement of statements) await client.query(statement);
  for (const [key, description] of permissions) {
    await client.query("INSERT IGNORE INTO permissions (`key`, description) VALUES (?, ?)", [key, description]);
  }
  await client.query(`INSERT IGNORE INTO role_permissions (role_id, permission_id)
    SELECT roles.id, permissions.id FROM roles CROSS JOIN permissions
    WHERE roles.key = 'admin' AND roles.is_system = TRUE
      AND permissions.key IN (${permissions.map(() => "?").join(",")})`, permissions.map(([key]) => key));
  await client.query(`INSERT IGNORE INTO accounting_ledgers
    (id, organization_id, code, name, ledger_type, system_key, is_system)
    SELECT UUID(), id, 'REV-MEMBERSHIP', 'Membership Revenue', 'revenue', 'membership_revenue', TRUE
    FROM organizations`);
  await client.query(`INSERT IGNORE INTO accounting_ledgers
    (id, organization_id, code, name, ledger_type, system_key, is_system)
    SELECT UUID(), id, 'CASH-MAIN', 'Main Cash', 'cash', 'main_cash', TRUE
    FROM organizations`);
}

async function down(client) {
  await client.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const table of ["accounting_payments", "admissions", "accounting_transaction_entries",
    "accounting_vouchers", "accounting_transactions", "accounting_voucher_sequences", "accounting_ledgers"]) {
    await client.query(`DROP TABLE IF EXISTS \`${table}\``);
  }
  await client.query("SET FOREIGN_KEY_CHECKS = 1");
  await client.query(`DELETE FROM permissions WHERE \`key\` IN (${permissions.map(() => "?").join(",")})`,
    permissions.map(([key]) => key));
}

module.exports = { up, down, statements, permissions };
