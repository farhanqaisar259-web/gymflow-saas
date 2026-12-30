import { createPortal } from "react-dom";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";

export default function PersonDetailsModal({ person, onClose, onAddRoleClick, onEditClick }) {
  if (!person) return null;

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: "700px", width: "100%" }}>
        <div className="modal__header">
          <div>
            <h3>{person.full_name || `${person.first_name} ${person.last_name}`}</h3>
            <span style={{ fontSize: "0.85rem", color: "var(--text-muted, #64748b)" }}>
              Person ID: {person.id}
            </span>
          </div>
          <button aria-label="Close modal" className="icon-button" onClick={onClose} type="button">✕</button>
        </div>

        <div className="modal__body" style={{ display: "grid", gap: "1.5rem" }}>
          {/* Identity & Contact Summary */}
          <div style={{ background: "var(--surface-color, #f8fafc)", padding: "1rem", borderRadius: "8px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <h4 style={{ margin: 0, fontSize: "1rem" }}>Shared Identity & Contact Info</h4>
              <Badge variant={person.status === "active" ? "success" : "secondary"}>
                {person.status}
              </Badge>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem", fontSize: "0.9rem" }}>
              <div><strong>Email:</strong> {person.email || "N/A"}</div>
              <div><strong>Phone:</strong> {person.phone || "N/A"}</div>
              <div><strong>Father Name:</strong> {person.father_name || "N/A"}</div>
              <div><strong>Date of Birth:</strong> {person.date_of_birth || "N/A"}</div>
              <div><strong>Gender:</strong> {person.gender || "N/A"}</div>
              <div><strong>Address:</strong> {person.address || "N/A"}</div>
            </div>
          </div>

          {/* Login Account Info */}
          <div style={{ background: "var(--surface-color, #f8fafc)", padding: "1rem", borderRadius: "8px" }}>
            <h4 style={{ margin: "0 0 0.75rem 0", fontSize: "1rem" }}>Authentication Account</h4>
            {person.user_id ? (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem", fontSize: "0.9rem" }}>
                <div><strong>Login Username:</strong> {person.username || "N/A"}</div>
                <div><strong>Account Email:</strong> {person.user_email || person.email}</div>
                <div><strong>Display Name:</strong> {person.user_display_name || person.full_name}</div>
              </div>
            ) : (
              <p style={{ margin: 0, fontSize: "0.9rem", color: "var(--text-muted, #64748b)" }}>
                No login user account provisioned. This person interacts with the gym without application login credentials.
              </p>
            )}
          </div>

          {/* Active Business Role Profiles */}
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
              <h4 style={{ margin: 0, fontSize: "1rem" }}>Business Role Profiles</h4>
              {onAddRoleClick && <Button size="small" onClick={onAddRoleClick}>+ Add Role Profile</Button>}
            </div>

            <div style={{ display: "grid", gap: "0.75rem" }}>
              {person.employeeProfile && (
                <div style={{ border: "1px solid var(--border-color, #e2e8f0)", padding: "0.75rem 1rem", borderRadius: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong>Staff Employee Profile</strong>
                    <Badge variant="info">{person.employeeProfile.status}</Badge>
                  </div>
                  <div style={{ fontSize: "0.85rem", color: "var(--text-muted, #64748b)", marginTop: "0.25rem" }}>
                    Title: {person.employeeProfile.job_title || "N/A"} | Department: {person.employeeProfile.department_name || "Unassigned"} | Code: {person.employeeProfile.employee_code || "N/A"} {person.employeeProfile.is_trainer ? "| (Trainer)" : ""}
                  </div>
                </div>
              )}

              {person.gymMemberProfile && (
                <div style={{ border: "1px solid var(--border-color, #e2e8f0)", padding: "0.75rem 1rem", borderRadius: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong>Gym Membership Profile</strong>
                    <Badge variant="success">{person.gymMemberProfile.status}</Badge>
                  </div>
                  <div style={{ fontSize: "0.85rem", color: "var(--text-muted, #64748b)", marginTop: "0.25rem" }}>
                    Member #{String(person.gymMemberProfile.member_number).padStart(6, "0")} | Joined: {person.gymMemberProfile.joined_on}
                  </div>
                </div>
              )}

              {person.customerProfile && (
                <div style={{ border: "1px solid var(--border-color, #e2e8f0)", padding: "0.75rem 1rem", borderRadius: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong>Retail Customer Profile</strong>
                    <Badge variant="secondary">{person.customerProfile.status}</Badge>
                  </div>
                  <div style={{ fontSize: "0.85rem", color: "var(--text-muted, #64748b)", marginTop: "0.25rem" }}>
                    Code: {person.customerProfile.customer_code || "N/A"}
                  </div>
                </div>
              )}

              {person.vendorProfile && (
                <div style={{ border: "1px solid var(--border-color, #e2e8f0)", padding: "0.75rem 1rem", borderRadius: "6px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong>Vendor Profile ({person.vendorProfile.vendor_type})</strong>
                    <Badge variant="warning">{person.vendorProfile.status}</Badge>
                  </div>
                  <div style={{ fontSize: "0.85rem", color: "var(--text-muted, #64748b)", marginTop: "0.25rem" }}>
                    Company: {person.vendorProfile.company_name} | Tax ID: {person.vendorProfile.tax_id || "N/A"}
                  </div>
                </div>
              )}

              {!person.employeeProfile && !person.gymMemberProfile && !person.customerProfile && !person.vendorProfile && (
                <p style={{ color: "var(--text-muted, #64748b)", fontSize: "0.9rem", margin: 0 }}>
                  No role profiles associated with this person yet. Click "Add Role Profile" to assign a role.
                </p>
              )}
            </div>
          </div>

          {/* Ledger Accounts Foundation */}
          <div>
            <h4 style={{ margin: "0 0 0.75rem 0", fontSize: "1rem" }}>Associated Financial Ledger Accounts</h4>
            {person.ledgers && person.ledgers.length > 0 ? (
              <div style={{ display: "grid", gap: "0.5rem" }}>
                {person.ledgers.map((ledger) => (
                  <div key={ledger.id} style={{ background: "var(--surface-color, #f8fafc)", padding: "0.5rem 0.75rem", borderRadius: "6px", display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}>
                    <span><strong>{ledger.code}</strong> - {ledger.name}</span>
                    <Badge variant="outline">{ledger.ledger_type}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <p style={{ color: "var(--text-muted, #64748b)", fontSize: "0.9rem", margin: 0 }}>
                No financial ledger account linked. Ledgers are created automatically when business role profiles are assigned.
              </p>
            )}
          </div>
        </div>

        <div className="modal__footer">
          {onEditClick && <Button variant="secondary" onClick={onEditClick}>Edit Details</Button>}
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
