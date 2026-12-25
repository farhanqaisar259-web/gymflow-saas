import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { FormField, Input, Textarea } from "../../components/ui/FormField.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { downloadLedger, getCustomerLedger, listLedgerCustomers, listPaymentLedgers, receivePayment } from "./accounting.api.js";
import { validatePayment } from "./payment.validation.js";

const today = () => new Date().toISOString().slice(0, 10);
const money = (value) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR" }).format(value || 0);

function CustomerLedgersPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const [members, setMembers] = useState([]);
  const [memberId, setMemberId] = useState("");
  const [statement, setStatement] = useState(null);
  const [paymentLedgers, setPaymentLedgers] = useState([]);
  const [filters, setFilters] = useState({ startDate: "", endDate: "", voucherType: "", transactionType: "" });
  const [payment, setPayment] = useState({ amount: "", paymentDate: today(), paymentLedgerId: "", referenceNumber: "", notes: "" });
  const [fields, setFields] = useState({});
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingStatement, setLoadingStatement] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerPage, setCustomerPage] = useState(1);
  const [customerTotal, setCustomerTotal] = useState(0);
  const statementVersion = useRef(0);
  const submitGuard = useRef(false);
  const pendingPayment = useRef(null);
  const canReceive = hasPermission("customers.payment.receive");
  const loadStatement = useCallback(async (selected = memberId) => {
    const version = ++statementVersion.current;
    if (!activeOrganizationId || !selected) { setStatement(null); return; }
    setStatement(null); setLoadingStatement(true); setError("");
    try {
      const result = await getCustomerLedger(activeOrganizationId, selected, filters);
      if (version === statementVersion.current) setStatement(result.data);
    } catch (requestError) { if (version === statementVersion.current) setError(requestError.message); }
    finally { if (version === statementVersion.current) setLoadingStatement(false); }
  }, [activeOrganizationId, memberId, filters]);
  useEffect(() => {
    if (!activeOrganizationId) return;
    let active = true;
    const timer = setTimeout(() => {
      listLedgerCustomers(activeOrganizationId, { page: customerPage, pageSize: 25, search: customerSearch })
        .then((result) => { if (active) { setMembers(result.data); setCustomerTotal(result.meta.total); } })
        .catch((requestError) => { if (active) setError(requestError.message); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [activeOrganizationId, customerPage, customerSearch]);
  useEffect(() => {
    if (!activeOrganizationId || !canReceive) return;
    let active = true;
    listPaymentLedgers(activeOrganizationId).then((result) => { if (active) setPaymentLedgers(result.data); })
      .catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [activeOrganizationId, canReceive]);
  useEffect(() => {
    // Synchronize this server-owned statement whenever its selection changes.
    // oxlint-disable-next-line react/set-state-in-effect
    loadStatement();
    const version = statementVersion.current;
    return () => { statementVersion.current = version + 1; };
  }, [loadStatement]);
  const outstanding = statement?.currentOutstanding || 0;
  const submitPayment = async (event) => {
    event.preventDefault();
    if (submitGuard.current || loadingStatement) return;
    const validation = validatePayment(payment, outstanding);
    setFields(validation); setError(""); setMessage("");
    if (Object.keys(validation).length) return;
    submitGuard.current = true; setSaving(true);
    const fingerprint = JSON.stringify({ activeOrganizationId, memberId, payment });
    if (pendingPayment.current?.fingerprint !== fingerprint) pendingPayment.current = { fingerprint, key: crypto.randomUUID() };
    try {
      const response = await receivePayment(activeOrganizationId, memberId, payment, pendingPayment.current.key);
      pendingPayment.current = null;
      setMessage(`${response.data.voucherNumber} posted. Outstanding is ${money(response.data.outstanding)}.`);
      setPayment((current) => ({ ...current, amount: "", referenceNumber: "", notes: "" }));
      await loadStatement(memberId);
    } catch (requestError) { setError(requestError.message); setFields(requestError.fields || {}); }
    finally { submitGuard.current = false; setSaving(false); }
  };
  const exportCsv = async () => {
    try {
      const blob = await downloadLedger(activeOrganizationId, memberId, filters);
      const url = URL.createObjectURL(blob); const link = document.createElement("a");
      link.href = url; link.download = `customer-ledger-${memberId}.csv`; link.click(); URL.revokeObjectURL(url);
    } catch (requestError) { setError(requestError.message || "The statement could not be downloaded."); }
  };
  return <>
    <PageHeader eyebrow="Accounts receivable" title="Customer ledgers"
      description="Debit is charged, credit is received, and balance is the amount currently owed."
      actions={memberId && hasPermission("accounting.reports.export") && <Button variant="secondary" onClick={exportCsv}>Export CSV</Button>} />
    {error && <Alert>{error}</Alert>}{message && <Alert>{message}</Alert>}
    <section className="panel"><label className="form-field">Find customer<Input value={customerSearch} disabled={saving}
      onChange={(event) => { setCustomerSearch(event.target.value); setCustomerPage(1); }} /></label>
      <Button variant="secondary" disabled={saving || customerPage <= 1} onClick={() => setCustomerPage((page) => page - 1)}>Previous customers</Button>
      <span> Page {customerPage} </span>
      <Button variant="secondary" disabled={saving || customerPage * 25 >= customerTotal} onClick={() => setCustomerPage((page) => page + 1)}>Next customers</Button>
    </section>
    {loadingStatement && <p role="status">Loading statement...</p>}
    <section className="panel"><div className="toolbar toolbar--wrap">
      <label className="form-field"><span>Customer</span><select className="control" disabled={saving} value={memberId} onChange={(event) => setMemberId(event.target.value)}><option value="">Select customer</option>{memberId && !members.some((member) => member.id === memberId) && <option value={memberId}>{statement?.customer?.name || "Selected customer"}</option>}{members.map((member) => <option key={member.id} value={member.id}>#{String(member.memberNumber).padStart(6,"0")} · {member.fullName}</option>)}</select></label>
      <Input aria-label="Statement start date" type="date" value={filters.startDate} onChange={(event) => setFilters((current) => ({ ...current, startDate: event.target.value }))} />
      <Input aria-label="Statement end date" type="date" value={filters.endDate} onChange={(event) => setFilters((current) => ({ ...current, endDate: event.target.value }))} />
      <select className="control" aria-label="Voucher type" value={filters.voucherType} onChange={(event) => setFilters((current) => ({ ...current, voucherType: event.target.value }))}><option value="">All vouchers</option><option value="JV">JV · Charges</option><option value="RV">RV · Receipts</option></select>
    </div></section>
    {!memberId ? <EmptyState title="Select a customer" description="Choose a customer to view their accounting statement." /> : loadingStatement ? null : !statement?.ledger ? <EmptyState title="No financial activity" description="This customer has no posted admission charge yet." /> : <div className="content-grid content-grid--ledger">
      <section className="panel"><div className="ledger-heading"><div><small>{statement.ledger.code}</small><h2>{statement.customer?.name || statement.ledger.name}</h2>{statement.membership && <p className="muted">{statement.membership.planName} · admitted {statement.membership.admissionDate} · {statement.membership.startOn} to {statement.membership.endOn}</p>}</div><div><small>Filtered closing balance</small><strong>{money(statement.closingBalance)}</strong><small>Current outstanding: {money(outstanding)}</small></div></div>
        <div className="table-scroll"><table><thead><tr><th>Date</th><th>Voucher</th><th>Description</th><th>Debit</th><th>Credit</th><th>Balance</th></tr></thead><tbody>{statement.openingBalance !== 0 && <tr><td colSpan="5">Opening balance</td><td>{money(statement.openingBalance)}</td></tr>}{statement.entries.map((row) => <tr key={`${row.transactionId}-${row.voucherNumber}`}><td>{row.date}</td><td><strong>{row.voucherNumber}</strong><small className="table-subtitle">{row.voucherType}</small></td><td>{row.description}</td><td>{row.debit ? money(row.debit) : "—"}</td><td>{row.credit ? money(row.credit) : "—"}</td><td><strong>{money(row.balance)}</strong></td></tr>)}</tbody></table></div>
      </section>
      {hasPermission("customers.payment.receive") && <section className="panel"><h2>Receive payment</h2><p className="muted">Current outstanding (all transactions): <strong>{money(outstanding)}</strong></p><form className="stack" onSubmit={submitPayment} noValidate>
        <FormField label="Payment amount" error={fields.amount?.[0]}><Input inputMode="decimal" value={payment.amount} onChange={(event) => setPayment({ ...payment, amount: event.target.value })} /></FormField>
        <FormField label="Payment date" error={fields.paymentDate?.[0]}><Input type="date" value={payment.paymentDate} onChange={(event) => setPayment({ ...payment, paymentDate: event.target.value })} /></FormField>
        <FormField label="Cash / bank ledger" error={fields.paymentLedgerId?.[0]}><select className="control" value={payment.paymentLedgerId} onChange={(event) => setPayment({ ...payment, paymentLedgerId: event.target.value })}><option value="">Select ledger</option>{paymentLedgers.map((ledger) => <option key={ledger.id} value={ledger.id}>{ledger.code} · {ledger.name}</option>)}</select></FormField>
        <FormField label="Reference / instrument"><Input value={payment.referenceNumber} onChange={(event) => setPayment({ ...payment, referenceNumber: event.target.value })} /></FormField>
        <FormField label="Notes"><Textarea rows="3" value={payment.notes} onChange={(event) => setPayment({ ...payment, notes: event.target.value })} /></FormField>
        <Button disabled={saving || outstanding <= 0}>{saving ? "Posting receipt…" : "Post receipt voucher"}</Button>
      </form></section>}
    </div>}
  </>;
}
export default CustomerLedgersPage;
