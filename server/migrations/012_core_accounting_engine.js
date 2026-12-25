const permissions = [
  ["accounting.accounts.manage", "Manage the chart of accounts"],
  ["accounting.vouchers.manage", "Create and edit draft vouchers"],
  ["accounting.vouchers.post", "Post balanced vouchers"],
];

async function dropCheck(client, table, name) {
  try { await client.query(`ALTER TABLE \`${table}\` DROP CHECK \`${name}\``); return; } catch {}
  try { await client.query(`ALTER TABLE \`${table}\` DROP CONSTRAINT \`${name}\``); } catch {}
}

async function up(client) {
  await client.query(`ALTER TABLE accounting_ledgers
    ADD COLUMN account_category VARCHAR(20) CHARACTER SET ascii NULL AFTER ledger_type,
    ADD COLUMN parent_ledger_id CHAR(36) CHARACTER SET ascii NULL AFTER account_category,
    ADD COLUMN control_account_id CHAR(36) CHARACTER SET ascii NULL AFTER parent_ledger_id,
    ADD COLUMN is_postable BOOLEAN NOT NULL DEFAULT TRUE AFTER control_account_id,
    ADD COLUMN is_control_account BOOLEAN NOT NULL DEFAULT FALSE AFTER is_postable,
    ADD CONSTRAINT accounting_ledgers_parent_fk FOREIGN KEY (organization_id,parent_ledger_id)
      REFERENCES accounting_ledgers(organization_id,id) ON DELETE RESTRICT,
    ADD CONSTRAINT accounting_ledgers_control_fk FOREIGN KEY (organization_id,control_account_id)
      REFERENCES accounting_ledgers(organization_id,id) ON DELETE RESTRICT,
    ADD INDEX accounting_ledgers_org_parent_idx (organization_id,parent_ledger_id),
    ADD INDEX accounting_ledgers_org_control_idx (organization_id,control_account_id)`);
  await client.query(`UPDATE accounting_ledgers SET account_category=CASE
    WHEN ledger_type IN ('customer_receivable','cash','bank') THEN 'asset'
    WHEN ledger_type IN ('vendor_payable','employee_payable','liability') THEN 'liability'
    WHEN ledger_type='equity' THEN 'equity' WHEN ledger_type='revenue' THEN 'income'
    WHEN ledger_type='expense' THEN 'expense' ELSE 'asset' END`);
  await client.query(`ALTER TABLE accounting_ledgers MODIFY account_category
    VARCHAR(20) CHARACTER SET ascii NOT NULL`);
  await client.query(`ALTER TABLE accounting_ledgers ADD CONSTRAINT accounting_ledgers_category_chk
    CHECK (account_category IN ('asset','liability','equity','income','expense'))`);
  await client.query(`INSERT IGNORE INTO accounting_ledgers
    (id,organization_id,code,name,ledger_type,account_category,system_key,is_system,is_control_account)
    SELECT UUID(),id,'AR-CONTROL','Accounts Receivable','other','asset','accounts_receivable',TRUE,TRUE FROM organizations`);
  await client.query(`INSERT IGNORE INTO accounting_ledgers
    (id,organization_id,code,name,ledger_type,account_category,system_key,is_system,is_control_account)
    SELECT UUID(),id,'AP-CONTROL','Accounts Payable','liability','liability','accounts_payable',TRUE,TRUE FROM organizations`);
  await client.query(`INSERT IGNORE INTO accounting_ledgers
    (id,organization_id,code,name,ledger_type,account_category,system_key,is_system,is_control_account)
    SELECT UUID(),id,'EMP-PAY-CONTROL','Employee Payables','liability','liability','employee_payables',TRUE,TRUE FROM organizations`);
  await client.query(`UPDATE accounting_ledgers party JOIN accounting_ledgers control
    ON control.organization_id=party.organization_id AND control.system_key=CASE party.ledger_type
      WHEN 'customer_receivable' THEN 'accounts_receivable'
      WHEN 'vendor_payable' THEN 'accounts_payable' WHEN 'employee_payable' THEN 'employee_payables' END
    SET party.control_account_id=control.id
    WHERE party.ledger_type IN ('customer_receivable','vendor_payable','employee_payable')`);
  await client.query(`ALTER TABLE accounting_ledgers ADD CONSTRAINT accounting_ledgers_shape_chk CHECK (
    (ledger_type IN ('customer_receivable','vendor_payable','employee_payable') AND control_account_id IS NOT NULL)
    OR (ledger_type NOT IN ('customer_receivable','vendor_payable','employee_payable') AND control_account_id IS NULL))`);

  for (const table of ["accounting_voucher_sequences", "accounting_vouchers"]) {
    await dropCheck(client, table, `${table}_type_chk`);
    await client.query(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_type_chk
      CHECK (voucher_type IN ('JV','RV','PV','CV','TV'))`);
  }

  await client.query(`CREATE TABLE accounting_voucher_drafts (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    voucher_type CHAR(2) CHARACTER SET ascii NOT NULL,
    voucher_date DATE NOT NULL,
    reference_number VARCHAR(100) NULL,
    description VARCHAR(500) NOT NULL,
    notes VARCHAR(1000) NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    posted_transaction_id CHAR(36) CHARACTER SET ascii NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT accounting_drafts_org_id_uq UNIQUE (organization_id,id),
    CONSTRAINT accounting_drafts_org_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE RESTRICT,
    CONSTRAINT accounting_drafts_creator_fk FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
    CONSTRAINT accounting_drafts_posted_fk FOREIGN KEY (organization_id,posted_transaction_id)
      REFERENCES accounting_transactions(organization_id,id) ON DELETE RESTRICT,
    CONSTRAINT accounting_drafts_type_chk CHECK (voucher_type IN ('JV','RV','PV','CV')),
    INDEX accounting_drafts_org_date_idx (organization_id,voucher_date,created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await client.query(`CREATE TABLE accounting_voucher_draft_lines (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    draft_id CHAR(36) CHARACTER SET ascii NOT NULL,
    ledger_id CHAR(36) CHARACTER SET ascii NOT NULL,
    line_number SMALLINT UNSIGNED NOT NULL,
    description VARCHAR(500) NULL,
    debit_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    credit_amount DECIMAL(14,2) NOT NULL DEFAULT 0,
    CONSTRAINT accounting_draft_lines_uq UNIQUE (draft_id,line_number),
    CONSTRAINT accounting_draft_lines_draft_fk FOREIGN KEY (organization_id,draft_id)
      REFERENCES accounting_voucher_drafts(organization_id,id) ON DELETE CASCADE,
    CONSTRAINT accounting_draft_lines_ledger_fk FOREIGN KEY (organization_id,ledger_id)
      REFERENCES accounting_ledgers(organization_id,id) ON DELETE RESTRICT,
    CONSTRAINT accounting_draft_lines_side_chk CHECK ((debit_amount>0 AND credit_amount=0) OR (credit_amount>0 AND debit_amount=0)),
    INDEX accounting_draft_lines_org_ledger_idx (organization_id,ledger_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  for (const [key, description] of permissions) {
    await client.query("INSERT IGNORE INTO permissions (`key`,description) VALUES (?,?)", [key, description]);
  }
  await client.query(`INSERT IGNORE INTO role_permissions (role_id,permission_id)
    SELECT r.id,p.id FROM roles r CROSS JOIN permissions p WHERE r.key='admin' AND r.is_system=TRUE
      AND p.key IN (${permissions.map(() => "?").join(",")})`, permissions.map(([key]) => key));
}

async function down(client) {
  const posted = await client.query("SELECT COUNT(*) AS count FROM accounting_voucher_drafts WHERE posted_transaction_id IS NOT NULL");
  if (Number(posted.rows[0].count)) throw new Error("Cannot roll back accounting engine while posted draft history exists.");
  await client.query("DROP TABLE accounting_voucher_draft_lines");
  await client.query("DROP TABLE accounting_voucher_drafts");
  await dropCheck(client, "accounting_ledgers", "accounting_ledgers_shape_chk");
  await dropCheck(client, "accounting_ledgers", "accounting_ledgers_category_chk");
  await client.query("UPDATE accounting_ledgers SET control_account_id=NULL WHERE control_account_id IS NOT NULL");
  await client.query("DELETE FROM accounting_ledgers WHERE system_key IN ('accounts_receivable','accounts_payable','employee_payables')");
  await client.query(`ALTER TABLE accounting_ledgers DROP FOREIGN KEY accounting_ledgers_parent_fk,
    DROP FOREIGN KEY accounting_ledgers_control_fk, DROP INDEX accounting_ledgers_org_parent_idx,
    DROP INDEX accounting_ledgers_org_control_idx, DROP COLUMN is_control_account,
    DROP COLUMN is_postable, DROP COLUMN control_account_id, DROP COLUMN parent_ledger_id,
    DROP COLUMN account_category`);
  for (const table of ["accounting_voucher_sequences", "accounting_vouchers"]) {
    await dropCheck(client, table, `${table}_type_chk`);
    await client.query(`ALTER TABLE ${table} ADD CONSTRAINT ${table}_type_chk
      CHECK (voucher_type IN ('JV','RV','TV','PV'))`);
  }
  await client.query(`DELETE FROM permissions WHERE \`key\` IN (${permissions.map(() => "?").join(",")})`, permissions.map(([key]) => key));
}

module.exports = { up, down, permissions };
