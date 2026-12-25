import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { exportReport, loadReport } from "./reports.api.js";

const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => `${today().slice(0, 8)}01`;
const types = ["financial", "hr", "gym", "commerce", "documents"];
const label = (value) => value.replaceAll(/([A-Z_])/g, " $1").replaceAll("_", " ").trim();
const display = (value) => {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(2);
  return String(value);
};

function ReportTable({ title, rows }) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const columns = Object.keys(rows[0]).filter((key) => typeof rows[0][key] !== "object");
  return <section className="panel"><h2>{label(title)}</h2><div className="table-scroll"><table>
    <thead><tr>{columns.map((column) => <th key={column}>{label(column)}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={row.id || row.ledgerId || `${title}-${index}`}>{columns.map((column) => <td key={column}>{display(row[column])}</td>)}</tr>)}</tbody>
  </table></div></section>;
}

function Summary({ title, value }) {
  if (!value || Array.isArray(value) || typeof value !== "object") return null;
  const entries = Object.entries(value).filter(([, item]) => typeof item !== "object");
  if (!entries.length) return null;
  return <section className="panel"><h2>{label(title)}</h2><div className="stats-grid">{entries.map(([key, item]) => <article className="stat-card" key={key}><span>{label(key)}</span><strong>{display(item)}</strong></article>)}</div></section>;
}

export default function ReportsPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const [type, setType] = useState(hasPermission("reports.financial") ? "financial" : "hr");
  const [filters, setFilters] = useState({ startDate: monthStart(), endDate: today() });
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const availableTypes = types.filter((item) => item !== "financial" || hasPermission("reports.financial"));
  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true); setError("");
    try {
      const response = await loadReport(activeOrganizationId, type, type === "documents" ? {} : filters);
      setReport(response.data);
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }, [activeOrganizationId, filters, type]);
  useEffect(() => { const timer = setTimeout(load, 0); return () => clearTimeout(timer); }, [load]);
  const download = async () => {
    try {
      const blob = await exportReport(activeOrganizationId, type, filters);
      const url = URL.createObjectURL(blob); const anchor = document.createElement("a");
      anchor.href = url; anchor.download = `gymflow-${type}.csv`; anchor.click(); URL.revokeObjectURL(url);
    } catch (requestError) { setError(requestError.message); }
  };
  const sections = report ? Object.entries(report).filter(([key]) => key !== "filters") : [];
  return <div className="stack"><PageHeader eyebrow="Reporting" title="Operational reports" description="Tenant-scoped financial, HR, gym, commerce and document reporting from posted source records." />
    <section className="panel"><div className="toolbar">
      <label>Report<select className="control" value={type} onChange={(event) => setType(event.target.value)}>{availableTypes.map((item) => <option key={item} value={item}>{label(item)}</option>)}</select></label>
      {type !== "documents" && <><label>Start date<input className="control" type="date" value={filters.startDate} onChange={(event) => setFilters({ ...filters, startDate: event.target.value })} /></label><label>End date<input className="control" type="date" value={filters.endDate} onChange={(event) => setFilters({ ...filters, endDate: event.target.value })} /></label></>}
      <Button type="button" onClick={load}>Refresh</Button>{type !== "documents" && hasPermission("reports.export") && <Button type="button" variant="secondary" onClick={download}>Export CSV</Button>}
    </div></section>
    {loading ? <LoadingState label="Loading report..." /> : error ? <ErrorState message={error} onRetry={load} /> : !sections.length ? <EmptyState title="No report data" description="No records matched the selected report and date range." /> : sections.map(([key, value]) => Array.isArray(value) ? <ReportTable key={key} title={key} rows={value} /> : <Summary key={key} title={key} value={value} />)}
  </div>;
}
