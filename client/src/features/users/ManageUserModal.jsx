import { useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { validateUserForm } from "./userForm.validation.js";

function ManageUserModal({ user, roles, permissions, onSave, onClose }) {
  const [form, setForm] = useState({ displayName: user.displayName,
    fatherName: user.fatherName || "", email: user.email, phone: user.phone || "",
    roleId: user.roleIds[0] || "", status: user.status });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const submit = async (event) => {
    event.preventDefault();
    const validation = validateUserForm(form, { profileRequired: permissions.update });
    setFields(validation); setError("");
    if (Object.keys(validation).length) return;
    setSaving(true);
    try { await onSave(form); onClose(); }
    catch (requestError) { setError(requestError.message); setFields(requestError.fields || {}); }
    finally { setSaving(false); }
  };
  return <Modal title="Manage user" description={user.email} onClose={saving ? () => {} : onClose}>
    <form className="modal__body" onSubmit={submit} noValidate>
      {error && <Alert>{error}</Alert>}
      <FormField label="Full name" error={fields.displayName?.[0]}><Input disabled={!permissions.update} value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} /></FormField>
      <FormField label="Father name" error={fields.fatherName?.[0]}><Input disabled={!permissions.update} value={form.fatherName} onChange={(event) => setForm({ ...form, fatherName: event.target.value })} /></FormField>
      <FormField label="Email address" error={fields.email?.[0]}><Input disabled={!permissions.update} type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></FormField>
      <FormField label="Phone number" error={fields.phone?.[0]}><Input disabled={!permissions.update} type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></FormField>
      <FormField label="Role" error={fields.roleId?.[0]}><select className="control" disabled={!permissions.roles} value={form.roleId} onChange={(event) => setForm({ ...form, roleId: event.target.value })}>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></FormField>
      <FormField label="Status"><select className="control" disabled={!permissions.status} value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="active">Active</option><option value="suspended">Inactive</option></select></FormField>
      <div className="form-actions"><Button variant="secondary" type="button" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving..." : "Save changes"}</Button></div>
    </form>
  </Modal>;
}
export default ManageUserModal;
