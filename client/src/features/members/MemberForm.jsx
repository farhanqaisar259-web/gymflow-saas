import { useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Textarea } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { today, validateMemberForm } from "./memberForm.validation.js";

function initialForm(member) {
  return {
    firstName: member?.firstName || "",
    lastName: member?.lastName || "",
    email: member?.email || "",
    phone: member?.phone || "",
    dateOfBirth: member?.dateOfBirth || "",
    joinedOn: member?.joinedOn || today(),
    emergencyContactName: member?.emergencyContactName || "",
    emergencyContactPhone: member?.emergencyContactPhone || "",
    notes: member?.notes || "",
  };
}

function MemberForm({ member, onSave, onClose }) {
  const [form, setForm] = useState(() => initialForm(member));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextFields = validateMemberForm(form);
    if (Object.keys(nextFields).length) {
      setFields(nextFields);
      setError("Please correct the highlighted fields.");
      return;
    }
    setSaving(true);
    setError("");
    setFields({});
    try {
      await onSave(form);
    } catch (requestError) {
      setError(requestError.message);
      setFields(requestError.fields || {});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={member ? `Edit ${member.fullName}` : "Add gym member"}
      description={member ? `Update member #${member.memberNumber}.` : "Create a tenant-owned gym member profile."}
      onClose={saving ? () => {} : onClose}
      size="wide"
    >
      <form className="modal__body" onSubmit={submit} noValidate>
        {error && <Alert>{error}</Alert>}
        <div className="form-section">
          <div className="form-section__heading"><h3>Member information</h3><p>Core identity and contact details.</p></div>
          <div className="form-grid">
            <FormField label="First name" error={fields.firstName?.[0]}><Input autoComplete="given-name" maxLength="100" value={form.firstName} onChange={update("firstName")} /></FormField>
            <FormField label="Last name" error={fields.lastName?.[0]}><Input autoComplete="family-name" maxLength="100" value={form.lastName} onChange={update("lastName")} /></FormField>
            <FormField label="Email address (optional)" error={fields.email?.[0]}><Input autoComplete="email" maxLength="320" type="email" value={form.email} onChange={update("email")} /></FormField>
            <FormField label="Phone number (optional)" error={fields.phone?.[0]}><Input autoComplete="tel" maxLength="40" type="tel" value={form.phone} onChange={update("phone")} /></FormField>
            <FormField label="Date of birth (optional)" error={fields.dateOfBirth?.[0]}><Input max={today()} type="date" value={form.dateOfBirth} onChange={update("dateOfBirth")} /></FormField>
            <FormField label="Joined date" error={fields.joinedOn?.[0]}><Input max={today()} type="date" value={form.joinedOn} onChange={update("joinedOn")} /></FormField>
          </div>
        </div>
        <div className="form-section">
          <div className="form-section__heading"><h3>Emergency contact</h3><p>Optional contact information for urgent situations.</p></div>
          <div className="form-grid">
            <FormField label="Contact name" error={fields.emergencyContactName?.[0]}><Input maxLength="150" value={form.emergencyContactName} onChange={update("emergencyContactName")} /></FormField>
            <FormField label="Contact phone" error={fields.emergencyContactPhone?.[0]}><Input maxLength="40" type="tel" value={form.emergencyContactPhone} onChange={update("emergencyContactPhone")} /></FormField>
          </div>
        </div>
        <FormField label="Internal notes (optional)" error={fields.notes?.[0]}><Textarea maxLength="2000" rows="4" value={form.notes} onChange={update("notes")} /></FormField>
        <div className="form-actions"><Button variant="secondary" type="button" disabled={saving} onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Saving..." : member ? "Save changes" : "Add member"}</Button></div>
      </form>
    </Modal>
  );
}

export default MemberForm;
