const permissions = [
  ["inventory.transfer", "Transfer stock between locations"],
  ["purchasing.reverse", "Reverse receipts and supplier bills and post purchase returns"],
  ["hr.payroll.reverse", "Reverse approved payroll recognition and payments"],
];

async function up(db) {
  await db.query(`CREATE TABLE retail_returns (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    sale_id CHAR(36) CHARACTER SET ascii NOT NULL,
    return_number VARCHAR(40) NOT NULL,
    refund_total DECIMAL(14,2) NOT NULL,
    cost_total DECIMAL(14,2) NOT NULL,
    transaction_id CHAR(36) CHARACTER SET ascii NOT NULL,
    idempotency_key VARCHAR(100) CHARACTER SET ascii NOT NULL,
    reason VARCHAR(500) NOT NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(organization_id,id), UNIQUE(organization_id,return_number),
    UNIQUE(organization_id,idempotency_key),
    FOREIGN KEY(organization_id,sale_id) REFERENCES retail_sales(organization_id,id),
    FOREIGN KEY(organization_id,transaction_id) REFERENCES accounting_transactions(organization_id,id),
    FOREIGN KEY(created_by_user_id) REFERENCES users(id),
    CHECK(refund_total>0 AND cost_total>=0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE retail_return_lines (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    return_id CHAR(36) CHARACTER SET ascii NOT NULL,
    sale_line_id CHAR(36) CHARACTER SET ascii NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    quantity DECIMAL(14,3) NOT NULL,
    unit_price DECIMAL(14,2) NOT NULL,
    unit_cost DECIMAL(14,4) NOT NULL,
    line_total DECIMAL(14,2) NOT NULL,
    UNIQUE(return_id,sale_line_id),
    FOREIGN KEY(organization_id,return_id) REFERENCES retail_returns(organization_id,id),
    FOREIGN KEY(sale_line_id) REFERENCES retail_sale_lines(id),
    FOREIGN KEY(product_id) REFERENCES products(id), CHECK(quantity>0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE inventory_transfers (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    transfer_number VARCHAR(40) NOT NULL,
    from_location_id CHAR(36) CHARACTER SET ascii NOT NULL,
    to_location_id CHAR(36) CHARACTER SET ascii NOT NULL,
    idempotency_key VARCHAR(100) CHARACTER SET ascii NOT NULL,
    reason VARCHAR(500) NOT NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(organization_id,id), UNIQUE(organization_id,transfer_number),
    UNIQUE(organization_id,idempotency_key),
    FOREIGN KEY(organization_id,from_location_id) REFERENCES inventory_locations(organization_id,id),
    FOREIGN KEY(organization_id,to_location_id) REFERENCES inventory_locations(organization_id,id),
    FOREIGN KEY(created_by_user_id) REFERENCES users(id), CHECK(from_location_id<>to_location_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE inventory_transfer_lines (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    transfer_id CHAR(36) CHARACTER SET ascii NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    quantity DECIMAL(14,3) NOT NULL,
    unit_cost DECIMAL(14,4) NOT NULL,
    UNIQUE(transfer_id,product_id),
    FOREIGN KEY(organization_id,transfer_id) REFERENCES inventory_transfers(organization_id,id),
    FOREIGN KEY(product_id) REFERENCES products(id), CHECK(quantity>0 AND unit_cost>=0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE purchase_returns (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    receipt_id CHAR(36) CHARACTER SET ascii NOT NULL,
    return_number VARCHAR(40) NOT NULL,
    idempotency_key VARCHAR(100) CHARACTER SET ascii NOT NULL,
    reason VARCHAR(500) NOT NULL,
    created_by_user_id CHAR(36) CHARACTER SET ascii NULL,
    created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE(organization_id,id), UNIQUE(organization_id,return_number),
    UNIQUE(organization_id,idempotency_key),
    FOREIGN KEY(organization_id,receipt_id) REFERENCES goods_receipts(organization_id,id),
    FOREIGN KEY(created_by_user_id) REFERENCES users(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await db.query(`CREATE TABLE purchase_return_lines (
    id CHAR(36) CHARACTER SET ascii PRIMARY KEY,
    organization_id CHAR(36) CHARACTER SET ascii NOT NULL,
    return_id CHAR(36) CHARACTER SET ascii NOT NULL,
    product_id BIGINT UNSIGNED NOT NULL,
    quantity DECIMAL(14,3) NOT NULL,
    unit_cost DECIMAL(14,4) NOT NULL,
    UNIQUE(return_id,product_id),
    FOREIGN KEY(organization_id,return_id) REFERENCES purchase_returns(organization_id,id),
    FOREIGN KEY(product_id) REFERENCES products(id), CHECK(quantity>0 AND unit_cost>=0)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  for (const [key, description] of permissions) {
    await db.query("INSERT IGNORE INTO permissions(`key`,description) VALUES(?,?)", [key, description]);
  }
  await db.query(`INSERT IGNORE INTO role_permissions(role_id,permission_id)
    SELECT r.id,p.id FROM roles r JOIN permissions p ON p.key IN (${permissions.map(() => "?").join(",")})
    WHERE r.key='admin' AND r.is_system=TRUE`, permissions.map(([key]) => key));
}

async function down() {
  throw new Error("Migration 017 contains immutable return and transfer history and requires supervised archival rollback.");
}

module.exports = { up, down, permissions };
