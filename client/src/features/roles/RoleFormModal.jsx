import { useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Textarea } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { validateRoleForm } from "./roleForm.validation.js";

function RoleFormModal({ role, onSave, onClose }) {
  const [form, setForm] = useState({ name: role?.name || "", description: role?.description || "" });
  const [saving, setSaving] = useState(false), [error, setError] = useState(""), [fields, setFields] = useState({});
  const submit = async (event) => { event.preventDefault();
    const validation = validateRoleForm(form); setFields(validation); setError("");
    if (Object.keys(validation).length) return;
    setSaving(true);
    try { await onSave(form); onClose(); } catch (requestError) { setError(requestError.message); setFields(requestError.fields || {}); }
    finally { setSaving(false); } };
  return <Modal title={role ? "Edit role" : "Create role"} description="Roles group application permissions for staff." onClose={saving ? () => {} : onClose}>
    <form className="modal__body" onSubmit={submit} noValidate>{error && <Alert>{error}</Alert>}
      <FormField label="Role name" error={fields.name?.[0]}><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></FormField>
      <FormField label="Description" error={fields.description?.[0]}><Textarea rows="4" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></FormField>
      <div className="form-actions"><Button variant="secondary" type="button" onClick={onClose}>Cancel</Button><Button disabled={saving}>{saving ? "Saving..." : role ? "Save changes" : "Create role"}</Button></div>
    </form></Modal>;
}
export default RoleFormModal;
