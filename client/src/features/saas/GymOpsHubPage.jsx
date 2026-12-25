import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../../api/client.js";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Select } from "../../components/ui/FormField.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import { cancelSaasPlan, createMemberPortalAccount, getSaasAlerts, getSaasPlan, hireStaff, renewSaasPlan, upgradeSaasPlan } from "./saas.api.js";

function GymOpsHubPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [planData, setPlanData] = useState(null);
  const [alerts, setAlerts] = useState({ expiringSubscriptions: [], lowStockProducts: [], cleaningSummary: { total: 0, completed: 0 } });
  const [members, setMembers] = useState([]);
  const [error, setError] = useState("");

  const [staffForm, setStaffForm] = useState({
    roleKey: "cleaner",
    fullName: "",
    email: "",
    phone: "",
    password: "",
    jobTitle: "",
    baseSalary: "25000",
  });

  const [portalForm, setPortalForm] = useState({ memberId: "", email: "", password: "" });

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setError("");
    try {
      const [pRes, aRes] = await Promise.all([
        getSaasPlan(activeOrganizationId),
        getSaasAlerts(activeOrganizationId),
      ]);
      setPlanData(pRes.data);
      setAlerts(aRes.data);
      if (hasPermission("members.read")) {
        const mRes = await apiRequest("/members?pageSize=100", { organizationId: activeOrganizationId });
        setMembers(mRes.data || []);
      }
    } catch (err) {
      setError(err.message);
    }
  }, [activeOrganizationId, hasPermission]);

  useEffect(() => { void load(); }, [load]);

  const handleHire = async (e) => {
    e.preventDefault();
    try {
      const res = await hireStaff(activeOrganizationId, staffForm);
      notify(`Hired ${res.data.fullName} as ${res.data.roleName}!`);
      setStaffForm({ ...staffForm, fullName: "", email: "", phone: "", password: "", jobTitle: "" });
      await load();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleMemberPortal = async (e) => {
    e.preventDefault();
    try {
      const res = await createMemberPortalAccount(activeOrganizationId, portalForm);
      notify(`Portal login created for ${res.data.fullName}!`);
      setPortalForm({ memberId: "", email: "", password: "" });
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const copyReminder = (m) => {
    const msg = `Assalam-o-Alaikum ${m.fullName}, your GymFlow membership (${m.planName}) ${m.daysLeft < 0 ? "expired" : `is expiring in ${m.daysLeft} days`} on ${m.endOn}. Please renew at the reception desk!`;
    navigator.clipboard?.writeText(msg);
    notify("WhatsApp/SMS reminder copied!");
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Gym Owner SaaS &amp; Operations Hub</h1>
          <p>Quickly hire staff (Cleaner, Trainer, Receptionist, Manager), enable Member Portals, monitor alerts &amp; manage your SaaS plan.</p>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      {planData && (
        <section className="card stack">
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem", alignItems: "center" }}>
            <div>
              <h2>SaaS Subscription: <span className={`badge badge--${planData.current.status === "cancelled" ? "warning" : "success"}`}>{planData.current.plan.toUpperCase()} ({planData.current.status})</span></h2>
              <p>
                Members: <strong>{planData.current.memberCount}{planData.current.maxMembers ? ` / ${planData.current.maxMembers}` : " (Unlimited)"}</strong> • Staff: <strong>{planData.current.staffCount}</strong>
                {planData.current.trialEndsAt && ` • Trial ends: ${String(planData.current.trialEndsAt).slice(0, 10)}`}
                {planData.current.currentPeriodEnd && ` • Renews: ${String(planData.current.currentPeriodEnd).slice(0, 10)}`}
              </p>
            </div>
            {hasPermission("roles.read") && (
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                {planData.plans.map((p) => (
                  <Button
                    key={p.id}
                    size="sm"
                    variant={planData.current.plan === p.id && planData.current.status === "active" ? "secondary" : "primary"}
                    disabled={planData.current.plan === p.id && planData.current.status === "active"}
                    onClick={async () => {
                      try {
                        const res = await upgradeSaasPlan(activeOrganizationId, p.id);
                        if (res.data?.checkoutUrl) {
                          window.location.assign(res.data.checkoutUrl);
                          return;
                        }
                        notify(`Switched to ${p.name} plan & invoice generated!`);
                        await load();
                      } catch (err) {
                        notify(err.message, "error");
                      }
                    }}
                  >
                    {planData.current.plan === p.id && planData.current.status === "active"
                      ? `${p.name} (Current plan)`
                      : `${planData.current.plan === p.id ? "Continue" : p.name} ($${p.priceMonthly}/mo)`}
                  </Button>
                ))}
                <Button size="sm" variant="secondary" onClick={async () => {
                  try {
                    await renewSaasPlan(activeOrganizationId);
                    notify("Plan renewed for 30 days & invoice recorded!");
                    await load();
                  } catch (err) {
                    notify(err.message, "error");
                  }
                }}>Renew (+30d)</Button>
                {planData.current.status !== "cancelled" && (
                  <Button size="sm" variant="secondary" onClick={async () => {
                    try {
                      await cancelSaasPlan(activeOrganizationId);
                      notify("SaaS subscription cancelled.");
                      await load();
                    } catch (err) {
                      notify(err.message, "error");
                    }
                  }}>Cancel Plan</Button>
                )}
              </div>
            )}
          </div>
          {Array.isArray(planData.invoices) && planData.invoices.length > 0 && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Invoice</th><th>Plan</th><th>Amount</th><th>Status</th><th>Period End</th></tr>
                </thead>
                <tbody>
                  {planData.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td><strong>{inv.invoiceNumber}</strong></td>
                      <td>{inv.planId.toUpperCase()}</td>
                      <td>{inv.currency} {inv.amount}</td>
                      <td><span className="badge badge--success">{inv.status}</span></td>
                      <td>{String(inv.periodEnd).slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1rem" }}>
        {hasPermission("users.create") && (
          <section className="card">
            <h2>1-Step Hire Staff</h2>
            <form onSubmit={handleHire} className="stack">
              <FormField label="Role">
                <Select value={staffForm.roleKey} onChange={(e) => setStaffForm({ ...staffForm, roleKey: e.target.value })}>
                  <option value="cleaner">Cleaner / Housekeeping</option>
                  <option value="trainer">Fitness Trainer</option>
                  <option value="receptionist">Receptionist / Front Desk</option>
                  <option value="manager">Gym Manager</option>
                </Select>
              </FormField>
              <FormField label="Full name">
                <Input value={staffForm.fullName} onChange={(e) => setStaffForm({ ...staffForm, fullName: e.target.value })} placeholder="e.g. Bilal Ahmed" />
              </FormField>
              <FormField label="Login Email">
                <Input type="email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} placeholder="bilal@gym.com" />
              </FormField>
              <FormField label="Phone">
                <Input value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} />
              </FormField>
              <FormField label="Initial Password (min 12 chars)">
                <Input type="password" value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} />
              </FormField>
              <FormField label="Monthly Salary">
                <Input type="number" value={staffForm.baseSalary} onChange={(e) => setStaffForm({ ...staffForm, baseSalary: e.target.value })} />
              </FormField>
              <Button type="submit">Hire &amp; Create Login</Button>
            </form>
          </section>
        )}

        {hasPermission("members.create") && (
          <section className="card">
            <h2>Create Member Portal Login</h2>
            <p style={{ fontSize: "0.9rem", opacity: 0.8 }}>Give a gym member access to their digital card, attendance, receipts, workout plan, games &amp; AI coach.</p>
            <form onSubmit={handleMemberPortal} className="stack">
              <FormField label="Select Gym Member">
                <Select value={portalForm.memberId} onChange={(e) => setPortalForm({ ...portalForm, memberId: e.target.value })}>
                  <option value="">Choose member…</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>#{m.member_number || m.id} — {m.first_name} {m.last_name}</option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Member Email">
                <Input type="email" value={portalForm.email} onChange={(e) => setPortalForm({ ...portalForm, email: e.target.value })} />
              </FormField>
              <FormField label="Password (min 12 chars)">
                <Input type="password" value={portalForm.password} onChange={(e) => setPortalForm({ ...portalForm, password: e.target.value })} />
              </FormField>
              <Button type="submit">Enable Member Portal</Button>
            </form>
          </section>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "1rem" }}>
        <section className="card">
          <h2>Expiring &amp; Expired Memberships</h2>
          {alerts.expiringSubscriptions.length === 0 ? <p>No expiring memberships right now.</p> : (
            <div className="stack">
              {alerts.expiringSubscriptions.map((m) => (
                <div key={m.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                  <span><strong>{m.fullName}</strong> ({m.planName}) — {m.daysLeft < 0 ? "Expired" : `${m.daysLeft}d left`}</span>
                  <Button size="sm" variant="secondary" onClick={() => copyReminder(m)}>Copy Reminder</Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <h2>Daily Operations Alerts</h2>
          <p>Today&apos;s Cleaning Progress: <strong>{alerts.cleaningSummary.completed} / {alerts.cleaningSummary.total}</strong> zones done</p>
          <h3>Low Stock Products</h3>
          {alerts.lowStockProducts.length === 0 ? <p>All stock levels are healthy.</p> : (
            <ul style={{ paddingLeft: "1.2rem" }}>
              {alerts.lowStockProducts.map((p) => (
                <li key={p.id}>{p.name} — Stock: <strong>{p.stock}</strong> (Reorder at {p.reorder_level})</li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export default GymOpsHubPage;
