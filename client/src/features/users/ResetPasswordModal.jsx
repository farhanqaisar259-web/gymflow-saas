import { useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { validatePasswordReset } from "./userForm.validation.js";

function ResetPasswordModal({ user, onSave, onClose }) {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});

  const submit = async (event) => {
    event.preventDefault();
    const validation = validatePasswordReset(password);
    setFields(validation);
    setError("");
    if (Object.keys(validation).length) return;
    setSaving(true);
    try {
      await onSave(password);
      onClose();
    } catch (requestError) {
      setError(requestError.message);
      setFields(requestError.fields || {});
    } finally {
      setSaving(false);
    }
  };

  return <Modal title="Change password" description={`Set a new password for ${user.displayName}. Existing sessions will be signed out.`} onClose={saving ? () => {} : onClose}>
    <form className="modal__body" onSubmit={submit} noValidate>
      {error && <Alert>{error}</Alert>}
      <FormField label="New password" hint="Use 12 to 128 characters." error={fields.password?.[0]}>
        <Input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
      </FormField>
      <div className="form-actions"><Button variant="secondary" type="button" onClick={onClose}>Cancel</Button><Button type="submit" disabled={saving}>{saving ? "Changing..." : "Change password"}</Button></div>
    </form>
  </Modal>;
}

export default ResetPasswordModal;
