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
import MemberDetailsModal from "./MemberDetailsModal.jsx";
import MemberForm from "./MemberForm.jsx";
import SubscriptionActionModal from "../subscriptions/SubscriptionActionModal.jsx";
import { cancelSubscription } from "../subscriptions/subscriptions.api.js";
import {
  archiveMember,
  changeMemberStatus,
  createMember,
  getMember,
  listMembers,
  updateMember,
} from "./members.api.js";

function memberNumber(value) {
  return `#${String(value).padStart(6, "0")}`;
}

function MembersPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [members, setMembers] = useState([]);
  const [loadedOrganizationId, setLoadedOrganizationId] = useState(null);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0 });
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState({ page: "1", pageSize: "20", search: "", status: "", sort: "created_at", order: "desc" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formState, setFormState] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [subscriptionAction, setSubscriptionAction] = useState(null);
  const [subscriptionConfirmation, setSubscriptionConfirmation] = useState(null);
  const listRequestVersion = useRef(0);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const version = ++listRequestVersion.current;
    setLoading(true);
    setError("");
    try {
      const response = await listMembers(organizationId, query);
      if (version !== listRequestVersion.current) return;
      setMembers(response.data);
      setMeta(response.meta);
      setLoadedOrganizationId(organizationId);
    } catch (requestError) {
      if (version === listRequestVersion.current) setError(requestError.message);
    } finally {
      if (version === listRequestVersion.current) setLoading(false);
    }
  }, [activeOrganizationId, query]);

  useEffect(() => {
    // Member data is synchronized with the active organization and list query.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const loadDetail = useCallback(async (memberId, organizationId = activeOrganizationId) => {
    setViewing({ memberId, organizationId, member: null, loading: true, error: "" });
    try {
      const response = await getMember(organizationId, memberId);
      setViewing((current) => current?.memberId === memberId && current.organizationId === organizationId
        ? { ...current, member: response.data, loading: false }
        : current);
    } catch (requestError) {
      setViewing((current) => current?.memberId === memberId && current.organizationId === organizationId
        ? { ...current, error: requestError.message, loading: false }
        : current);
    }
  }, [activeOrganizationId]);

  const submitSearch = (event) => {
    event.preventDefault();
    setQuery((current) => ({ ...current, page: "1", search: searchInput }));
  };

  const saveMember = async (data) => {
    const organizationId = formState.organizationId;
    const response = formState.member
      ? await updateMember(organizationId, formState.member.id, data)
      : await createMember(organizationId, data);
    notify(formState.member ? "Member profile updated." : "Gym member added.");
    setFormState(null);
    await load();
    setViewing({
      memberId: response.data.id,
      organizationId,
      member: response.data,
      loading: false,
      error: "",
    });
  };

  const requestStatus = (member, status) => {
    setViewing(null);
    setConfirmation({
    type: "status",
    organizationId: activeOrganizationId,
    member,
    status,
    busy: false,
    error: "",
    });
  };

  const requestArchive = (member) => {
    setViewing(null);
    setConfirmation({
    type: "archive",
    organizationId: activeOrganizationId,
    member,
    busy: false,
    error: "",
    });
  };

  const confirmAction = async () => {
    const action = confirmation;
    setConfirmation((current) => ({ ...current, busy: true, error: "" }));
    try {
      const response = action.type === "archive"
        ? await archiveMember(action.organizationId, action.member.id)
        : await changeMemberStatus(action.organizationId, action.member.id, action.status);
      notify(action.type === "archive" ? "Member archived." : `Member set ${action.status}.`);
      setConfirmation(null);
      setViewing({ memberId: response.data.id, organizationId: action.organizationId,
        member: response.data, loading: false, error: "" });
      await load();
    } catch (requestError) {
      setConfirmation((current) => ({ ...current, busy: false, error: requestError.message }));
    }
  };

  const openSubscriptionAction = (mode, member, source = null) => {
    setViewing(null);
    setSubscriptionAction({ mode, member, source, organizationId: activeOrganizationId });
  };

  const completeSubscriptionAction = (subscription) => {
    const action = subscriptionAction;
    notify(action.mode === "renew" ? "Membership renewed." : "Membership assigned.");
    setSubscriptionAction(null);
    loadDetail(subscription.memberId, action.organizationId);
  };

  const closeSubscriptionAction = () => {
    const action = subscriptionAction;
    setSubscriptionAction(null);
    loadDetail(action.member.id, action.organizationId);
  };

  const requestCancelSubscription = (subscription) => {
    const member = viewing.member;
    setViewing(null);
    setSubscriptionConfirmation({ member, subscription, organizationId: activeOrganizationId,
      busy: false, error: "" });
  };

  const confirmCancelSubscription = async () => {
    const action = subscriptionConfirmation;
    setSubscriptionConfirmation((current) => ({ ...current, busy: true, error: "" }));
    try {
      await cancelSubscription(action.organizationId, action.member.id, action.subscription.id);
      notify("Membership cancelled.");
      setSubscriptionConfirmation(null);
      loadDetail(action.member.id, action.organizationId);
    } catch (requestError) {
      setSubscriptionConfirmation((current) => ({ ...current, busy: false,
        error: requestError.message }));
    }
  };

  const permissions = {
    create: hasPermission("members.create"),
    update: hasPermission("members.update"),
    status: hasPermission("members.status.manage"),
    archive: hasPermission("members.archive"),
    subscriptionsRead: hasPermission("subscriptions.read"),
    subscriptionsCreate: hasPermission("subscriptions.create") && hasPermission("membership_plans.read"),
    subscriptionsRenew: hasPermission("subscriptions.renew") && hasPermission("membership_plans.read"),
    subscriptionsCancel: hasPermission("subscriptions.cancel"),
    attendanceRead: hasPermission("attendance.read"),
  };
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  const visibleViewing = viewing?.organizationId === activeOrganizationId ? viewing : null;
  const visibleForm = formState?.organizationId === activeOrganizationId ? formState : null;
  const visibleConfirmation = confirmation?.organizationId === activeOrganizationId ? confirmation : null;
  const visibleSubscriptionAction = subscriptionAction?.organizationId === activeOrganizationId
    ? subscriptionAction : null;
  const visibleSubscriptionConfirmation = subscriptionConfirmation?.organizationId === activeOrganizationId
    ? subscriptionConfirmation : null;
  const visibleMembers = loadedOrganizationId === activeOrganizationId ? members : [];
  const listLoading = loading || loadedOrganizationId !== activeOrganizationId;

  if (listLoading && visibleMembers.length === 0 && !query.search && !query.status) {
    return <LoadingState fullPage label="Loading members..." />;
  }

  return (
    <>
      <PageHeader
        eyebrow="Gym operations"
        title="Members"
        description="Manage gym member profiles, contact information, and profile status."
        actions={permissions.create && <Button onClick={() => setFormState({ member: null, organizationId: activeOrganizationId })}>Add member</Button>}
      />
      <section className="panel">
        <div className="toolbar toolbar--wrap">
          <form className="search" onSubmit={submitSearch}><Input aria-label="Search members" placeholder="Search name, number, email, or phone..." value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button variant="secondary" type="submit">Search</Button></form>
          <div className="filter-group">
            <select className="control" aria-label="Filter by member status" value={query.status} onChange={(event) => setQuery((current) => ({ ...current, page: "1", status: event.target.value }))}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="archived">Archived</option></select>
            <select className="control sort-select" aria-label="Sort members" value={`${query.sort}:${query.order}`} onChange={(event) => { const [sort, order] = event.target.value.split(":"); setQuery((current) => ({ ...current, page: "1", sort, order })); }}><option value="created_at:desc">Newest first</option><option value="created_at:asc">Oldest first</option><option value="name:asc">Name A-Z</option><option value="name:desc">Name Z-A</option><option value="joined_on:desc">Recently joined</option><option value="member_number:asc">Member number</option></select>
          </div>
        </div>
        {listLoading ? <LoadingState label="Loading members..." /> : error ? <ErrorState message={error} onRetry={load} /> : visibleMembers.length === 0 ? <EmptyState title={query.search || query.status ? "No matching members" : "No gym members yet"} description={query.search || query.status ? "Try a different search or status filter." : "Add the first member profile to this organization."} action={!query.search && !query.status && permissions.create && <Button onClick={() => setFormState({ member: null, organizationId: activeOrganizationId })}>Add member</Button>} /> : (
          <div className="table-scroll"><table><thead><tr><th>Member</th><th>Contact</th><th>Status</th><th>Joined</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{visibleMembers.map((member) => <tr key={member.id}><td data-label="Member"><strong>{member.fullName}</strong><small className="table-subtitle">{memberNumber(member.memberNumber)}</small></td><td data-label="Contact"><span>{member.email || member.phone || "No contact details"}</span>{member.email && member.phone && <small className="table-subtitle">{member.phone}</small>}</td><td data-label="Status"><Badge tone={member.status === "active" ? "success" : member.status === "inactive" ? "warning" : "neutral"}>{member.status}</Badge></td><td data-label="Joined">{new Date(`${member.joinedOn}T00:00:00`).toLocaleDateString()}</td><td data-label="Actions"><div className="row-actions"><Button variant="ghost" onClick={() => loadDetail(member.id)}>View</Button></div></td></tr>)}</tbody></table></div>
        )}
        {!listLoading && !error && meta.total > 0 && <footer className="pagination"><span>{meta.total} member{meta.total === 1 ? "" : "s"}</span><div><Button variant="secondary" disabled={meta.page <= 1} onClick={() => setQuery((current) => ({ ...current, page: String(meta.page - 1) }))}>Previous</Button><span>Page {meta.page} of {totalPages}</span><Button variant="secondary" disabled={meta.page >= totalPages} onClick={() => setQuery((current) => ({ ...current, page: String(meta.page + 1) }))}>Next</Button></div></footer>}
      </section>

      {visibleViewing && <MemberDetailsModal state={visibleViewing} permissions={permissions}
        organizationId={activeOrganizationId}
        onRetry={() => loadDetail(visibleViewing.memberId, visibleViewing.organizationId)}
        onEdit={(member) => { setViewing(null); setFormState({ member, organizationId: activeOrganizationId }); }}
        onStatus={requestStatus} onArchive={requestArchive}
        onAssign={(member) => openSubscriptionAction("assign", member)}
        onRenew={(member, source) => openSubscriptionAction("renew", member, source)}
        onCancelSubscription={requestCancelSubscription}
        onClose={() => setViewing(null)} />}
      {visibleForm && <MemberForm member={visibleForm.member} onSave={saveMember} onClose={() => setFormState(null)} />}
      {visibleConfirmation && <ConfirmDialog title={visibleConfirmation.type === "archive" ? `Archive ${visibleConfirmation.member.fullName}?` : `${visibleConfirmation.status === "active" ? "Activate" : "Set inactive"}: ${visibleConfirmation.member.fullName}?`} description={visibleConfirmation.type === "archive" ? "The profile will remain available for history but can no longer be edited or reactivated." : visibleConfirmation.status === "active" ? "This member will return to the active member list." : "This member will remain on record but will no longer be counted as active."} confirmLabel={visibleConfirmation.type === "archive" ? "Archive member" : visibleConfirmation.status === "active" ? "Activate member" : "Set inactive"} tone={visibleConfirmation.type === "archive" ? "danger" : "primary"} busy={visibleConfirmation.busy} error={visibleConfirmation.error} onConfirm={confirmAction} onClose={() => { const action = visibleConfirmation; setConfirmation(null); loadDetail(action.member.id, action.organizationId); }} />}
      {visibleSubscriptionAction && <SubscriptionActionModal
        mode={visibleSubscriptionAction.mode} member={visibleSubscriptionAction.member}
        source={visibleSubscriptionAction.source} organizationId={activeOrganizationId}
        onComplete={completeSubscriptionAction} onClose={closeSubscriptionAction} />}
      {visibleSubscriptionConfirmation && <ConfirmDialog
        title={`Cancel ${visibleSubscriptionConfirmation.subscription.planName} for ${visibleSubscriptionConfirmation.member.fullName}?`}
        description="This membership will stop being current or scheduled. Its original terms remain in history."
        confirmLabel="Cancel membership" tone="danger"
        busy={visibleSubscriptionConfirmation.busy} error={visibleSubscriptionConfirmation.error}
        onConfirm={confirmCancelSubscription}
        onClose={() => { const action = subscriptionConfirmation;
          setSubscriptionConfirmation(null); loadDetail(action.member.id, action.organizationId); }} />}
    </>
  );
}

export default MembersPage;
