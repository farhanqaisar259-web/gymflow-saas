import { useState } from "react";
import Button from "../../components/ui/Button.jsx";
import FormField, { Input, Select, Textarea } from "../../components/ui/FormField.jsx";
import Modal from "../../components/ui/Modal.jsx";

export default function AddRoleModal({ person, onClose, onAddRole }) {
  const availableRoles = [
    !person.employeeProfile && ["employee", "Staff Employee Profile"],
    !person.gymMemberProfile && ["member", "Gym Member Profile"],
    !person.customerProfile && ["customer", "Retail Customer Profile"],
    !person.vendorProfile && ["vendor", "Vendor Profile"],
  ].filter(Boolean);
  const [roleType, setRoleType] = useState(availableRoles[0]?.[0] || "");
  const [jobTitle, setJobTitle] = useState("");
  const [employeeCode, setEmployeeCode] = useState("");
  const [employmentType, setEmploymentType] = useState("full_time");
  const [isTrainer, setIsTrainer] = useState(false);
  const [customerCode, setCustomerCode] = useState("");
  const [companyName, setCompanyName] = useState(person.full_name || `${person.first_name} ${person.last_name}`);
  const [taxId, setTaxId] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      let profileData = {};
      if (roleType === "employee") profileData = { jobTitle, employeeCode, employmentType, isTrainer };
      if (roleType === "customer") profileData = { customerCode, notes };
      if (roleType === "vendor") profileData = { companyName, taxId, notes };
      await onAddRole(person.id, { roleType, profileData });
    } catch (caught) {
      setError(caught.message || "Failed to add role profile.");
    } finally {
      setSubmitting(false);
    }
  };

  return <Modal
    title={`Add business role to ${person.full_name || `${person.first_name} ${person.last_name}`}`}
    description="Add another operational profile without duplicating this person's identity."
    onClose={onClose}
  >
    <form onSubmit={handleSubmit}>
      <div className="modal__body people-modal-grid">
        {error && <div className="alert alert--error" role="alert">{error}</div>}
        <FormField label="Select role to add" required>
          <Select value={roleType} onChange={(event) => setRoleType(event.target.value)}>
            {availableRoles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </FormField>
        {roleType === "employee" && <>
          <div className="people-modal-grid people-modal-grid--two">
            <FormField label="Job title"><Input value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} placeholder="e.g. Senior Trainer" /></FormField>
            <FormField label="Employee code"><Input value={employeeCode} onChange={(event) => setEmployeeCode(event.target.value)} placeholder="EMP-001" /></FormField>
          </div>
          <div className="people-modal-grid people-modal-grid--two">
            <FormField label="Employment type"><Select value={employmentType} onChange={(event) => setEmploymentType(event.target.value)}>
              <option value="full_time">Full Time</option><option value="part_time">Part Time</option>
              <option value="contract">Contract</option><option value="trainer">Trainer</option>
            </Select></FormField>
            <label className="people-modal-check"><input type="checkbox" checked={isTrainer} onChange={(event) => setIsTrainer(event.target.checked)} /> Is gym trainer</label>
          </div>
        </>}
        {roleType === "customer" && <FormField label="Customer code (optional)"><Input value={customerCode} onChange={(event) => setCustomerCode(event.target.value)} placeholder="CUST-100" /></FormField>}
        {roleType === "vendor" && <>
          <FormField label="Company or business name" required><Input value={companyName} onChange={(event) => setCompanyName(event.target.value)} /></FormField>
          <FormField label="Tax ID / NTN"><Input value={taxId} onChange={(event) => setTaxId(event.target.value)} placeholder="Tax identification number" /></FormField>
        </>}
        {(roleType === "customer" || roleType === "vendor") && <FormField label="Notes"><Textarea maxLength={1000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} /></FormField>}
        {roleType === "member" && <p className="muted">This creates an active Gym Member profile and links its customer receivable ledger to the existing identity.</p>}
      </div>
      <div className="modal__footer">
        <Button variant="secondary" onClick={onClose} type="button">Cancel</Button>
        <Button disabled={submitting || !roleType} type="submit">{submitting ? "Adding..." : "Add role"}</Button>
      </div>
    </form>
  </Modal>;
}
