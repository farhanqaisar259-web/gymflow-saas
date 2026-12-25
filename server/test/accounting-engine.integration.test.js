const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const pool = require("../src/db/pool");
const service = require("../src/modules/accounting/accounting.service");
const repository = require("../src/modules/accounting/accounting.repository");
const peopleRepository = require("../src/modules/people/people.repository");

const enabled = require("./helpers/test-database").databaseTestsEnabled();
after(async () => pool.end());

test("core accounting engine drafts, posting, controls, trial balance and reversal",
  { skip: !enabled }, async () => {
    const organizationId=randomUUID(), otherOrganizationId=randomUUID(), actorUserId=randomUUID();
    const suffix=randomUUID().slice(0,8);
    await pool.query("INSERT INTO organizations(id,name,slug) VALUES (?,?,?),(?,?,?)",
      [organizationId,"Engine Gym",`engine-${suffix}`,otherOrganizationId,"Other Gym",`other-${suffix}`]);
    await pool.query("INSERT INTO users(id,email,display_name) VALUES (?,?,?)",
      [actorUserId,`engine-${suffix}@example.com`,"Engine Tester"]);
    const cash=await repository.createLedger(organizationId,{code:"1000",name:"Cash",ledgerType:"cash",accountCategory:"asset"});
    const income=await repository.createLedger(organizationId,{code:"4000",name:"Income",ledgerType:"other",accountCategory:"income"});
    const expense=await repository.createLedger(organizationId,{code:"5000",name:"Expense",ledgerType:"expense",accountCategory:"expense"});
    const otherCash=await repository.createLedger(otherOrganizationId,{code:"1000",name:"Other Cash",ledgerType:"cash",accountCategory:"asset"});

    const personId=randomUUID();
    await pool.query(`INSERT INTO people(id,organization_id,first_name,last_name) VALUES (?,?,?,?)`,
      [personId,organizationId,"Party","Customer"]);
    const party=await peopleRepository.createLedgerForParty(organizationId,{personId,code:"CUST-TEST",
      name:"Party Customer",ledgerType:"customer_receivable"});
    assert.ok(party.control_account_id);
    const control=await repository.findLedger(organizationId,party.control_account_id);
    assert.equal(control.is_control_account,1);

    const unbalanced=await service.saveVoucherDraft({organizationId,actorUserId,data:{voucherType:"JV",
      transactionDate:"2026-10-10",description:"Unbalanced draft",entries:[
        {ledgerId:expense.id,debit:"10.00",credit:"0.00"},{ledgerId:cash.id,debit:"0.00",credit:"9.00"}]}});
    await assert.rejects(service.postVoucherDraft({organizationId,actorUserId,draftId:unbalanced.id,
      idempotencyKey:`unbalanced-${suffix}`}),
    (error)=>error.fields?.entries?.[0]==="Total debit must equal total credit.");
    assert.equal((await repository.findDraft(organizationId,unbalanced.id)).posted_transaction_id,null);

    const draft=await service.saveVoucherDraft({organizationId,actorUserId,data:{voucherType:"RV",
      transactionDate:"2026-10-10",description:"Cash income",entries:[
        {ledgerId:cash.id,debit:"125.50",credit:"0"},{ledgerId:income.id,debit:"0",credit:"125.50"}]}});
    const posted=await service.postVoucherDraft({organizationId,actorUserId,draftId:draft.id,
      idempotencyKey:`post-${suffix}`});
    assert.match(posted.voucherNumber,/^RV-/);
    await assert.rejects(service.postVoucherDraft({organizationId,actorUserId,draftId:draft.id,
      idempotencyKey:`post-again-${suffix}`}),/already been posted/);

    const statement=await service.getAccountStatement({organizationId,ledgerId:cash.id,filters:{}});
    assert.equal(statement.entries.length,1);
    const trial=await service.getTrialBalance({organizationId,startDate:"2026-10-01",endDate:"2026-10-31"});
    assert.equal(trial.totalDebits,125.5); assert.equal(trial.totalCredits,125.5); assert.equal(trial.balanced,true);

    await assert.rejects(service.saveVoucherDraft({organizationId,actorUserId,data:{voucherType:"JV",
      transactionDate:"2026-10-10",description:"Cross tenant",entries:[
        {ledgerId:cash.id,debit:"1",credit:"0"},{ledgerId:otherCash.id,debit:"0",credit:"1"}]}}),
    (error)=>Boolean(error.fields?.ledgerId));

    const reversed=await service.reverseTransaction({organizationId,transactionId:posted.transactionId,
      actorUserId,transactionDate:"2026-10-11",reason:"Test correction",idempotencyKey:`reverse-${suffix}`});
    assert.ok(reversed.transactionId);
    const zeroTrial=await service.getTrialBalance({organizationId,startDate:"2026-10-01",endDate:"2026-10-31"});
    assert.equal(zeroTrial.totalDebits,251); assert.equal(zeroTrial.totalCredits,251); assert.equal(zeroTrial.balanced,true);
    await assert.rejects(service.reverseTransaction({organizationId,transactionId:posted.transactionId,
      actorUserId,transactionDate:"2026-10-11",reason:"Again",idempotencyKey:`reverse2-${suffix}`}),/already been reversed/);
    await pool.query("DELETE FROM accounting_voucher_drafts WHERE organization_id IN (?,?)",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM accounting_transaction_entries WHERE organization_id IN (?,?)",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM accounting_vouchers WHERE organization_id=? AND reversal_of_voucher_id IS NOT NULL",[organizationId]);
    await pool.query("DELETE FROM accounting_vouchers WHERE organization_id IN (?,?)",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM accounting_transactions WHERE organization_id=? AND reversal_of_transaction_id IS NOT NULL",[organizationId]);
    await pool.query("DELETE FROM accounting_transactions WHERE organization_id IN (?,?)",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM accounting_voucher_sequences WHERE organization_id IN (?,?)",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM accounting_ledgers WHERE organization_id IN (?,?) AND control_account_id IS NOT NULL",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM accounting_ledgers WHERE organization_id IN (?,?)",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM people WHERE organization_id=?",[organizationId]);
    await pool.query("DELETE FROM security_audit_logs WHERE organization_id IN (?,?)",[organizationId,otherOrganizationId]);
    await pool.query("DELETE FROM users WHERE id=?",[actorUserId]);
    await pool.query("DELETE FROM organizations WHERE id IN (?,?)",[organizationId,otherOrganizationId]);
  });
