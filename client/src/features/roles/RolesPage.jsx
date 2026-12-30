import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import ConfirmDialog from "../../components/ui/ConfirmDialog.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import PermissionsModal from "./PermissionsModal.jsx";
import RoleFormModal from "./RoleFormModal.jsx";
import { createRole, deleteRole, getRolePermissions, listRoles, saveRolePermissions, updateRole } from "./roles.api.js";

function RolesPage() {
  const { activeOrganizationId, hasPermission, refresh } = useAuth();
  const { notify } = useToast();
  const [roles, setRoles] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [editing, setEditing] = useState(null), [permissionsRole, setPermissionsRole] = useState(null), [deleting, setDeleting] = useState(null);
  const load = useCallback(async () => { if (!activeOrganizationId) return; setLoading(true); setError("");
    try { setRoles((await listRoles(activeOrganizationId)).data); } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); } }, [activeOrganizationId]);
  useEffect(() => {
    // Remote role data is synchronized when the active organization changes.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);
  const save = async (data) => { if (editing?.id) await updateRole(activeOrganizationId, editing.id, data); else await createRole(activeOrganizationId, data); notify(editing?.id ? "Role updated." : "Role created."); await load(); };
  const confirmDelete = async () => { setDeleting((current) => ({ ...current, busy: true, error: "" })); try { await deleteRole(activeOrganizationId, deleting.role.id); notify("Role deleted."); setDeleting(null); await load(); } catch (requestError) { setDeleting((current) => ({ ...current, busy: false, error: requestError.message })); } };
  const savePermissions = async (keys) => { await saveRolePermissions(activeOrganizationId, permissionsRole.id, keys); await refresh(); await load(); notify("Role permissions updated."); };
  if (loading && roles.length === 0) return <LoadingState fullPage label="Loading roles..." />;
  return <>
    <PageHeader eyebrow="Access control" title="Roles" description="Manage role definitions and application permissions." actions={hasPermission("roles.create") && <Button onClick={() => setEditing({})}>Create role</Button>} />
    <section className="panel">{loading ? <LoadingState label="Loading roles..." /> : error ? <ErrorState message={error} onRetry={load} /> : !roles.length ? <EmptyState title="No roles" description="Create a role for your staff." /> : <div className="table-scroll"><table><thead><tr><th>Role</th><th>Description</th><th>Users</th><th>Type</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{roles.map((role) => <tr key={role.id}><td data-label="Role"><strong>{role.name}</strong></td><td data-label="Description">{role.description || "No description"}</td><td data-label="Users">{role.user_count}</td><td data-label="Type">{role.is_system ? <Badge tone="warning">System</Badge> : <Badge>Custom</Badge>}</td><td data-label="Actions"><div className="row-actions"><Button variant="ghost" onClick={() => setPermissionsRole(role)}>Permissions</Button>{hasPermission("roles.update") && <Button variant="ghost" onClick={() => setEditing(role)}>Edit</Button>}{hasPermission("roles.delete") && !role.is_system && <Button variant="danger-ghost" onClick={() => setDeleting({ role, busy: false, error: "" })}>Delete</Button>}</div></td></tr>)}</tbody></table></div>}</section>
    {editing && <RoleFormModal role={editing.id ? editing : null} onSave={save} onClose={() => setEditing(null)} />}
    {permissionsRole && <PermissionsModal role={permissionsRole} canManage={hasPermission("roles.permissions_manage")} load={() => getRolePermissions(activeOrganizationId, permissionsRole.id).then((response) => response.data)} onSave={savePermissions} onClose={() => setPermissionsRole(null)} />}
    {deleting && <ConfirmDialog title={`Delete ${deleting.role.name}?`} description="This is only allowed when no users are assigned to the role." confirmLabel="Delete role" tone="danger" busy={deleting.busy} error={deleting.error} onConfirm={confirmDelete} onClose={() => setDeleting(null)} />}
  </>;
}
export default RolesPage;
