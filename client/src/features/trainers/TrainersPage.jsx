import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client.js";
import { useAuth } from "../../auth/AuthContext.js";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";

export default function TrainersPage() {
  const { activeOrganizationId } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest("/trainers", { organizationId: activeOrganizationId });
      setRows(result.data);
    } catch (caught) {
      setError(caught.message || "Trainer profiles could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    if (!activeOrganizationId) return undefined;
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [activeOrganizationId, load]);

  if (loading && rows.length === 0) return <LoadingState fullPage label="Loading trainer profiles..." />;

  return <div className="stack">
    <header className="page-heading"><div><p className="eyebrow">Gym operations</p><h1>Trainers</h1><p>Employee-linked trainer profiles, availability and member assignments.</p></div></header>
    <section className="panel">
      {loading ? <LoadingState label="Loading trainer profiles..." /> : error ? <ErrorState message={error} onRetry={load} /> : rows.length ?
        <div className="table-scroll"><table><thead><tr><th>Trainer</th><th>Specializations</th><th>Experience</th><th>Status</th></tr></thead><tbody>
          {rows.map((trainer) => <tr key={trainer.id}><td data-label="Trainer"><strong>{trainer.full_name}</strong></td><td data-label="Specializations">{trainer.specializations || "—"}</td><td data-label="Experience">{trainer.experience_years} years</td><td data-label="Status">{trainer.status}</td></tr>)}
        </tbody></table></div> : <EmptyState title="No trainer profiles" description="Trainer profiles linked to employees will appear here." />}
    </section>
  </div>;
}
