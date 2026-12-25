import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { getMemberPortal } from "./saas.api.js";

function MemberPortalPage() {
  const { activeOrganizationId, activeOrganization } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    setError("");
    try {
      const res = await getMemberPortal(activeOrganizationId);
      setData(res.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => { void load(); }, [load]);

  if (loading) return <div className="card"><p>Loading your member portal…</p></div>;
  if (error) return <Alert>{error}</Alert>;

  if (!data?.linked) {
    return (
      <div className="stack">
        <div className="page-header">
          <div>
            <h1>Member Portal</h1>
            <p>{data?.message || "Account not linked to a member profile yet."}</p>
          </div>
        </div>
        <div className="card" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
          <Link to="/ai"><Button>Open AI Fitness Coach</Button></Link>
          <Link to="/games"><Button variant="secondary">Play Gym Games</Button></Link>
        </div>
      </div>
    );
  }

  const { member, subscription, attendance, payments, fitnessPlan, progressLogs = [] } = data;
  const cardCode = `MEM-${String(member.memberNumber || member.id).padStart(4, "0")}`;
  const daysLeft = subscription?.endOn
    ? Math.ceil((new Date(subscription.endOn) - new Date()) / 86400000)
    : null;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Welcome, {member.fullName}</h1>
          <p>{activeOrganization?.name} • Digital Member Card #{member.memberNumber || member.id}</p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <Link to="/ai"><Button>AI Fitness Coach</Button></Link>
          <Link to="/games"><Button variant="secondary">Gym Games</Button></Link>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "1rem" }}>
        <section className="card">
          <h2>Digital Gym Card</h2>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
            <div>
              <p style={{ fontSize: "1.6rem", fontWeight: 700, margin: "0.5rem 0" }}>{cardCode}</p>
              <p>Status: <span className={`badge badge--${member.status === "active" ? "success" : "warning"}`}>{member.status}</span></p>
              <p>Joined: {member.joinedOn}</p>
            </div>
            <svg width="88" height="88" viewBox="0 0 9 9" aria-label={`QR badge for ${cardCode}`} style={{ background: "#fff", padding: "6px", borderRadius: "8px", border: "1px solid var(--border)" }}>
              {Array.from({ length: 81 }, (_, idx) => {
                const r = Math.floor(idx / 9);
                const c = idx % 9;
                const isCorner = (r < 3 && c < 3) || (r < 3 && c > 5) || (r > 5 && c < 3);
                const charVal = cardCode.charCodeAt((idx + r * 3) % cardCode.length);
                const filled = isCorner ? !(r === 1 && c === 1 || r === 1 && c === 7 || r === 7 && c === 1) : ((charVal + r * 7 + c * 13) % 2 === 0);
                return filled ? <rect key={idx} x={c} y={r} width="1" height="1" fill="#111827" /> : null;
              })}
            </svg>
          </div>
        </section>

        <section className="card">
          <h2>Membership Plan</h2>
          {subscription ? (
            <>
              <p><strong>{subscription.planName}</strong> ({subscription.currency} {subscription.price})</p>
              <p>Valid: {subscription.startOn} → {subscription.endOn}</p>
              <p>
                {daysLeft !== null && daysLeft >= 0
                  ? <span className="badge badge--success">{daysLeft} days remaining</span>
                  : <span className="badge badge--warning">Expired</span>}
              </p>
            </>
          ) : <p>No active subscription.</p>}
        </section>
      </div>

      {fitnessPlan && (
        <section className="card">
          <h2>My Workout &amp; Diet Plan ({fitnessPlan.goal})</h2>
          <p style={{ fontSize: "0.9rem", opacity: 0.8 }}>
            Trainer: {fitnessPlan.trainerName || "Gym Coach"} • Target: {fitnessPlan.calories_target || "—"} kcal / {fitnessPlan.protein_target_g || "—"}g protein
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem", marginTop: "0.75rem" }}>
            <div><strong>Workout Routine</strong><pre style={{ whiteSpace: "pre-wrap" }}>{fitnessPlan.workout_plan}</pre></div>
            <div><strong>Diet Plan</strong><pre style={{ whiteSpace: "pre-wrap" }}>{fitnessPlan.diet_plan}</pre></div>
          </div>
        </section>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
        <section className="card">
          <h2>Recent Attendance</h2>
          {attendance.length === 0 ? <p>No check-ins recorded yet.</p> : (
            <ul style={{ paddingLeft: "1.2rem" }}>
              {attendance.map((a) => (
                <li key={a.id}>{a.date} — In: {String(a.checkedInAt).slice(11, 16)}</li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <h2>Payment &amp; Voucher Receipts</h2>
          {payments.length === 0 ? <p>No payments recorded yet.</p> : (
            <ul style={{ paddingLeft: "1.2rem" }}>
              {payments.map((p) => (
                <li key={p.id}>{p.paymentDate}: <strong>{p.amount}</strong> ({p.voucherNumber || p.paymentMode})</li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="card">
        <h2>Body Progress Logs</h2>
        {progressLogs.length === 0 ? <p>No weight or body composition logs recorded by your trainer yet.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Weight (kg)</th>
                  <th>Body Fat (%)</th>
                  <th>BMI</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {progressLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{String(log.logDate).slice(0, 10)}</td>
                    <td><strong>{log.weightKg}</strong></td>
                    <td>{log.bodyFatPct ?? "—"}</td>
                    <td>{log.bmi ?? "—"}</td>
                    <td>{log.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default MemberPortalPage;
