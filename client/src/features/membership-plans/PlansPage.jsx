import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import ConfirmDialog from "../../components/ui/ConfirmDialog.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { Input } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import PlanDetailsModal from "./PlanDetailsModal.jsx";
import PlanForm from "./PlanForm.jsx";
import { formatPrice } from "./plan-format.js";
import { changePlanStatus, createPlan, getPlan, listPlans, updatePlan } from "./plans.api.js";

function PlansPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [plans, setPlans] = useState([]);
  const [loadedOrganizationId, setLoadedOrganizationId] = useState(null);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0 });
  const [query, setQuery] = useState({ page: "1", pageSize: "20", search: "", status: "", sort: "created_at", order: "desc" });
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState(null);
  const [formState, setFormState] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const requestVersion = useRef(0);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const response = await listPlans(organizationId, query);
      if (version !== requestVersion.current) return;
      setPlans(response.data);
      setMeta(response.meta);
      setLoadedOrganizationId(organizationId);
    } catch (requestError) {
      if (version === requestVersion.current) setError(requestError.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [activeOrganizationId, query]);

  useEffect(() => {
    // The list follows the active organization and server-side query.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const loadDetail = useCallback(async (planId, organizationId = activeOrganizationId) => {
    setViewing({ planId, organizationId, plan: null, loading: true, error: "" });
    try {
      const response = await getPlan(organizationId, planId);
      setViewing((current) => current?.planId === planId && current.organizationId === organizationId
        ? { ...current, plan: response.data, loading: false } : current);
    } catch (requestError) {
      setViewing((current) => current?.planId === planId && current.organizationId === organizationId
        ? { ...current, error: requestError.message, loading: false } : current);
    }
  }, [activeOrganizationId]);

  const savePlan = async (data) => {
    const { organizationId, plan } = formState;
    const response = plan
      ? await updatePlan(organizationId, plan.id, data)
      : await createPlan(organizationId, data);
    notify(plan ? "Membership plan updated." : "Membership plan created.");
    setFormState(null);
    await load();
    setViewing({ planId: response.data.id, organizationId, plan: response.data,
      loading: false, error: "" });
  };

  const requestStatus = (plan, status) => {
    setViewing(null);
    setConfirmation({ plan, status, organizationId: activeOrganizationId,
      busy: false, error: "" });
  };

  const confirmStatus = async () => {
    const action = confirmation;
    setConfirmation((current) => ({ ...current, busy: true, error: "" }));
    try {
      const response = await changePlanStatus(action.organizationId, action.plan.id, action.status);
      notify(`Plan ${action.status === "active" ? "activated" : "deactivated"}.`);
      setConfirmation(null);
      setViewing({ planId: response.data.id, organizationId: action.organizationId,
        plan: response.data, loading: false, error: "" });
      await load();
    } catch (requestError) {
      setConfirmation((current) => ({ ...current, busy: false, error: requestError.message }));
    }
  };

  const permissions = {
    create: hasPermission("membership_plans.create"),
    update: hasPermission("membership_plans.update"),
    status: hasPermission("membership_plans.status.manage"),
  };
  const listLoading = loading || loadedOrganizationId !== activeOrganizationId;
  const visiblePlans = loadedOrganizationId === activeOrganizationId ? plans : [];
  const visibleViewing = viewing?.organizationId === activeOrganizationId ? viewing : null;
  const visibleForm = formState?.organizationId === activeOrganizationId ? formState : null;
  const visibleConfirmation = confirmation?.organizationId === activeOrganizationId ? confirmation : null;
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  if (listLoading && visiblePlans.length === 0 && !query.search && !query.status) {
    return <LoadingState fullPage label="Loading membership plans..." />;
  }

  return (
    <>
      <PageHeader eyebrow="Gym operations" title="Membership plans"
        description="Define the price and duration used for future gym member subscriptions."
        actions={permissions.create && <Button onClick={() => setFormState({ plan: null,
          organizationId: activeOrganizationId })}>Create plan</Button>} />
      <section className="panel">
        <div className="toolbar toolbar--wrap">
          <form className="search" onSubmit={(event) => { event.preventDefault();
            setQuery((current) => ({ ...current, page: "1", search: searchInput })); }}>
            <Input aria-label="Search membership plans" placeholder="Search plan name or description..."
              value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
            <Button variant="secondary" type="submit">Search</Button>
          </form>
          <div className="filter-group">
            <select className="control" aria-label="Filter by plan status" value={query.status}
              onChange={(event) => setQuery((current) => ({ ...current, page: "1", status: event.target.value }))}>
              <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
            <select className="control sort-select" aria-label="Sort membership plans"
              value={`${query.sort}:${query.order}`}
              onChange={(event) => { const [sort, order] = event.target.value.split(":");
                setQuery((current) => ({ ...current, page: "1", sort, order })); }}>
              <option value="created_at:desc">Newest first</option>
              <option value="name:asc">Name A-Z</option><option value="name:desc">Name Z-A</option>
              <option value="price_amount:asc">Lowest price</option><option value="price_amount:desc">Highest price</option>
              <option value="duration_days:asc">Shortest duration</option>
            </select>
          </div>
        </div>
        {listLoading ? <LoadingState label="Loading plans..." />
          : error ? <ErrorState message={error} onRetry={load} />
            : visiblePlans.length === 0 ? <EmptyState
              title={query.search || query.status ? "No matching plans" : "No membership plans yet"}
              description={query.search || query.status ? "Try a different search or status filter."
                : "Create a plan before assigning gym memberships."}
              action={!query.search && !query.status && permissions.create
                && <Button onClick={() => setFormState({ plan: null,
                  organizationId: activeOrganizationId })}>Create plan</Button>} />
              : <div className="table-scroll"><table><thead><tr>
                <th>Plan</th><th>Price</th><th>Duration</th><th>Status</th><th><span className="sr-only">Actions</span></th>
              </tr></thead><tbody>{visiblePlans.map((plan) => <tr key={plan.id}>
                <td data-label="Plan"><strong>{plan.name}</strong></td>
                <td data-label="Price">{formatPrice(plan.priceAmount, plan.currencyCode)}</td>
                <td data-label="Duration">{plan.durationDays} days</td>
                <td data-label="Status"><Badge tone={plan.status === "active" ? "success" : "warning"}>{plan.status}</Badge></td>
                <td data-label="Actions"><div className="row-actions"><Button variant="ghost"
                  onClick={() => loadDetail(plan.id)}>View</Button></div></td>
              </tr>)}</tbody></table></div>}
        {!listLoading && !error && meta.total > 0 && <footer className="pagination">
          <span>{meta.total} plan{meta.total === 1 ? "" : "s"}</span>
          <div><Button variant="secondary" disabled={meta.page <= 1}
            onClick={() => setQuery((current) => ({ ...current, page: String(meta.page - 1) }))}>Previous</Button>
            <span>Page {meta.page} of {totalPages}</span>
            <Button variant="secondary" disabled={meta.page >= totalPages}
              onClick={() => setQuery((current) => ({ ...current, page: String(meta.page + 1) }))}>Next</Button></div>
        </footer>}
      </section>
      {visibleViewing && <PlanDetailsModal state={visibleViewing} permissions={permissions}
        onRetry={() => loadDetail(visibleViewing.planId, visibleViewing.organizationId)}
        onEdit={(plan) => { setViewing(null); setFormState({ plan, organizationId: activeOrganizationId }); }}
        onStatus={requestStatus} onClose={() => setViewing(null)} />}
      {visibleForm && <PlanForm plan={visibleForm.plan} onSave={savePlan}
        onClose={() => setFormState(null)} />}
      {visibleConfirmation && <ConfirmDialog
        title={`${visibleConfirmation.status === "active" ? "Activate" : "Deactivate"} ${visibleConfirmation.plan.name}?`}
        description={visibleConfirmation.status === "active"
          ? "This plan will be available for new subscriptions."
          : "Existing subscriptions keep their terms; this plan cannot be newly assigned while inactive."}
        confirmLabel={visibleConfirmation.status === "active" ? "Activate plan" : "Deactivate plan"}
        tone={visibleConfirmation.status === "active" ? "primary" : "danger"}
        busy={visibleConfirmation.busy} error={visibleConfirmation.error}
        onConfirm={confirmStatus} onClose={() => { const action = visibleConfirmation;
          setConfirmation(null); loadDetail(action.plan.id, action.organizationId); }} />}
    </>
  );
}

export default PlansPage;
