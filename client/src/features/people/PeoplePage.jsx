import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { Input, Select } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import PageHeader from "../../components/ui/PageHeader.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import { addProfileToPerson, createPerson, getPerson, listPeople, updatePerson } from "./people.api.js";
import PersonFormModal from "./PersonFormModal.jsx";
import PersonDetailsModal from "./PersonDetailsModal.jsx";
import AddRoleModal from "./AddRoleModal.jsx";

export default function PeoplePage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [people, setPeople] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0 });
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState({ page: "1", pageSize: "20", search: "", status: "active", roleFilter: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formState, setFormState] = useState(null); // null, { person: null } or { person: obj }
  const [viewing, setViewing] = useState(null); // person details object or null
  const [addRoleState, setAddRoleState] = useState(null); // person object or null
  const requestVersion = useRef(0);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    try {
      const response = await listPeople(activeOrganizationId, query);
      if (version !== requestVersion.current) return;
      setPeople(response.data.items);
      setMeta({ page: Number(query.page), pageSize: Number(query.pageSize), total: response.data.total });
    } catch (err) {
      if (version === requestVersion.current) setError(err.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [activeOrganizationId, query]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setQuery((prev) => ({ ...prev, page: "1", search: searchInput }));
  };

  const handleSavePerson = async (formData) => {
    if (formState?.person) {
      await updatePerson(activeOrganizationId, formState.person.id, formData);
      notify("Person details updated successfully.");
    } else {
      await createPerson(activeOrganizationId, formData);
      notify("New person record created successfully.");
    }
    setFormState(null);
    await load();
  };

  const handleViewPerson = async (personId) => {
    try {
      const response = await getPerson(activeOrganizationId, personId);
      setViewing(response.data);
    } catch (err) {
      notify(err.message || "Failed to load person details.", "error");
    }
  };

  const handleAddRole = async (personId, roleData) => {
    await addProfileToPerson(activeOrganizationId, personId, roleData);
    notify("Role profile added successfully.");
    setAddRoleState(null);
    if (viewing && viewing.id === personId) {
      const updated = await getPerson(activeOrganizationId, personId);
      setViewing(updated.data);
    }
    await load();
  };

  if (loading && people.length === 0 && !query.search && !query.roleFilter) {
    return <LoadingState fullPage label="Loading people directory..." />;
  }

  return (
    <div className="page-shell">
      <PageHeader
        title="People & Shared Identities"
        description="Manage canonical person records, multi-role profiles (Member, Employee, Customer, Vendor), and user accounts."
        actions={
          hasPermission("people.create") && (
            <Button onClick={() => setFormState({ person: null })}>+ Add Person</Button>
          )
        }
      />

      <div className="filter-bar" style={{ display: "flex", gap: "1rem", marginBottom: "1.5rem", flexWrap: "wrap", alignItems: "center" }}>
        <form onSubmit={handleSearchSubmit} style={{ display: "flex", gap: "0.5rem", flex: 1, minWidth: "260px" }}>
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by name, email, phone..."
          />
          <Button type="submit" variant="secondary">Search</Button>
        </form>

        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
          <Select
            value={query.roleFilter}
            onChange={(e) => setQuery((prev) => ({ ...prev, page: "1", roleFilter: e.target.value }))}
          >
            <option value="">All Roles</option>
            <option value="member">Gym Member</option>
            <option value="employee">Employee</option>
            <option value="customer">Retail Customer</option>
            <option value="vendor">Vendor</option>
            <option value="user">User Account</option>
          </Select>

          <Select
            value={query.status}
            onChange={(e) => setQuery((prev) => ({ ...prev, page: "1", status: e.target.value }))}
          >
            <option value="active">Active Status</option>
            <option value="inactive">Inactive Status</option>
            <option value="archived">Archived Status</option>
          </Select>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading people directory..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : people.length === 0 ? (
        <EmptyState
          title="No People Records Found"
          description="Create your first person record or adjust search filters."
          action={
            hasPermission("people.create") && (
              <Button onClick={() => setFormState({ person: null })}>+ Add Person</Button>
            )
          }
        />
      ) : (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Full Name</th>
                <th>Contact Info</th>
                <th>User Account</th>
                <th>Active Roles</th>
                <th>Status</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.full_name || `${p.first_name} ${p.last_name}`}</strong>
                    {p.father_name && <div style={{ fontSize: "0.8rem", color: "var(--text-muted, #64748b)" }}>s/o {p.father_name}</div>}
                  </td>
                  <td>
                    <div>{p.email || "No Email"}</div>
                    {p.phone && <div style={{ fontSize: "0.8rem", color: "var(--text-muted, #64748b)" }}>{p.phone}</div>}
                  </td>
                  <td>
                    {p.user_id ? (
                      <Badge variant="success">Account Linked ({p.username || "user"})</Badge>
                    ) : (
                      <span style={{ fontSize: "0.85rem", color: "var(--text-muted, #64748b)" }}>No Login</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: "0.25rem", flexWrap: "wrap" }}>
                      {p.is_member && <Badge variant="info">Member</Badge>}
                      {p.is_employee && <Badge variant="primary">Employee</Badge>}
                      {p.is_customer && <Badge variant="secondary">Customer</Badge>}
                      {p.is_vendor && <Badge variant="warning">Vendor</Badge>}
                      {!p.is_member && !p.is_employee && !p.is_customer && !p.is_vendor && (
                        <span style={{ fontSize: "0.85rem", color: "var(--text-muted, #64748b)" }}>Person Only</span>
                      )}
                    </div>
                  </td>
                  <td>
                    <Badge variant={p.status === "active" ? "success" : "secondary"}>
                      {p.status}
                    </Badge>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                      <Button size="small" variant="secondary" onClick={() => handleViewPerson(p.id)}>
                        Details
                      </Button>
                      {hasPermission("people.create") && !(p.is_member && p.is_employee && p.is_customer && p.is_vendor) && (
                        <Button size="small" variant="outline" onClick={() => setAddRoleState(p)}>
                          + Add Role
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {meta.total > meta.pageSize && (
            <div className="pagination" style={{ display: "flex", justifyContent: "space-between", padding: "1rem 0", alignItems: "center" }}>
              <span>Showing {people.length} of {meta.total} people</span>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <Button
                  disabled={meta.page <= 1}
                  variant="secondary"
                  size="small"
                  onClick={() => setQuery((prev) => ({ ...prev, page: String(meta.page - 1) }))}
                >
                  Previous
                </Button>
                <Button
                  disabled={meta.page * meta.pageSize >= meta.total}
                  variant="secondary"
                  size="small"
                  onClick={() => setQuery((prev) => ({ ...prev, page: String(meta.page + 1) }))}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {formState && (
        <PersonFormModal
          person={formState.person}
          onClose={() => setFormState(null)}
          onSave={handleSavePerson}
        />
      )}

      {viewing && (
        <PersonDetailsModal
          person={viewing}
          onClose={() => setViewing(null)}
          onAddRoleClick={hasPermission("people.create") && !(viewing.gymMemberProfile && viewing.employeeProfile && viewing.customerProfile && viewing.vendorProfile) ? () => {
            setAddRoleState(viewing);
          } : undefined}
          onEditClick={hasPermission("people.update") ? () => {
            const pToEdit = viewing;
            setViewing(null);
            setFormState({ person: pToEdit });
          } : undefined}
        />
      )}

      {addRoleState && (
        <AddRoleModal
          person={addRoleState}
          onClose={() => setAddRoleState(null)}
          onAddRole={handleAddRole}
        />
      )}
    </div>
  );
}
