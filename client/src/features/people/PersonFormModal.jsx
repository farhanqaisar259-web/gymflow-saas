import { useState } from "react";
import { createPortal } from "react-dom";
import Button from "../../components/ui/Button.jsx";
import FormField, { Input, Select, Textarea } from "../../components/ui/FormField.jsx";

export default function PersonFormModal({ person = null, onClose, onSave }) {
  const [formData, setFormData] = useState({
    firstName: person?.first_name || person?.firstName || "",
    lastName: person?.last_name || person?.lastName || "",
    email: person?.email || "",
    phone: person?.phone || "",
    fatherName: person?.father_name || person?.fatherName || "",
    dateOfBirth: person?.date_of_birth || person?.dateOfBirth || "",
    gender: person?.gender || "",
    address: person?.address || "",
    notes: person?.notes || "",
    initialRole: "none",
    createAccount: false,
    username: "",
    password: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setFieldErrors({});

    try {
      await onSave(formData);
    } catch (err) {
      if (err.fields) {
        setFieldErrors(err.fields);
      } else {
        setError(err.message || "Failed to save person.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "650px", width: "100%" }}>
        <div className="modal__header">
          <h3>{person ? "Edit Person Profile" : "Create New Person"}</h3>
          <button aria-label="Close modal" className="icon-button" onClick={onClose} type="button">✕</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal__body" style={{ display: "grid", gap: "1rem" }}>
            {error && <div className="alert alert--error">{error}</div>}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <FormField error={fieldErrors.firstName?.[0]} label="First Name" required>
                <Input name="firstName" value={formData.firstName} onChange={handleChange} placeholder="e.g. John" required />
              </FormField>
              <FormField error={fieldErrors.lastName?.[0]} label="Last Name" required>
                <Input name="lastName" value={formData.lastName} onChange={handleChange} placeholder="e.g. Doe" required />
              </FormField>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
              <FormField error={fieldErrors.email?.[0]} label="Email Address">
                <Input name="email" type="email" value={formData.email} onChange={handleChange} placeholder="e.g. john@example.com" />
              </FormField>
              <FormField error={fieldErrors.phone?.[0]} label="Phone Number">
                <Input name="phone" value={formData.phone} onChange={handleChange} placeholder="e.g. 03001234567" />
              </FormField>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "1rem" }}>
              <FormField error={fieldErrors.fatherName?.[0]} label="Father Name">
                <Input name="fatherName" value={formData.fatherName} onChange={handleChange} placeholder="Father Name" />
              </FormField>
              <FormField error={fieldErrors.dateOfBirth?.[0]} label="Date of Birth">
                <Input name="dateOfBirth" type="date" value={formData.dateOfBirth} onChange={handleChange} />
              </FormField>
              <FormField error={fieldErrors.gender?.[0]} label="Gender">
                <Select name="gender" value={formData.gender} onChange={handleChange}>
                  <option value="">Select...</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </Select>
              </FormField>
            </div>

            <FormField error={fieldErrors.address?.[0]} label="Address">
              <Input name="address" value={formData.address} onChange={handleChange} placeholder="Street Address" />
            </FormField>

            <FormField error={fieldErrors.notes?.[0]} label="Notes / Comments">
              <Textarea name="notes" value={formData.notes} onChange={handleChange} rows={2} />
            </FormField>

            {!person && (
              <>
                <hr style={{ margin: "0.5rem 0", borderColor: "var(--border-color, #e2e8f0)" }} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                  <FormField label="Assign Initial Role">
                    <Select name="initialRole" value={formData.initialRole} onChange={handleChange}>
                      <option value="none">None (Person only)</option>
                      <option value="member">Gym Member</option>
                      <option value="employee">Staff Employee</option>
                      <option value="customer">Retail Customer</option>
                      <option value="vendor">Vendor</option>
                    </Select>
                  </FormField>

                  <div style={{ display: "flex", alignItems: "center", paddingTop: "1.5rem" }}>
                    <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", fontWeight: 500 }}>
                      <input name="createAccount" type="checkbox" checked={formData.createAccount} onChange={handleChange} />
                      Provision User Account
                    </label>
                  </div>
                </div>

                {formData.createAccount && (
                  <div style={{ background: "var(--surface-color, #f8fafc)", padding: "1rem", borderRadius: "8px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                    <FormField error={fieldErrors.username?.[0]} label="Username (Optional)">
                      <Input name="username" value={formData.username} onChange={handleChange} placeholder="johndoe" />
                    </FormField>
                    <FormField error={fieldErrors.password?.[0]} label="Password" required>
                      <Input name="password" type="password" value={formData.password} onChange={handleChange} placeholder="At least 8 chars" required />
                    </FormField>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="modal__footer">
            <Button variant="secondary" onClick={onClose} type="button">Cancel</Button>
            <Button disabled={submitting} type="submit">{submitting ? "Saving..." : person ? "Update Person" : "Create Person"}</Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
