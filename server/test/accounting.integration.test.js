const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const { createApp } = require("../src/app");
const { hashPassword } = require("../src/modules/auth/password");

const enabled = require("./helpers/test-database").databaseTestsEnabled();
const password = "Accounting integration 123!";
const today = new Date().toISOString().slice(0, 10);
after(async () => pool.end());

function cookies(response) {
  const values = response.headers.getSetCookie?.() || [response.headers.get("set-cookie")].filter(Boolean);
  const jar = values.map((value) => value.split(";", 1)[0]).join("; ");
  const csrf = /(?:^|; )gym_csrf=([^;]+)/.exec(jar)?.[1];
  return { jar, csrf: csrf && decodeURIComponent(csrf) };
}

test("admission, vouchers, receipts, ledger, reversal, concurrency, security and audit", { skip: !enabled }, async () => {
  const suffix = randomUUID().slice(0, 8);
  const ids = { organization: randomUUID(), otherOrganization: randomUUID(), admin: randomUUID(),
    membership: randomUUID(), adminRole: randomUUID(), otherRole: randomUUID(), plan: randomUUID(),
    revenue: randomUUID(), cash: randomUUID(), bank: randomUUID(), otherCash: randomUUID() };
  const members = Array.from({ length: 5 }, () => randomUUID());
  const server = createApp().listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  const request = (path, options = {}) => fetch(`${base}${path}`, options);
  const mutation = (headers, key, body = {}) => ({ method: "POST",
    headers: { ...headers, "Idempotency-Key": key }, body: JSON.stringify(body) });
  try {
    await pool.query("INSERT INTO organizations (id,name,slug) VALUES (?,?,?),(?,?,?)",
      [ids.organization, "Accounting Gym", `accounting-${suffix}`,
        ids.otherOrganization, "Other Accounting Gym", `accounting-other-${suffix}`]);
    await pool.query("INSERT INTO users (id,email,display_name) VALUES (?,?,?)",
      [ids.admin, `accounting-${suffix}@example.com`, "Accounting Admin"]);
    await pool.query("INSERT INTO user_credentials (user_id,password_hash) VALUES (?,?)",
      [ids.admin, await hashPassword(password)]);
    await pool.query("INSERT INTO organization_memberships (id,organization_id,user_id) VALUES (?,?,?)",
      [ids.membership, ids.organization, ids.admin]);
    await pool.query(`INSERT INTO roles (id,organization_id,\`key\`,name,is_system)
      VALUES (?,?,'admin','Admin',TRUE),(?,?,'other','Other',FALSE)`,
    [ids.adminRole, ids.organization, ids.otherRole, ids.otherOrganization]);
    await pool.query("INSERT INTO role_permissions (role_id,permission_id) SELECT ?,id FROM permissions",
      [ids.adminRole]);
    await pool.query("INSERT INTO membership_roles (organization_membership_id,role_id,organization_id) VALUES (?,?,?)",
      [ids.membership, ids.adminRole, ids.organization]);
    for (const [index, memberId] of members.entries()) {
      await pool.query(`INSERT INTO gym_members (id,organization_id,first_name,last_name,joined_on)
        VALUES (?,?,?,?,?)`, [memberId, ids.organization, `Customer${index + 1}`, "Accounting", today]);
    }
    await pool.query(`INSERT INTO membership_plans (id,organization_id,name,price_amount,currency_code,
      duration_days) VALUES (?,?,?,10000.00,'PKR',30)`, [ids.plan, ids.organization, `Plan ${suffix}`]);
    await pool.query(`INSERT INTO accounting_ledgers
      (id,organization_id,code,name,ledger_type,account_category,system_key,is_system) VALUES
      (?,?,'REV-MEMBERSHIP','Membership Revenue','revenue','income','membership_revenue',TRUE),
      (?,?,'CASH-MAIN','Main Cash','cash','asset','main_cash',TRUE),
      (?,?,'BANK-MAIN','Main Bank','bank','asset',NULL,FALSE),
      (?,?,'CASH-OTHER','Other Cash','cash','asset','main_cash',TRUE)`,
    [ids.revenue, ids.organization, ids.cash, ids.organization, ids.bank, ids.organization,
      ids.otherCash, ids.otherOrganization]);

    const login = await request("/auth/login", { method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `accounting-${suffix}@example.com`, password }) });
    assert.equal(login.status, 200);
    const session = cookies(login);
    const headers = { "Content-Type": "application/json", Cookie: session.jar,
      "X-CSRF-Token": session.csrf, "X-Organization-Id": ids.organization };
    const admissionBody = (memberId, paidAmount = "0", paymentLedgerId = null) => ({
      memberId, planId: ids.plan, startOn: today, admissionDate: today,
      discountAmount: "0", additionalAmount: "0", paidAmount, paymentLedgerId,
    });

    const noPaymentKey = `admit_${suffix}_none`;
    const noPaymentResponse = await request("/admissions",
      mutation(headers, noPaymentKey, admissionBody(members[0])));
    assert.equal(noPaymentResponse.status, 201);
    const noPayment = (await noPaymentResponse.json()).data;
    assert.match(noPayment.chargeVoucherNumber, /^JV-\d{6}$/);
    assert.equal(noPayment.receiptVoucherNumber, null);
    assert.equal(noPayment.outstanding, 10000);
    assert.equal((await request("/admissions",
      mutation(headers, noPaymentKey, admissionBody(members[0])))).status, 409);

    const partialResponse = await request("/admissions",
      mutation(headers, `admit_${suffix}_partial`, admissionBody(members[1], "4000", ids.cash)));
    assert.equal(partialResponse.status, 201);
    const partial = (await partialResponse.json()).data;
    assert.match(partial.receiptVoucherNumber, /^RV-\d{6}$/);
    assert.equal(partial.outstanding, 6000);

    const fullResponse = await request("/admissions",
      mutation(headers, `admit_${suffix}_full`, admissionBody(members[2], "10000", ids.bank)));
    assert.equal(fullResponse.status, 201);
    const full = (await fullResponse.json()).data;
    assert.equal(full.outstanding, 0);

    const ledgerAfterCharge = await request(`/accounting/members/${members[0]}/ledger`, { headers });
    let ledger = (await ledgerAfterCharge.json()).data;
    assert.equal(ledger.entries[0].debit, 10000);
    assert.equal(ledger.closingBalance, 10000);
    assert.equal(ledger.customer.name, "Customer1 Accounting");
    assert.equal(ledger.membership.planName, `Plan ${suffix}`);
    assert.equal((await request(`/accounting/members/${members[0]}/payments`,
      mutation(headers, `pay_${suffix}_wrong_ledger`, { amount: "1", paymentDate: today,
        paymentLedgerId: ids.otherCash }))).status, 422);
    const paymentOne = await request(`/accounting/members/${members[0]}/payments`,
      mutation(headers, `pay_${suffix}_one`, { amount: "4000", paymentDate: today,
        paymentLedgerId: ids.cash }));
    assert.equal(paymentOne.status, 201);
    assert.equal((await paymentOne.json()).data.outstanding, 6000);
    assert.equal((await request(`/accounting/members/${members[0]}/payments`,
      mutation(headers, `pay_${suffix}_one`, { amount: "4000", paymentDate: today,
        paymentLedgerId: ids.cash }))).status, 409);
    const paymentTwo = await request(`/accounting/members/${members[0]}/payments`,
      mutation(headers, `pay_${suffix}_two`, { amount: "6000", paymentDate: today,
        paymentLedgerId: ids.cash }));
    assert.equal(paymentTwo.status, 201);
    assert.equal((await paymentTwo.json()).data.outstanding, 0);
    ledger = (await (await request(`/accounting/members/${members[0]}/ledger`, { headers })).json()).data;
    assert.equal(ledger.entries.reduce((sum, entry) => sum + entry.debit, 0), 10000);
    assert.equal(ledger.entries.reduce((sum, entry) => sum + entry.credit, 0), 10000);
    assert.equal(ledger.closingBalance, 0);
    assert.equal((await request(`/accounting/members/${members[0]}/payments`,
      mutation(headers, `pay_${suffix}_over`, { amount: "1", paymentDate: today,
        paymentLedgerId: ids.cash }))).status, 409);

    const invalidMember = members[4];
    assert.equal((await request("/admissions", mutation(headers, `admit_${suffix}_rollback`,
      admissionBody(invalidMember, "1000", ids.revenue)))).status, 422);
    assert.equal(Number((await pool.query("SELECT COUNT(*) AS count FROM admissions WHERE member_id=?",
      [invalidMember])).rows[0].count), 0);
    assert.equal(Number((await pool.query("SELECT COUNT(*) AS count FROM member_subscriptions WHERE member_id=?",
      [invalidMember])).rows[0].count), 0);
    assert.equal((await request("/admissions", mutation(headers, `admit_${suffix}_negative`, {
      ...admissionBody(invalidMember), discountAmount: "-1",
    }))).status, 422);

    const concurrentAdmission = await request("/admissions", mutation(headers,
      `admit_${suffix}_concurrent`, admissionBody(members[3])));
    assert.equal(concurrentAdmission.status, 201);
    const concurrent = await Promise.all([
      request(`/accounting/members/${members[3]}/payments`, mutation(headers, `pay_${suffix}_c1`,
        { amount: "10000", paymentDate: today, paymentLedgerId: ids.cash })),
      request(`/accounting/members/${members[3]}/payments`, mutation(headers, `pay_${suffix}_c2`,
        { amount: "10000", paymentDate: today, paymentLedgerId: ids.cash })),
    ]);
    assert.deepEqual(concurrent.map((response) => response.status).sort(), [201, 409]);

    const cancelResponse = await request(`/admissions/${partial.id}/cancel`,
      mutation(headers, `cancel_${suffix}_partial`, { reason: "Integration cancellation" }));
    assert.equal(cancelResponse.status, 200);
    assert.equal((await cancelResponse.json()).data.status, "cancelled");
    const cancelledLedger = (await (await request(`/accounting/members/${members[1]}/ledger`,
      { headers })).json()).data;
    assert.equal(cancelledLedger.closingBalance, 0);
    assert.equal(cancelledLedger.entries.length, 4);

    const admissionsRegister = await request("/admissions", { headers });
    assert.equal(admissionsRegister.status, 200);
    const cancelledAdmission = (await admissionsRegister.json()).data
      .find((item) => item.id === partial.id);
    assert.equal(Number(cancelledAdmission.customer_outstanding), 0);
    const dailyResponse = await request(`/accounting/reports/daily?startDate=${today}&endDate=${today}`,
      { headers });
    assert.equal(dailyResponse.status, 200);
    const daily = (await dailyResponse.json()).data[0];
    assert.equal(Number(daily.charges), 30000);
    assert.equal(Number(daily.receipts), 30000);
    assert.equal((await request(`/accounting/reports/summary?startDate=${today}&endDate=${today}`,
      { headers })).status, 200);
    assert.equal((await request("/accounting/reports/outstanding", { headers })).status, 200);

    const configuredLedger = await request("/accounting/ledgers", { method: "POST", headers,
      body: JSON.stringify({ code: `SAFE-${suffix}`, name: "Integration Clearing",
        ledgerType: "other" }) });
    assert.equal(configuredLedger.status, 201);
    const reversalResponse = await request(`/accounting/transactions/${full.receiptTransactionId}/reverse`,
      mutation(headers, `reverse_${suffix}_receipt`, { reason: "Integration correction",
        transactionDate: today }));
    assert.equal(reversalResponse.status, 201);

    const crossTenantHeaders = { ...headers, "X-Organization-Id": ids.otherOrganization };
    assert.equal((await request(`/accounting/members/${members[0]}/ledger`,
      { headers: crossTenantHeaders })).status, 403);
    await pool.query(`DELETE role_permissions FROM role_permissions JOIN permissions
      ON permissions.id=role_permissions.permission_id
      WHERE role_permissions.role_id=? AND permissions.key='admissions.create'`, [ids.adminRole]);
    assert.equal((await request("/admissions", mutation(headers, `admit_${suffix}_forbidden`,
      admissionBody(members[4])))).status, 403);

    const imbalances = await pool.query(`SELECT t.id, SUM(e.debit_amount) AS debit,
        SUM(e.credit_amount) AS credit FROM accounting_transactions t
      JOIN accounting_transaction_entries e ON e.transaction_id=t.id
      WHERE t.organization_id=? GROUP BY t.id HAVING debit <> credit`, [ids.organization]);
    assert.equal(imbalances.rowCount, 0);
    const duplicateVouchers = await pool.query(`SELECT voucher_number,COUNT(*) AS count
      FROM accounting_vouchers WHERE organization_id=? GROUP BY voucher_number HAVING count>1`,
    [ids.organization]);
    assert.equal(duplicateVouchers.rowCount, 0);
    const auditEvents = await pool.query("SELECT event_type FROM security_audit_logs WHERE organization_id=?",
      [ids.organization]);
    for (const event of ["admission.created", "admission.cancelled", "accounting.charge_posted",
      "accounting.receipt_posted", "accounting.payment_rejected",
      "accounting.transaction_reversed", "accounting.configuration_changed"]) {
      assert.ok(auditEvents.rows.some((row) => row.event_type === event), event);
    }
  } finally {
    await pool.query("DELETE FROM accounting_payments WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM admissions WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_transaction_entries WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_vouchers WHERE organization_id IN (?,?) AND reversal_of_voucher_id IS NOT NULL", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_vouchers WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_transactions WHERE organization_id IN (?,?) AND reversal_of_transaction_id IS NOT NULL", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_transactions WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_voucher_sequences WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_ledgers WHERE organization_id IN (?,?) AND control_account_id IS NOT NULL", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM accounting_ledgers WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM member_subscriptions WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM membership_plans WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM gym_members WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM employee_profiles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM retail_customer_profiles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM vendor_profiles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM people WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM security_audit_logs WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM user_sessions WHERE user_id=?", [ids.admin]);
    await pool.query("DELETE FROM organization_memberships WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM roles WHERE organization_id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await pool.query("DELETE FROM users WHERE id=?", [ids.admin]);
    await pool.query("DELETE FROM organizations WHERE id IN (?,?)", [ids.organization, ids.otherOrganization]);
    await new Promise((resolve) => { server.close(resolve); server.closeAllConnections?.(); });
  }
});
