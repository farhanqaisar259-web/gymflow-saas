import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { FormField, Input, Textarea } from "../../components/ui/FormField.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { listMembers } from "../members/members.api.js";
import { listPlans } from "../membership-plans/plans.api.js";
import { listLedgers } from "../accounting/accounting.api.js";
import { admissionTotals, validateAdmission } from "./admission.validation.js";
import { cancelAdmission, createAdmission, listAdmissions } from "./admissions.api.js";

const today = () => new Date().toISOString().slice(0, 10);
const currency = (amount, code = "PKR") => new Intl.NumberFormat("en-PK", {
  style: "currency", currency: code || "PKR", maximumFractionDigits: 2,
}).format(amount ?? 0);

function AdmissionsPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const [members, setMembers] = useState([]);
  const [plans, setPlans] = useState([]);
  const [paymentLedgers, setPaymentLedgers] = useState([]);
  const [admissions, setAdmissions] = useState([]);
  const [form, setForm] = useState({ memberId: "", planId: "", startOn: today(),
    admissionDate: today(), discountAmount: "0", additionalAmount: "0", paidAmount: "0",
    paymentLedgerId: "", referenceNumber: "", notes: "" });
  const [cancellation, setCancellation] = useState(null);
  const [fields, setFields] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setError("");
    try {
      const [memberResponse, planResponse, cashResponse, bankResponse, admissionResponse] = await Promise.all([
        listMembers(activeOrganizationId, { page: "1", pageSize: "100", search: "", status: "active", sort: "name", order: "asc" }),
        listPlans(activeOrganizationId, { page: "1", pageSize: "100", search: "", status: "active", sort: "name", order: "asc" }),
        listLedgers(activeOrganizationId, "cash"), listLedgers(activeOrganizationId, "bank"),
        listAdmissions(activeOrganizationId),
      ]);
      setMembers(memberResponse.data);
      setPlans(planResponse.data);
      setPaymentLedgers([...cashResponse.data, ...bankResponse.data]);
      setAdmissions(admissionResponse.data);
    } catch (requestError) { setError(requestError.message); }
  }, [activeOrganizationId]);

  useEffect(() => {
    // Synchronize server-owned admission data when the organization changes.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const plan = plans.find((item) => item.id === form.planId);
  const totals = useMemo(() => admissionTotals(plan?.priceAmount, form.discountAmount,
    form.additionalAmount, form.paidAmount),
  [plan, form.discountAmount, form.additionalAmount, form.paidAmount]);
  const change = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const validation = validateAdmission(form, plan);
    setFields(validation); setError(""); setResult(null);
    if (Object.keys(validation).length) return;
    setSaving(true);
    try {
      const response = await createAdmission(activeOrganizationId, form, crypto.randomUUID());
      setResult(response.data);
      setForm((current) => ({ ...current, paidAmount: "0", discountAmount: "0",
        additionalAmount: "0", referenceNumber: "", notes: "" }));
      await load();
    } catch (requestError) { setError(requestError.message); setFields(requestError.fields || {}); }
    finally { setSaving(false); }
  };

  const submitCancellation = async (event) => {
    event.preventDefault();
    if (!cancellation?.reason.trim()) return;
    setSaving(true); setError("");
    try {
      await cancelAdmission(activeOrganizationId, cancellation.id,
        cancellation.reason, crypto.randomUUID());
      setCancellation(null);
      await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  };

  return <>
    <PageHeader eyebrow="Membership accounting" title="Gym admissions"
      description="Create a membership and post its balanced charge and optional receipt atomically."
      actions={hasPermission("members.create") && <Link className="button button--secondary" to="/members">Create customer</Link>} />
    {error && <Alert>{error}</Alert>}
    {result && <section className="panel accounting-result"><h2>Admission created</h2>
      <p><strong>{result.chargeVoucherNumber}</strong> · Charge {currency(result.netAmount, result.currencyCode)}</p>
      {result.receiptVoucherNumber && <p><strong>{result.receiptVoucherNumber}</strong> · Received {currency(result.paidAmount, result.currencyCode)}</p>}
      <p className="metric-value">Outstanding: {currency(result.outstanding, result.currencyCode)}</p></section>}
    <div className="content-grid content-grid--two">
      <section className="panel"><h2>New admission</h2><form className="stack" onSubmit={submit} noValidate>
        <FormField label="Customer" error={fields.memberId?.[0]}><select className="control" value={form.memberId} onChange={change("memberId")}><option value="">Select customer</option>{members.map((member) => <option key={member.id} value={member.id}>#{String(member.memberNumber).padStart(6,"0")} · {member.fullName}</option>)}</select></FormField>
        <FormField label="Membership plan" error={fields.planId?.[0]}><select className="control" value={form.planId} onChange={change("planId")}><option value="">Select plan</option>{plans.map((item) => <option key={item.id} value={item.id}>{item.name} · {currency(item.priceAmount, item.currencyCode)}</option>)}</select></FormField>
        <div className="form-grid"><FormField label="Admission date" error={fields.admissionDate?.[0]}><Input type="date" value={form.admissionDate} onChange={change("admissionDate")} /></FormField><FormField label="Membership start" error={fields.startOn?.[0]}><Input type="date" value={form.startOn} onChange={change("startOn")} /></FormField></div>
        <div className="form-grid"><FormField label="Discount" error={fields.discountAmount?.[0]}><Input inputMode="decimal" value={form.discountAmount} onChange={change("discountAmount")} /></FormField><FormField label="Additional charges" error={fields.additionalAmount?.[0]}><Input inputMode="decimal" value={form.additionalAmount} onChange={change("additionalAmount")} /></FormField></div>
        <FormField label="Paid now" error={fields.paidAmount?.[0]}><Input inputMode="decimal" value={form.paidAmount} onChange={change("paidAmount")} /></FormField>
        {totals.paid > 0 && <><FormField label="Cash / bank ledger" error={fields.paymentLedgerId?.[0]}><select className="control" value={form.paymentLedgerId} onChange={change("paymentLedgerId")}><option value="">Select payment ledger</option>{paymentLedgers.map((ledger) => <option key={ledger.id} value={ledger.id}>{ledger.code} · {ledger.name}</option>)}</select></FormField><FormField label="Reference / instrument number"><Input value={form.referenceNumber} onChange={change("referenceNumber")} /></FormField></>}
        <FormField label="Notes"><Textarea rows="3" value={form.notes} onChange={change("notes")} /></FormField>
        <div className="accounting-preview"><div><span>Plan fee</span><strong>{currency(totals.gross, plan?.currencyCode)}</strong></div><div><span>Discount</span><strong>− {currency(totals.discount, plan?.currencyCode)}</strong></div><div><span>Additional</span><strong>+ {currency(totals.additional, plan?.currencyCode)}</strong></div><div className="accounting-preview__total"><span>Net charge</span><strong>{currency(totals.net, plan?.currencyCode)}</strong></div><div><span>Paid now</span><strong>{currency(totals.paid, plan?.currencyCode)}</strong></div><div className="accounting-preview__total"><span>Outstanding</span><strong>{currency(totals.outstanding, plan?.currencyCode)}</strong></div></div>
        <Button disabled={saving} type="submit">{saving ? "Posting admission…" : "Confirm and post admission"}</Button>
      </form></section>
      <section className="panel"><h2>Admission history</h2>{admissions.length === 0 ? <EmptyState title="No admissions posted" description="Posted admissions will appear here with their JV reference." /> : <div className="table-scroll"><table><thead><tr><th>Customer</th><th>Plan</th><th>JV</th><th>Net</th><th>Customer balance</th><th>Status</th><th></th></tr></thead><tbody>{admissions.map((item) => <tr key={item.id}><td>{item.member_name}</td><td>{item.plan_name}</td><td>{item.charge_voucher_number}</td><td>{currency(item.net_amount, item.currency_code)}</td><td>{currency(item.customer_outstanding, item.currency_code)}</td><td><Badge tone={item.status === "active" ? "success" : "neutral"}>{item.status}</Badge></td><td>{hasPermission("admissions.cancel") && item.status === "active" && <Button variant="danger-ghost" onClick={() => setCancellation({ id: item.id, voucher: item.charge_voucher_number, reason: "" })}>Cancel</Button>}</td></tr>)}</tbody></table></div>}</section>
    </div>
    {cancellation && <section className="panel"><h2>Cancel admission {cancellation.voucher}</h2><p className="muted">This posts linked reversal vouchers and cancels the membership. The original entries remain in the audit trail.</p><form className="form-grid" onSubmit={submitCancellation}><FormField label="Cancellation reason"><Input required maxLength="500" value={cancellation.reason} onChange={(event) => setCancellation({ ...cancellation, reason: event.target.value })} /></FormField><div className="form-actions"><Button variant="secondary" type="button" onClick={() => setCancellation(null)}>Keep admission</Button><Button disabled={saving || !cancellation.reason.trim()} type="submit">Post cancellation</Button></div></form></section>}
  </>;
}

export default AdmissionsPage;
