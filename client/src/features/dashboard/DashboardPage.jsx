import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const Gym3DStudio = lazy(() => import("../../components/ui/Gym3DStudio.jsx"));
import { useAuth } from "../../auth/AuthContext.js";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import Icon from "../../components/ui/Icon.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import DashboardSkeleton from "./DashboardSkeleton.jsx";
import MetricCard from "./MetricCard.jsx";
import { getDashboard } from "./dashboard.api.js";

const activityLabels = {
  "user.created": "Staff account created",
  "user.updated": "Staff account updated",
  "user.role_changed": "User role changed",
  "user.deactivated": "User access deactivated",
  "user.activated": "User access restored",
  "auth.password_reset": "Staff password changed",
  "role.created": "Role created",
  "role.updated": "Role updated",
  "role.deleted": "Role deleted",
  "role.permissions_changed": "Role permissions changed",
  "member.created": "Gym member added",
  "member.updated": "Member profile updated",
  "member.status_changed": "Member status changed",
  "member.archived": "Member archived",
  "membership_plan.created": "Membership plan created",
  "membership_plan.updated": "Membership plan updated",
  "membership_plan.status_changed": "Membership plan status changed",
  "subscription.assigned": "Membership assigned",
  "subscription.renewed": "Membership renewed",
  "subscription.cancelled": "Membership cancelled",
  "attendance.checked_in": "Member checked in",
};

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function DashboardPage() {
  const { user, activeOrganization, activeOrganizationId, hasPermission } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(Boolean(activeOrganizationId));
  const [error, setError] = useState("");
  const requestVersion = useRef(0);

  const load = useCallback(async ({ force = false } = {}) => {
    const version = ++requestVersion.current;
    if (!activeOrganizationId) {
      setDashboard(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const response = await getDashboard(activeOrganizationId, { force });
      if (version === requestVersion.current) setDashboard(response.data);
    } catch (requestError) {
      if (version === requestVersion.current) setError(requestError.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    // Dashboard data is synchronized with the active organization.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  if (!activeOrganizationId) {
    return (
      <>
        <PageHeader eyebrow="Workspace" title={`Welcome, ${user.displayName}`} description="Your account does not currently have access to an active organization." />
        <section className="panel">
          <EmptyState title="No active organization" description="Ask an organization administrator to restore your staff access." action={<Link className="button button--secondary" to="/profile">Review my profile</Link>} />
        </section>
      </>
    );
  }

  const dashboardIsCurrent = dashboard?.organization.id === activeOrganizationId;
  if (!dashboardIsCurrent && loading) return <DashboardSkeleton />;
  if (!dashboardIsCurrent && error) return <ErrorState message={error} onRetry={() => load({ force: true })} />;
  if (!dashboardIsCurrent) return <DashboardSkeleton />;

  const users = dashboard?.users;
  const products = dashboard?.products;
  const members = dashboard?.members;
  const subscriptions = dashboard?.subscriptions;
  const attendance = dashboard?.attendance;
  const activity = dashboard?.recentActivity;
  const hasWorkspaceData = Boolean(users || products || members || subscriptions || attendance);
  const roles = activeOrganization?.roles?.map((role) => role.charAt(0).toUpperCase() + role.slice(1)).join(", ");

  return (
    <>
      <PageHeader
        eyebrow="Dashboard"
        title={`Welcome back, ${user.displayName.split(" ")[0]}`}
        description={`A current overview of ${dashboard?.organization.name || activeOrganization?.name}.`}
        actions={
          <>
            {hasPermission("admissions.create") && <Link className="button button--primary button--small" to="/admissions">New Admission</Link>}
            {hasPermission("attendance.check_in") && <Link className="button button--secondary button--small" to="/attendance">Check-In</Link>}
            {(hasPermission("retail.sell") || hasPermission("pos.sell")) && <Link className="button button--secondary button--small" to="/pos">Quick POS</Link>}
          </>
        }
      />

      {error && <div className="dashboard-inline-error" role="alert">Dashboard refresh failed. <button onClick={() => load({ force: true })}>Try again</button></div>}

      {hasWorkspaceData ? (
        <div className="metric-grid">
          {users && <MetricCard icon="users" label="Organization users" value={users.total} detail={`${users.active} active membership${users.active === 1 ? "" : "s"}`} />}
          {users && <MetricCard icon="active" label="Active access" value={users.active} detail={users.suspended ? `${users.suspended} suspended` : "No suspended memberships"} tone="success" />}
          {members && <MetricCard icon="users" label="Gym members" value={members.total} detail={members.active ? `${members.active} active member${members.active === 1 ? "" : "s"}` : "No active gym members"} tone="success" />}
          {subscriptions && <MetricCard icon="active" label="Active memberships" value={subscriptions.active}
            detail={subscriptions.upcoming ? `${subscriptions.upcoming} scheduled renewal${subscriptions.upcoming === 1 ? "" : "s"}` : "No scheduled memberships"}
            tone="success" />}
          {attendance && <MetricCard icon="activity" label="Today's check-ins" value={attendance.today}
            detail="UTC business date" tone="success" />}
          {products && <MetricCard icon="products" label="Catalog products" value={products.total} detail={products.total ? "Available in the shared catalog" : "The catalog is empty"} tone="violet" />}
        </div>
      ) : (
        <section className="panel dashboard-welcome-panel">
          <div className="metric-card__icon"><Icon name="building" size={24} /></div>
          <div><span className="eyebrow">Your workspace</span><h2>{activeOrganization.name}</h2><p>Your {roles || "organization"} access currently includes account features. More workspace tools will appear here when permissions are assigned.</p></div>
        </section>
      )}

      <Suspense fallback={null}>
        <div style={{ marginBottom: "18px" }}>
          <Gym3DStudio />
        </div>
      </Suspense>

      <div className={`dashboard-grid ${!activity ? "dashboard-grid--balanced" : ""}`}>
        {activity && (
          <section className="panel dashboard-panel dashboard-panel--activity">
            <div className="panel-heading"><div><span className="eyebrow">Security</span><h2>Recent activity</h2></div><Icon name="activity" /></div>
            {activity.length === 0 ? (
              <EmptyState title="No organization activity yet" description="User, role, and security changes will appear here." />
            ) : (
              <ol className="activity-list">
                {activity.map((item) => (
                  <li key={item.id}>
                    <span className="activity-list__marker" />
                    <div><strong>{activityLabels[item.eventType] || "Security activity"}</strong><p>{item.actorName || "System"}{item.targetName && item.targetName !== item.actorName ? ` affected ${item.targetName}` : ""}</p></div>
                    <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}

        {products && (
          <section className="panel dashboard-panel">
            <div className="panel-heading"><div><span className="eyebrow">Catalog</span><h2>Recent products</h2></div>{hasPermission("products.read") && <Link className="text-link" to="/products">View all <Icon name="arrowRight" size={16} /></Link>}</div>
            {products.recent.length === 0 ? (
              <EmptyState title="No products yet" description="Add the first product to the shared catalog." action={hasPermission("products.create") && <Link className="button button--secondary" to="/products">Open products</Link>} />
            ) : (
              <ul className="product-summary-list">
                {products.recent.map((product) => <li key={product.id}><div><strong>{product.name}</strong><small>Added {new Date(product.createdAt).toLocaleDateString()}</small></div><span>${Number(product.price).toFixed(2)}</span></li>)}
              </ul>
            )}
          </section>
        )}

        <aside className="panel dashboard-panel quick-actions">
          <div className="panel-heading"><div><span className="eyebrow">Shortcuts</span><h2>Quick actions</h2></div></div>
          <nav aria-label="Dashboard shortcuts">
            {hasPermission("members.read") && <Link to="/members"><span><Icon name="users" />Manage members</span><Icon name="arrowRight" size={17} /></Link>}
            {hasPermission("attendance.read") && <Link to="/attendance"><span><Icon name="activity" />View attendance</span><Icon name="arrowRight" size={17} /></Link>}
            {hasPermission("membership_plans.read") && <Link to="/membership-plans"><span><Icon name="products" />Membership plans</span><Icon name="arrowRight" size={17} /></Link>}
            {hasPermission("users.read") && <Link to="/users"><span><Icon name="users" />Manage users</span><Icon name="arrowRight" size={17} /></Link>}
            {hasPermission("products.create") && <Link to="/products"><span><Icon name="products" />Manage products</span><Icon name="arrowRight" size={17} /></Link>}
            <Link to="/profile"><span><Icon name="profile" />Review my profile</span><Icon name="arrowRight" size={17} /></Link>
          </nav>
        </aside>
      </div>
    </>
  );
}

export default DashboardPage;
