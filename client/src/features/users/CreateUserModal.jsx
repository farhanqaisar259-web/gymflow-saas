import { useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { validateUserForm } from "./userForm.validation.js";

function CreateUserModal({ roles, onCreate, onClose }) {
  const [form, setForm] = useState({ displayName: "", fatherName: "", email: "", phone: "",
    password: "", roleId: roles[0]?.id || "", status: "active" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const change = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    const validation = validateUserForm(form, { creating: true });
    setFields(validation); setError("");
    if (Object.keys(validation).length) return;
    setSaving(true);
    try { await onCreate(form); onClose(); }
    catch (requestError) { setError(requestError.message); setFields(requestError.fields || {}); }
    finally { setSaving(false); }
  };
  return <Modal title="Create user" description="Create a staff login for this organization." onClose={saving ? () => {} : onClose}>
    <form className="modal__body" onSubmit={submit} noValidate>
      {error && <Alert>{error}</Alert>}
      <FormField label="Full name" error={fields.displayName?.[0]}><Input autoComplete="name" value={form.displayName} onChange={change("displayName")} /></FormField>
      <FormField label="Father name" error={fields.fatherName?.[0]}><Input value={form.fatherName} onChange={change("fatherName")} /></FormField>
      <FormField label="Email address" error={fields.email?.[0]}><Input type="email" autoComplete="email" value={form.email} onChange={change("email")} /></FormField>
      <FormField label="Phone number" error={fields.phone?.[0]}><Input type="tel" autoComplete="tel" value={form.phone} onChange={change("phone")} /></FormField>
      <FormField label="Initial password" error={fields.password?.[0]}><Input type="password" autoComplete="new-password" value={form.password} onChange={change("password")} /></FormField>
      <FormField label="Role" error={fields.roleId?.[0]}><select className="control" value={form.roleId} onChange={change("roleId")}>
        <option value="" disabled>Select role</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
      </select></FormField>
      <FormField label="Status" error={fields.status?.[0]}><select className="control" value={form.status} onChange={change("status")}>
        <option value="active">Active</option><option value="suspended">Inactive</option>
      </select></FormField>
      <div className="form-actions"><Button variant="secondary" type="button" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Creating..." : "Create user"}</Button></div>
    </form>
  </Modal>;
}
export default CreateUserModal;
