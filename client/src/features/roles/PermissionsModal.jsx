import { useEffect, useMemo, useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import Modal from "../../components/ui/Modal.jsx";

const labels = { membership_plans: "Membership plans", users: "Users", roles: "Roles",
  members: "Members", subscriptions: "Subscriptions", attendance: "Attendance",
  products: "Products", hr: "Human resources" };
const actionLabel = (key) => key.split(".").slice(1).join(" ").replaceAll("_", " ");

function PermissionsModal({ role, canManage, load, onSave, onClose }) {
  const [data, setData] = useState(null), [selected, setSelected] = useState([]);
  const [error, setError] = useState(""), [saving, setSaving] = useState(false);
  useEffect(() => { let active = true; load().then((response) => { if (active) { setData(response); setSelected(response.permissions); } }).catch((requestError) => active && setError(requestError.message)); return () => { active = false; }; }, [load]);
  const groups = useMemo(() => (data?.catalog || []).reduce((all, permission) => { const group = permission.key.split(".")[0]; (all[group] ||= []).push(permission); return all; }, {}), [data]);
  const toggle = (key) => setSelected((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key]);
  const save = async () => { setSaving(true); setError(""); try { await onSave(selected); onClose(); } catch (requestError) { setError(requestError.message); } finally { setSaving(false); } };
  const editable = canManage && !role.is_system;
  return <Modal title={`Permissions: ${role.name}`} description={role.is_system ? "The system administrator always has the complete permission catalog." : "Choose the application actions this role can perform."} onClose={saving ? () => {} : onClose}>
    <div className="modal__body">{error && <Alert>{error}</Alert>}{!data && !error ? <LoadingState label="Loading permissions..." /> : <div className="permission-groups">{Object.entries(groups).map(([group, permissions]) => <fieldset key={group}><legend>{labels[group] || group}</legend>{permissions.map((permission) => <label key={permission.key}><input type="checkbox" checked={selected.includes(permission.key)} disabled={!editable} onChange={() => toggle(permission.key)} /><span><strong>{actionLabel(permission.key)}</strong><small>{permission.description}</small></span></label>)}</fieldset>)}</div>}
      <div className="form-actions"><Button variant="secondary" onClick={onClose}>Close</Button>{editable && <Button disabled={saving || !data} onClick={save}>{saving ? "Saving..." : "Save permissions"}</Button>}</div>
    </div></Modal>;
}
export default PermissionsModal;
