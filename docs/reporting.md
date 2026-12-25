# GymFlow reporting

Migration 016 adds reporting permissions and indexes for inventory movements, supplier bills and retail sales. Reports query the existing transactional tables; no reporting copy or cache is maintained.

Routes under `/api/v1/reports` provide `financial`, `hr`, `gym`, `commerce`, and `documents` reports. Operational reports require `reports.view`. Financial reports require `reports.financial`. Payroll and loan aggregates appear only with `reports.hr_sensitive`. CSV export requires `reports.export` and rechecks financial permission.

Date ranges are inclusive UTC business dates and limited to 366 days. Detail outputs are bounded. CSV output uses RFC-style quoting, begins with a UTF-8 BOM, neutralizes spreadsheet-formula prefixes, reuses report filters, and caps exports at 10,000 rows.

Financial reports use posted accounting entries as their source of truth. Trial balance excludes control accounts to avoid double counting their party subledgers. Profit and loss uses income and expense account categories. Cash/bank, customer receivable and vendor payable balances are derived at the selected cutoff. These are operational statements and are not represented as statutory or formally compliant financial statements.

Commerce valuation uses stored location-level quantity multiplied by perpetual weighted-average cost. Historical sale cost comes from immutable sale lines, so later receipts do not rewrite past gross margin. Gym collections are derived from customer-receivable accounting entries rather than subscription prices. Document reporting exposes metadata only.

Known limitations include no formal aging buckets, comparative financial periods, consolidated organizations, PDF export, scheduled reports, or statutory closing adjustments.
