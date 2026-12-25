# Inventory, purchasing and retail

Migration 014 extends the existing product catalog and adds organization-scoped locations, a stock-movement ledger, transactional balance cache, purchase orders, partial goods receipts, supplier bills/payments and retail sales. Quantities are never accepted as a directly editable balance. Opening stock and corrections use reasoned adjustments; receipts and sales create immutable movements.

Inventory costing uses perpetual weighted-average cost per product and location. A receipt recalculates average cost; a sale freezes that cost on each sale line. Negative stock is rejected while the balance row is locked. Purchase orders do not change stock and goods receipts do not create a payable. A supplier bill recognizes inventory and vendor payable; payments separately reduce the vendor payable. Retail sales atomically reduce stock and post cash/bank, revenue, cost of goods sold and inventory entries.

Before financial posting, configure `inventory_asset`, `cogs`, and `sales_revenue` mappings through `PUT /api/v1/commerce/account-mappings`. Mapping targets must be active, postable accounts. Cash/bank accounts are selected for each payment. The API fails safely when mappings are absent.

Primary routes are under `/api/v1/commerce`: items, locations, adjustments, orders, goods receipts, bills, vendor payments and sales. All routes require authentication, an active organization and their corresponding inventory, purchasing or retail permission. Financial and stock transitions use one database transaction and idempotency keys.

Current limitations: sales discounts, tax, purchase returns, sales returns/refunds, PO line editing, goods-receipt reversal and multiple bill allocation are not exposed. Those actions must not be represented as supported in operational UI.
