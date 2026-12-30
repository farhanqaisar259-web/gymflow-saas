import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { apiRequest } from "../../api/client.js";
import { useAuth } from "../../auth/AuthContext.js";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import FormField, { Input, Select } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import Modal from "../../components/ui/Modal.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";

const PLANS = [
  { id: "starter", label: "Starter ($29/mo)" },
  { id: "pro", label: "Pro ($59/mo)" },
  { id: "enterprise", label: "Enterprise ($119/mo)" },
];

function SuperAdminDashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState("gyms"); // gyms | users
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [overview, setOverview] = useState({ kpis: {}, organizations: [] });
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState(null);
  const [onboardOpen, setOnboardOpen] = useState(false);
  const [onboardForm, setOnboardForm] = useState({
    gymName: "",
    ownerName: "",
    email: "",
    phone: "",
    password: "",
    plan: "pro",
    activatePaid: true,
  });
  const [onboardSubmitting, setOnboardSubmitting] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [ov, usr] = await Promise.all([
        apiRequest("/api/v1/super-admin/overview"),
        apiRequest("/api/v1/super-admin/users"),
      ]);
      setOverview(ov.data || { kpis: {}, organizations: [] });
      setUsers(usr.data || []);
    } catch (err) {
      setError(err.message || "Failed to load Super Admin platform data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user?.isSuperAdmin) return undefined;
    const id = setTimeout(() => {
      loadAll();
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll, user?.isSuperAdmin]);

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (overview.organizations || []).filter((org) => {
      if (statusFilter !== "all" && org.status !== statusFilter) return false;
      if (!q) return true;
      return (
        org.name?.toLowerCase().includes(q) ||
        org.slug?.toLowerCase().includes(q) ||
        org.ownerEmail?.toLowerCase().includes(q) ||
        org.ownerName?.toLowerCase().includes(q)
      );
    });
  }, [overview.organizations, search, statusFilter]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (users || []).filter((u) => {
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (!q) return true;
      return u.email?.toLowerCase().includes(q) || u.displayName?.toLowerCase().includes(q);
    });
  }, [users, search, statusFilter]);

  if (!user?.isSuperAdmin) return <Navigate to="/access-denied" replace />;

  const updateOrg = async (orgId, body, successMsg) => {
    setBusyId(`org-${orgId}`);
    try {
      await apiRequest(`/api/v1/super-admin/organizations/${orgId}`, {
        method: "PATCH",
        body,
      });
      showToast(successMsg, "success");
      await loadAll();
    } catch (err) {
      showToast(err.message || "Update failed", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleOnboardSubmit = async (e) => {
    e.preventDefault();
    setOnboardSubmitting(true);
    try {
      await apiRequest("/api/v1/super-admin/organizations", {
        method: "POST",
        body: onboardForm,
      });
      showToast(`Onboarded ${onboardForm.gymName} successfully!`, "success");
      setOnboardOpen(false);
      setOnboardForm({ gymName: "", ownerName: "", email: "", phone: "", password: "", plan: "pro", activatePaid: true });
      await loadAll();
    } catch (err) {
      showToast(err.message || "Failed to onboard gym", "error");
    } finally {
      setOnboardSubmitting(false);
    }
  };

  const toggleUserStatus = async (targetUser) => {
    const nextStatus = targetUser.status === "active" ? "suspended" : "active";
    setBusyId(`usr-${targetUser.id}`);
    try {
      await apiRequest(`/api/v1/super-admin/users/${targetUser.id}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      showToast(`User ${targetUser.email} is now ${nextStatus}.`, "success");
      await loadAll();
    } catch (err) {
      showToast(err.message || "Failed to update user", "error");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingState label="Loading Super Admin HQ..." />;
  if (error) return <ErrorState message={error} onRetry={loadAll} />;

  const k = overview.kpis || {};

  return (
    <div className="stack">
      <PageHeader
        title="Super Admin HQ"
        subtitle="SaaS Revenue, Gym Onboarding, Subscriptions & Platform Control."
        actions={
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <Button onClick={() => setOnboardOpen(true)}>+ Onboard New Gym</Button>
            <Button variant={tab === "gyms" ? "primary" : "secondary"} onClick={() => setTab("gyms")}>
              All Gyms ({overview.organizations?.length || 0})
            </Button>
            <Button variant={tab === "users" ? "primary" : "secondary"} onClick={() => setTab("users")}>
              Platform Users ({users.length})
            </Button>
            <Button variant="secondary" onClick={loadAll}>Refresh</Button>
          </div>
        }
      />

      <div className="stats-grid">
        <div className="stat-card"><span>Monthly Recurring Revenue (MRR)</span><strong>${k.mrrUsd ?? 0}/mo</strong></div>
        <div className="stat-card"><span>Annual Run Rate (ARR)</span><strong>${k.arrUsd ?? 0}/yr</strong></div>
        <div className="stat-card"><span>Paid / Trial Gyms</span><strong>{k.paidGyms ?? 0} Paid · {k.trialGyms ?? 0} Trial</strong></div>
        <div className="stat-card"><span>Expiring Trials (7d)</span><strong>{k.expiringSoon ?? 0}</strong></div>
        <div className="stat-card"><span>Total Gyms</span><strong>{k.totalGyms ?? 0} ({k.suspendedGyms ?? 0} Suspended)</strong></div>
        <div className="stat-card"><span>Total Gym Members</span><strong>{k.totalMembers ?? 0}</strong></div>
      </div>

      <section className="panel">
        <div className="toolbar" style={{ marginBottom: "14px" }}>
          <Input
            placeholder={tab === "gyms" ? "Search gym name, slug, or owner email..." : "Search user name or email..."}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ flex: "1 1 240px" }}
          />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: "160px" }}>
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </Select>
        </div>

        {tab === "gyms" ? (
          filteredOrgs.length === 0 ? (
            <EmptyState title="No gyms found" message="Try clearing your search or onboard a new gym." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Owner / Admin</th>
                    <th>Usage</th>
                    <th>SaaS Plan</th>
                    <th>Billing</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrgs.map((org) => (
                    <tr key={org.id}>
                      <td>
                        <strong>{org.name}</strong>
                        <div style={{ fontSize: "12px", color: "var(--muted)" }}>/{org.slug}</div>
                      </td>
                      <td>
                        <div>{org.ownerName}</div>
                        <div style={{ fontSize: "12px", color: "var(--muted)" }}>{org.ownerEmail}</div>
                      </td>
                      <td>
                        <div>{org.memberCount} / {org.maxMembers ?? "∞"} members</div>
                        <div style={{ fontSize: "12px", color: "var(--muted)" }}>{org.staffCount} staff</div>
                      </td>
                      <td>
                        <Select
                          value={org.saasPlan}
                          disabled={busyId === `org-${org.id}`}
                          onChange={(e) => updateOrg(org.id, { saasPlan: e.target.value }, `${org.name} plan updated to ${e.target.value}.`)}
                          style={{ minWidth: "155px" }}
                        >
                          {PLANS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                        </Select>
                      </td>
                      <td>
                        <Badge tone={org.saasStatus === "active" ? "success" : org.saasStatus === "trialing" ? "info" : "danger"}>
                          {org.saasStatus}
                        </Badge>
                        {org.trialEndsAt && (
                          <div style={{ fontSize: "11px", color: "var(--muted)", marginTop: "3px" }}>
                            Ends {new Date(org.trialEndsAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td>
                        <Badge tone={org.status === "active" ? "success" : "danger"}>{org.status}</Badge>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                          <Button
                            size="small"
                            variant="primary"
                            disabled={busyId === `org-${org.id}`}
                            onClick={() => updateOrg(
                              org.id,
                              { status: "active", saasStatus: "active", extendTrialDays: 30 },
                              `Recorded 30-day paid renewal for ${org.name}.`
                            )}
                          >
                            Mark Paid (+30d)
                          </Button>
                          <Button
                            size="small"
                            variant={org.status === "active" ? "danger-ghost" : "secondary"}
                            disabled={busyId === `org-${org.id}`}
                            onClick={() => updateOrg(
                              org.id,
                              { status: org.status === "active" ? "suspended" : "active", saasStatus: org.status === "active" ? "suspended" : "active" },
                              `${org.name} ${org.status === "active" ? "suspended" : "activated"}.`
                            )}
                          >
                            {org.status === "active" ? "Suspend" : "Activate"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : filteredUsers.length === 0 ? (
          <EmptyState title="No users found" message="Try adjusting your search filter." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Gyms</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.displayName}</strong></td>
                    <td>{u.email}</td>
                    <td>{u.orgCount}</td>
                    <td><Badge tone={u.status === "active" ? "success" : "danger"}>{u.status}</Badge></td>
                    <td>
                      <Button
                        size="small"
                        variant={u.status === "active" ? "danger-ghost" : "primary"}
                        disabled={busyId === `usr-${u.id}` || u.id === user.id}
                        onClick={() => toggleUserStatus(u)}
                      >
                        {u.id === user.id ? "Current Super Admin" : u.status === "active" ? "Suspend" : "Activate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {onboardOpen && (
        <Modal title="Onboard New Gym & Owner" onClose={() => setOnboardOpen(false)}>
          <form onSubmit={handleOnboardSubmit} className="stack">
            <FormField label="Gym Name">
              <Input required value={onboardForm.gymName} onChange={(e) => setOnboardForm({ ...onboardForm, gymName: e.target.value })} placeholder="e.g. Iron Peak Fitness" />
            </FormField>
            <FormField label="Owner Full Name">
              <Input required value={onboardForm.ownerName} onChange={(e) => setOnboardForm({ ...onboardForm, ownerName: e.target.value })} placeholder="e.g. Ali Khan" />
            </FormField>
            <FormField label="Owner Email (Login)">
              <Input required type="email" value={onboardForm.email} onChange={(e) => setOnboardForm({ ...onboardForm, email: e.target.value })} placeholder="owner@ironpeak.com" />
            </FormField>
            <FormField label="Phone">
              <Input value={onboardForm.phone} onChange={(e) => setOnboardForm({ ...onboardForm, phone: e.target.value })} placeholder="+92 300 1234567" />
            </FormField>
            <FormField label="Initial Password">
              <Input required type="password" value={onboardForm.password} onChange={(e) => setOnboardForm({ ...onboardForm, password: e.target.value })} placeholder="Min 10 chars, upper/lower/digit" />
            </FormField>
            <FormField label="SaaS Plan">
              <Select value={onboardForm.plan} onChange={(e) => setOnboardForm({ ...onboardForm, plan: e.target.value })}>
                {PLANS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </Select>
            </FormField>
            <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px" }}>
              <input type="checkbox" checked={onboardForm.activatePaid} onChange={(e) => setOnboardForm({ ...onboardForm, activatePaid: e.target.checked })} />
              <span>Mark as Paid Active immediately (30 days) instead of 14-day trial</span>
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="secondary" onClick={() => setOnboardOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={onboardSubmitting}>{onboardSubmitting ? "Creating..." : "Create Gym & Admin"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default SuperAdminDashboardPage;
