import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { listVouchers, reverseTransaction } from "./accounting.api.js";

const today = () => new Date().toISOString().slice(0, 10);
const money = (value) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR" }).format(value || 0);

function VouchersPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const [items, setItems] = useState([]); const [error, setError] = useState("");
  const [filters, setFilters] = useState({ startDate: "", endDate: "", voucherType: "" });
  const [reversal, setReversal] = useState(null); const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    try { setItems((await listVouchers(activeOrganizationId, filters)).data); setError(""); }
    catch (requestError) { setError(requestError.message); }
  }, [activeOrganizationId, filters]);
  useEffect(() => {
    // Synchronize this server-owned register whenever its filters change.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);
  const submitReversal = async (event) => {
    event.preventDefault(); setSaving(true); setError("");
    try { await reverseTransaction(activeOrganizationId, reversal.id,
      { reason: reversal.reason, transactionDate: reversal.transactionDate }, crypto.randomUUID());
      setReversal(null); await load(); }
    catch (requestError) { setError(requestError.message); }
    finally { setSaving(false); }
  };
  return <>
    <PageHeader eyebrow="Accounting" title="Voucher register"
      description="Posted journal and receipt vouchers remain traceable; corrections create linked reversals." />
    {error && <Alert>{error}</Alert>}
    <section className="panel"><div className="toolbar toolbar--wrap"><Input aria-label="From date" type="date" value={filters.startDate} onChange={(event) => setFilters({ ...filters, startDate: event.target.value })} /><Input aria-label="To date" type="date" value={filters.endDate} onChange={(event) => setFilters({ ...filters, endDate: event.target.value })} /><select className="control" value={filters.voucherType} onChange={(event) => setFilters({ ...filters, voucherType: event.target.value })}><option value="">All voucher types</option><option value="JV">Journal vouchers</option><option value="RV">Receipt vouchers</option><option value="TV">Transfer vouchers</option><option value="PV">Payment vouchers</option></select></div>
      {items.length === 0 ? <EmptyState title="No vouchers" description="Posted accounting activity will appear here." /> : <div className="table-scroll"><table><thead><tr><th>Date</th><th>Voucher</th><th>Description</th><th>Type</th><th>Amount</th><th>Status</th><th></th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td>{item.transaction_date}</td><td><strong>{item.voucher_number}</strong></td><td>{item.description}</td><td>{item.transaction_type}</td><td>{money(item.total_amount)}</td><td><Badge tone={item.status === "posted" ? "success" : "neutral"}>{item.status}</Badge></td><td>{hasPermission("vouchers.reverse") && item.status === "posted" && item.source_type !== "admission_charge" && <Button variant="ghost" onClick={() => setReversal({ id: item.id, voucher: item.voucher_number, reason: "", transactionDate: today() })}>Reverse</Button>}</td></tr>)}</tbody></table></div>}
    </section>
    {reversal && <section className="panel"><h2>Reverse {reversal.voucher}</h2><form className="form-grid" onSubmit={submitReversal}><FormField label="Reversal date"><Input type="date" value={reversal.transactionDate} onChange={(event) => setReversal({ ...reversal, transactionDate: event.target.value })} /></FormField><FormField label="Reason"><Input required value={reversal.reason} onChange={(event) => setReversal({ ...reversal, reason: event.target.value })} /></FormField><div className="form-actions"><Button variant="secondary" type="button" onClick={() => setReversal(null)}>Cancel</Button><Button disabled={saving || !reversal.reason.trim()} type="submit">Post reversal</Button></div></form></section>}
  </>;
}
export default VouchersPage;
