import { useState } from "react";
import Alert from "../../../components/ui/Alert.jsx";
import Button from "../../../components/ui/Button.jsx";
import { FormField, Input, Textarea } from "../../../components/ui/FormField.jsx";
import Modal from "../../../components/ui/Modal.jsx";
import { validateDepartmentForm } from "./departmentForm.validation.js";

function DepartmentForm({ department, onSave, onClose }) {
  const [form, setForm] = useState(() => ({ code: department?.code || "",
    name: department?.name || "", description: department?.description || "" }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const update = (field) => (event) => setForm((current) => ({
    ...current, [field]: event.target.value,
  }));

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextFields = validateDepartmentForm(form);
    if (Object.keys(nextFields).length) {
      setFields(nextFields);
      setError("Please correct the highlighted fields.");
      return;
    }
    setSaving(true); setFields({}); setError("");
    try {
      await onSave({ code: form.code.trim().toUpperCase(), name: form.name.trim(),
        description: form.description.trim() });
    } catch (requestError) {
      setError(requestError.message);
      setFields(requestError.fields || {});
    } finally { setSaving(false); }
  };

  return <Modal title={department ? `Edit ${department.name}` : "Create department"}
    description="Departments organize gym staff operations. Deactivated departments remain available for historical records."
    onClose={saving ? () => {} : onClose} size="wide">
    <form className="modal__body" onSubmit={submit} noValidate>
      {error && <Alert>{error}</Alert>}
      <div className="form-grid">
        <FormField label="Department code" error={fields.code?.[0]}>
          <Input value={form.code} maxLength="30" autoCapitalize="characters"
            placeholder="FITNESS" onChange={update("code")} />
        </FormField>
        <FormField label="Department name" error={fields.name?.[0]}>
          <Input value={form.name} maxLength="120" placeholder="Fitness Operations"
            onChange={update("name")} />
        </FormField>
      </div>
      <FormField label="Description (optional)" error={fields.description?.[0]}>
        <Textarea value={form.description} maxLength="1000" rows="4"
          onChange={update("description")} />
      </FormField>
      <div className="form-actions">
        <Button variant="secondary" type="button" disabled={saving} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={saving}>{saving ? "Saving..."
          : department ? "Save changes" : "Create department"}</Button>
      </div>
    </form>
  </Modal>;
}

export default DepartmentForm;
