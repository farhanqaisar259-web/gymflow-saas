import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { Input } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import CreateUserModal from "./CreateUserModal.jsx";
import ManageUserModal from "./ManageUserModal.jsx";
import ResetPasswordModal from "./ResetPasswordModal.jsx";
import { createUser, listRoles, listUsers, resetUserPassword, updateUser,
  updateUserRole, updateUserStatus } from "./users.api.js";

function UsersPage() {
  const { user, activeOrganizationId, hasPermission, refresh } = useAuth();
  const { notify } = useToast();
  const [users, setUsers] = useState([]), [roles, setRoles] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0 });
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState({ page: "1", pageSize: "20", search: "", status: "", roleId: "" });
  const [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [creating, setCreating] = useState(false), [managing, setManaging] = useState(null);
  const [passwordUser, setPasswordUser] = useState(null);
  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true); setError("");
    try {
      const [usersResponse, rolesResponse] = await Promise.all([
        listUsers(activeOrganizationId, query), listRoles(activeOrganizationId)]);
      setUsers(usersResponse.data); setMeta(usersResponse.meta); setRoles(rolesResponse.data);
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }, [activeOrganizationId, query]);
  useEffect(() => {
    // Remote user data is synchronized when the organization or filters change.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const create = async (data) => { await createUser(activeOrganizationId, data);
    notify("User created. Share the credentials securely."); await load(); };
  const save = async (values) => {
    if (hasPermission("users.update") && (values.displayName !== managing.displayName ||
      values.fatherName !== (managing.fatherName || "") || values.email !== managing.email ||
      values.phone !== (managing.phone || ""))) await updateUser(activeOrganizationId, managing.id,
      { displayName: values.displayName, fatherName: values.fatherName,
        email: values.email, phone: values.phone });
    if (hasPermission("users.status.manage") && values.status !== managing.status)
      await updateUserStatus(activeOrganizationId, managing.id, values.status);
    if (hasPermission("users.roles.manage") && values.roleId !== managing.roleIds[0])
      await updateUserRole(activeOrganizationId, managing.id, values.roleId);
    await refresh(); if (managing.userId !== user.id) await load(); notify("User updated.");
  };
  const changePassword = async (password) => {
    await resetUserPassword(activeOrganizationId, passwordUser.id, password);
    notify("Password changed and existing sessions revoked.");
  };
  const permissions = { update: hasPermission("users.update"), roles: hasPermission("users.roles.manage"),
    status: hasPermission("users.status.manage"), reset: hasPermission("users.password_reset") };
  const canManage = permissions.update || permissions.roles || permissions.status;
  const pages = Math.max(1, Math.ceil(meta.total / meta.pageSize));
  if (loading && users.length === 0 && !query.search) {
    return <LoadingState fullPage label="Loading users..." />;
  }
  return <>
    <PageHeader eyebrow="Access control" title="Users" description="Create and manage staff login accounts."
      actions={hasPermission("users.create") && <Button disabled={!roles.length} onClick={() => setCreating(true)}>Create user</Button>} />
    <section className="panel">
      <div className="toolbar toolbar--wrap">
        <form className="search" onSubmit={(event) => { event.preventDefault(); setQuery((current) => ({ ...current, page: "1", search: searchInput })); }}><Input aria-label="Search users" placeholder="Search name, father name, email, or phone..." value={searchInput} onChange={(event) => setSearchInput(event.target.value)} /><Button variant="secondary">Search</Button></form>
        <div className="filter-group"><select className="control" aria-label="Filter status" value={query.status} onChange={(event) => setQuery({ ...query, page: "1", status: event.target.value })}><option value="">All statuses</option><option value="active">Active</option><option value="suspended">Inactive</option></select>
          <select className="control" aria-label="Filter role" value={query.roleId} onChange={(event) => setQuery({ ...query, page: "1", roleId: event.target.value })}><option value="">All roles</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></div>
      </div>
      {loading ? <LoadingState label="Loading users..." /> : error ? <ErrorState message={error} onRetry={load} /> : !users.length ? <EmptyState title="No users found" description={query.search || query.status || query.roleId ? "Try different filters." : "Create the first staff account."} /> :
        <div className="table-scroll"><table><thead><tr><th>Name</th><th>Father name</th><th>Email</th><th>Phone</th><th>Role</th><th>Status</th><th>Created</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{users.map((entry) => <tr key={entry.id}><td data-label="Name"><strong>{entry.displayName}</strong></td><td data-label="Father name">{entry.fatherName || "—"}</td><td data-label="Email">{entry.email}</td><td data-label="Phone">{entry.phone || "—"}</td><td data-label="Role">{entry.roleNames.map((name) => <Badge key={name}>{name}</Badge>)}</td><td data-label="Status"><Badge tone={entry.status === "active" ? "success" : "danger"}>{entry.status === "active" ? "Active" : "Inactive"}</Badge></td><td data-label="Created">{new Date(entry.createdAt).toLocaleDateString()}</td><td data-label="Actions"><div className="row-actions">{canManage && <Button variant="ghost" onClick={() => setManaging(entry)}>Edit</Button>}{permissions.reset && <Button variant="ghost" onClick={() => setPasswordUser(entry)}>Change password</Button>}</div></td></tr>)}</tbody></table></div>}
      {!loading && !error && meta.total > 0 && <footer className="pagination"><span>{meta.total} user{meta.total === 1 ? "" : "s"}</span><div><Button variant="secondary" disabled={meta.page <= 1} onClick={() => setQuery({ ...query, page: String(meta.page - 1) })}>Previous</Button><span>Page {meta.page} of {pages}</span><Button variant="secondary" disabled={meta.page >= pages} onClick={() => setQuery({ ...query, page: String(meta.page + 1) })}>Next</Button></div></footer>}
    </section>
    {creating && <CreateUserModal roles={roles} onCreate={create} onClose={() => setCreating(false)} />}
    {managing && <ManageUserModal user={managing} roles={roles} permissions={permissions} onSave={save} onClose={() => setManaging(null)} />}
    {passwordUser && <ResetPasswordModal user={passwordUser} onSave={changePassword} onClose={() => setPasswordUser(null)} />}
  </>;
}
export default UsersPage;
