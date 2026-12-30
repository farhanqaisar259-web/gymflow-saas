import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { apiRequest } from "../../api/client.js";
import { useAuth } from "../../auth/AuthContext.js";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { Input, Select } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";

const PLANS = ["starter", "growth", "pro", "enterprise"];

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
        subtitle="Platform-wide control over all Gyms, Gym Admins, SaaS Plans, and User Accounts."
        actions={
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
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
        <div className="stat-card"><span>Total Gyms</span><strong>{k.totalGyms ?? 0}</strong></div>
        <div className="stat-card"><span>Active Gyms</span><strong>{k.activeGyms ?? 0}</strong></div>
        <div className="stat-card"><span>Suspended Gyms</span><strong>{k.suspendedGyms ?? 0}</strong></div>
        <div className="stat-card"><span>Platform Users</span><strong>{k.totalUsers ?? 0}</strong></div>
        <div className="stat-card"><span>Total Gym Members</span><strong>{k.totalMembers ?? 0}</strong></div>
        <div className="stat-card"><span>Active Subscriptions</span><strong>{k.activeSubscriptions ?? 0}</strong></div>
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
            <EmptyState title="No gyms found" message="Try clearing your search or status filter." />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Gym</th>
                    <th>Owner / Admin</th>
                    <th>Members</th>
                    <th>Staff</th>
                    <th>SaaS Plan</th>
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
                      <td>{org.memberCount}</td>
                      <td>{org.staffCount}</td>
                      <td>
                        <Select
                          value={org.saasPlan}
                          disabled={busyId === `org-${org.id}`}
                          onChange={(e) => updateOrg(org.id, { saasPlan: e.target.value }, `${org.name} plan updated to ${e.target.value}.`)}
                          style={{ minWidth: "120px" }}
                        >
                          {PLANS.map((p) => <option key={p} value={p}>{p.toUpperCase()}</option>)}
                        </Select>
                      </td>
                      <td>
                        <Badge tone={org.status === "active" ? "success" : "danger"}>{org.status}</Badge>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                          <Button
                            size="small"
                            variant={org.status === "active" ? "danger-ghost" : "primary"}
                            disabled={busyId === `org-${org.id}`}
                            onClick={() => updateOrg(
                              org.id,
                              { status: org.status === "active" ? "suspended" : "active", saasStatus: org.status === "active" ? "suspended" : "active" },
                              `${org.name} ${org.status === "active" ? "suspended" : "activated"}.`
                            )}
                          >
                            {org.status === "active" ? "Suspend" : "Activate"}
                          </Button>
                          <Button
                            size="small"
                            variant="secondary"
                            disabled={busyId === `org-${org.id}`}
                            onClick={() => updateOrg(org.id, { extendTrialDays: 14 }, `Extended trial by 14 days for ${org.name}.`)}
                          >
                            +14d Trial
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
    </div>
  );
}

export default SuperAdminDashboardPage;
