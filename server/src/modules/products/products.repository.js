const pool = require("../../db/pool");
const sortColumns = { id: "id", name: "name", price: "price", created_at: "created_at" };

async function list({ organizationId, page, pageSize, search, sort, order }, db = pool) {
  const pattern = `%${search}%`;
  const where = `organization_id = ? AND (? = '' OR name LIKE ? OR COALESCE(description, '') LIKE ?)`;
  const values = [organizationId, search, pattern, pattern];
  const [items, count] = await Promise.all([
    db.query(`SELECT id, sku, name, description, category, item_type AS itemType, unit, barcode, price, purchase_cost, reorder_level, status, created_at FROM products WHERE ${where}
      ORDER BY ${sortColumns[sort]} ${order === "desc" ? "DESC" : "ASC"}, id ASC LIMIT ? OFFSET ?`,
      [...values, pageSize, (page - 1) * pageSize]),
    db.query(`SELECT COUNT(*) AS total FROM products WHERE ${where}`, values),
  ]);
  return { items: items.rows, total: Number(count.rows[0].total) };
}

async function find(organizationId, id, db = pool) {
  const result = await db.query(`SELECT id, sku, name, description, category, item_type AS itemType, unit, barcode, price, purchase_cost, reorder_level, status, created_at
    FROM products WHERE organization_id = ? AND id = ?`, [organizationId, id]);
  return result.rows[0] || null;
}

async function create(organizationId, product, db = pool) {
  const result = await db.query(`INSERT INTO products (organization_id, name, description, price, sku, category, item_type, unit, barcode, purchase_cost, reorder_level)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [organizationId, product.name, product.description, product.price, product.sku, product.category, product.itemType || "product", product.unit, product.barcode, product.purchaseCost, product.reorderLevel]);
  return find(organizationId, result.insertId, db);
}

async function update(organizationId, id, product, db = pool) {
  const result = await db.query(`UPDATE products SET name = ?, description = ?, price = ?, sku=?, category=?, item_type=?, unit=?, barcode=?, purchase_cost=?, reorder_level=?
    WHERE organization_id = ? AND id = ?`,
    [product.name, product.description, product.price, product.sku, product.category, product.itemType || "product", product.unit, product.barcode, product.purchaseCost, product.reorderLevel, organizationId, id]);
  return result.rowCount ? find(organizationId, id, db) : null;
}

async function remove(organizationId, id, db = pool) {
  const product = await find(organizationId, id, db);
  if (!product) return null;
  await db.query("DELETE FROM products WHERE organization_id = ? AND id = ?", [organizationId, id]);
  return product;
}

module.exports = { list, create, update, remove };
