import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Button from "../../components/ui/Button.jsx";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import FormField, { Input } from "../../components/ui/FormField.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import { createCatalog, listCatalog, listEmployees } from "./operations.api.js";

export default function HrOperationsPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [employees, setEmployees] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({ code: "", name: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [employeeResult, designationResult] = await Promise.all([
        listEmployees(activeOrganizationId, { search }),
        listCatalog(activeOrganizationId, "designations"),
      ]);
      setEmployees(employeeResult.data);
      setDesignations(designationResult.data);
    } catch (caught) {
      setError(caught.message || "Human resources data could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, search]);

  useEffect(() => {
    if (!activeOrganizationId) return undefined;
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [activeOrganizationId, load]);

  const createDesignation = async (event) => {
    event.preventDefault();
    try {
      await createCatalog(activeOrganizationId, "designations", form);
      setForm({ code: "", name: "" });
      notify("Designation created.", "success");
      await load();
    } catch (caught) {
      notify(caught.message, "error");
    }
  };

  if (loading && employees.length === 0 && !search) {
    return <LoadingState fullPage label="Loading employee records..." />;
  }

  return <div className="stack">
    <header className="page-heading"><div><p className="eyebrow">Human resources</p><h1>Employees & organization</h1><p>Shared-identity employees, designations, attendance, leave, payroll and loan operations.</p></div></header>
    {loading ? <section className="panel"><LoadingState label="Loading employee records..." /></section> : error ?
      <section className="panel"><ErrorState message={error} onRetry={load} /></section> : <>
      <section className="panel">
        <div className="panel__header"><h2>Employee directory</h2><form className="search" onSubmit={(event) => { event.preventDefault(); load(); }}><Input aria-label="Search employees" placeholder="Search name or code" value={search} onChange={(event) => setSearch(event.target.value)} /><Button type="submit" variant="secondary">Search</Button></form></div>
        {employees.length === 0 ? <EmptyState title="No employees found" description={search ? "Try a different name or employee code." : "Employee profiles will appear here."} /> :
          <div className="table-scroll"><table><thead><tr><th>Code</th><th>Employee</th><th>Department</th><th>Designation</th><th>Status</th></tr></thead><tbody>{employees.map((employee) =>
            <tr key={employee.id}><td data-label="Code">{employee.employee_code || "—"}</td><td data-label="Employee"><strong>{employee.full_name}</strong><small className="table-subtitle">{employee.email || "No email"}</small></td><td data-label="Department">{employee.department_name || "—"}</td><td data-label="Designation">{employee.designation_name || employee.job_title || "—"}</td><td data-label="Status">{employee.status}</td></tr>)}</tbody></table></div>}
      </section>
      <section className="panel">
        <div className="panel__header"><h2>Designations</h2></div>
        {hasPermission("hr.employees.manage") && <form className="form-grid panel-form" onSubmit={createDesignation}>
          <FormField label="Code" required><Input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} /></FormField>
          <FormField label="Name" required><Input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></FormField>
          <Button type="submit">Create designation</Button>
        </form>}
        {designations.length === 0 ? <EmptyState title="No designations" description="Create the first designation to organize employee roles." /> :
          <div className="table-scroll"><table><thead><tr><th>Code</th><th>Name</th><th>Status</th></tr></thead><tbody>{designations.map((designation) =>
            <tr key={designation.id}><td data-label="Code">{designation.code}</td><td data-label="Name">{designation.name}</td><td data-label="Status">{designation.status}</td></tr>)}</tbody></table></div>}
      </section>
    </>}
  </div>;
}
