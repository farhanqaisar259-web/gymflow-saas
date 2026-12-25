import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import { Input } from "../../components/ui/FormField.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { getAccountingSummary, getDailyAccounting, getOutstanding } from "./accounting.api.js";

const iso = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const money = (value) => new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR" }).format(value || 0);
function AccountingReportsPage() {
  const { activeOrganizationId } = useAuth();
  const [range, setRange] = useState({ startDate: iso(-30), endDate: iso(0) });
  const [summary, setSummary] = useState(null); const [outstanding, setOutstanding] = useState([]);
  const [daily, setDaily] = useState([]);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    try { const [summaryResponse, outstandingResponse, dailyResponse] = await Promise.all([
      getAccountingSummary(activeOrganizationId, range), getOutstanding(activeOrganizationId),
      getDailyAccounting(activeOrganizationId, range)]);
      setSummary(summaryResponse.data); setOutstanding(outstandingResponse.data);
      setDaily(dailyResponse.data); setError("");
    } catch (requestError) { setError(requestError.message); }
  }, [activeOrganizationId, range]);
  useEffect(() => {
    // Synchronize report data whenever the reporting range changes.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);
  return <>
    <PageHeader eyebrow="Accounting" title="Financial reports" description="Revenue, collections, and customer outstanding generated from posted entries." />
    {error && <Alert>{error}</Alert>}
    <section className="panel"><div className="toolbar"><Input aria-label="Report start" type="date" value={range.startDate} onChange={(event) => setRange({ ...range, startDate: event.target.value })} /><Input aria-label="Report end" type="date" value={range.endDate} onChange={(event) => setRange({ ...range, endDate: event.target.value })} /></div></section>
    {summary && <section className="metrics-grid"><article className="metric-card"><span>Revenue</span><strong>{money(summary.revenue)}</strong></article><article className="metric-card"><span>Cash collection</span><strong>{money(summary.cash_collection)}</strong></article><article className="metric-card"><span>Bank collection</span><strong>{money(summary.bank_collection)}</strong></article><article className="metric-card"><span>Receivable movement</span><strong>{money(summary.receivable_movement)}</strong></article></section>}
    <section className="panel"><h2>Daily charges and receipts</h2>{daily.length === 0 ? <EmptyState title="No activity in this period" description="Posted daily financial activity will appear here." /> : <div className="table-scroll"><table><thead><tr><th>Date</th><th>Charges</th><th>Receipts</th><th>Revenue</th><th>Cash</th><th>Bank</th></tr></thead><tbody>{daily.map((row) => <tr key={row.transaction_date}><td>{row.transaction_date}</td><td>{money(row.charges)}</td><td>{money(row.receipts)}</td><td>{money(row.revenue)}</td><td>{money(row.cash_collection)}</td><td>{money(row.bank_collection)}</td></tr>)}</tbody></table></div>}</section>
    <section className="panel"><h2>Outstanding customers</h2>{outstanding.length === 0 ? <EmptyState title="No outstanding customers" description="All posted customer receivables are settled." /> : <div className="table-scroll"><table><thead><tr><th>Customer ledger</th><th>Customer</th><th>Outstanding</th></tr></thead><tbody>{outstanding.map((row) => <tr key={row.member_id}><td>{row.code}</td><td>{row.name}</td><td><strong>{money(row.outstanding)}</strong></td></tr>)}</tbody></table></div>}</section>
  </>;
}
export default AccountingReportsPage;
