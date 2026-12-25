import { useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Textarea } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { validatePlanForm } from "./planForm.validation.js";

function PlanForm({ plan, onSave, onClose }) {
  const [form, setForm] = useState(() => ({
    name: plan?.name || "",
    description: plan?.description || "",
    priceAmount: plan?.priceAmount || "",
    currencyCode: plan?.currencyCode || "",
    durationDays: plan?.durationDays?.toString() || "30",
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const nextFields = validatePlanForm(form);
    if (Object.keys(nextFields).length) {
      setFields(nextFields);
      setError("Please correct the highlighted fields.");
      return;
    }
    setSaving(true);
    setFields({});
    setError("");
    try {
      await onSave({ ...form, currencyCode: form.currencyCode.trim().toUpperCase() });
    } catch (requestError) {
      setError(requestError.message);
      setFields(requestError.fields || {});
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={plan ? `Edit ${plan.name}` : "Create membership plan"}
      description="Plan changes affect future subscriptions. Existing subscriptions keep their original terms."
      onClose={saving ? () => {} : onClose} size="wide">
      <form className="modal__body" onSubmit={submit} noValidate>
        {error && <Alert>{error}</Alert>}
        <FormField label="Plan name" error={fields.name?.[0]}>
          <Input value={form.name} maxLength="120" onChange={update("name")} />
        </FormField>
        <FormField label="Description (optional)" error={fields.description?.[0]}>
          <Textarea value={form.description} maxLength="1000" rows="3" onChange={update("description")} />
        </FormField>
        <div className="form-grid">
          <FormField label="Price amount" error={fields.priceAmount?.[0]}>
            <Input value={form.priceAmount} inputMode="decimal" placeholder="49.00" onChange={update("priceAmount")} />
          </FormField>
          <FormField label="Currency code" error={fields.currencyCode?.[0]}>
            <Input value={form.currencyCode} maxLength="3" autoCapitalize="characters" placeholder="USD" onChange={update("currencyCode")} />
          </FormField>
        </div>
        <FormField label="Duration in days" error={fields.durationDays?.[0]}>
          <Input value={form.durationDays} type="number" min="1" max="3650" step="1" onChange={update("durationDays")} />
        </FormField>
        <div className="form-actions">
          <Button variant="secondary" type="button" disabled={saving} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving..." : plan ? "Save changes" : "Create plan"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default PlanForm;
