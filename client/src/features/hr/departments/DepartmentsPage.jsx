import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../../auth/AuthContext.js";
import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import ConfirmDialog from "../../../components/ui/ConfirmDialog.jsx";
import EmptyState from "../../../components/ui/EmptyState.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import { Input } from "../../../components/ui/FormField.jsx";
import LoadingState from "../../../components/ui/LoadingState.jsx";
import PageHeader from "../../../components/ui/PageHeader.jsx";
import { useToast } from "../../../components/ui/ToastContext.js";
import DepartmentDetailsModal from "./DepartmentDetailsModal.jsx";
import DepartmentForm from "./DepartmentForm.jsx";
import { changeDepartmentStatus, createDepartment, getDepartment, listDepartments,
  updateDepartment } from "./departments.api.js";

function DepartmentsPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [departments, setDepartments] = useState([]);
  const [loadedOrganizationId, setLoadedOrganizationId] = useState(null);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0 });
  const [query, setQuery] = useState({ page: "1", pageSize: "20", search: "",
    status: "", sort: "name", order: "asc" });
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewing, setViewing] = useState(null);
  const [formState, setFormState] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const requestVersion = useRef(0);

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    const organizationId = activeOrganizationId;
    const version = ++requestVersion.current;
    setLoading(true); setError("");
    try {
      const response = await listDepartments(organizationId, query);
      if (version !== requestVersion.current) return;
      setDepartments(response.data); setMeta(response.meta);
      setLoadedOrganizationId(organizationId);
    } catch (requestError) {
      if (version === requestVersion.current) setError(requestError.message);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [activeOrganizationId, query]);

  useEffect(() => {
    // The department register follows the selected organization and server query.
    // oxlint-disable-next-line react/set-state-in-effect
    load();
  }, [load]);

  const loadDetail = useCallback(async (departmentId,
    organizationId = activeOrganizationId) => {
    setViewing({ departmentId, organizationId, department: null, loading: true, error: "" });
    try {
      const response = await getDepartment(organizationId, departmentId);
      setViewing((current) => current?.departmentId === departmentId
        && current.organizationId === organizationId
        ? { ...current, department: response.data, loading: false } : current);
    } catch (requestError) {
      setViewing((current) => current?.departmentId === departmentId
        && current.organizationId === organizationId
        ? { ...current, error: requestError.message, loading: false } : current);
    }
  }, [activeOrganizationId]);

  const saveDepartment = async (data) => {
    const { organizationId, department } = formState;
    const response = department
      ? await updateDepartment(organizationId, department.id, data)
      : await createDepartment(organizationId, data);
    notify(department ? "Department updated." : "Department created.");
    setFormState(null);
    await load();
    setViewing({ departmentId: response.data.id, organizationId,
      department: response.data, loading: false, error: "" });
  };

  const requestStatus = (department, status) => {
    setViewing(null);
    setConfirmation({ department, status, organizationId: activeOrganizationId,
      busy: false, error: "" });
  };

  const confirmStatus = async () => {
    const action = confirmation;
    setConfirmation((current) => ({ ...current, busy: true, error: "" }));
    try {
      const response = await changeDepartmentStatus(action.organizationId,
        action.department.id, action.status);
      notify(`Department ${action.status === "active" ? "activated" : "deactivated"}.`);
      setConfirmation(null);
      setViewing({ departmentId: response.data.id, organizationId: action.organizationId,
        department: response.data, loading: false, error: "" });
      await load();
    } catch (requestError) {
      setConfirmation((current) => ({ ...current, busy: false,
        error: requestError.message }));
    }
  };

  const permissions = { create: hasPermission("hr.departments.create"),
    update: hasPermission("hr.departments.update"),
    status: hasPermission("hr.departments.status.manage") };
  const listLoading = loading || loadedOrganizationId !== activeOrganizationId;
  const visibleDepartments = loadedOrganizationId === activeOrganizationId ? departments : [];
  const visibleViewing = viewing?.organizationId === activeOrganizationId ? viewing : null;
  const visibleForm = formState?.organizationId === activeOrganizationId ? formState : null;
  const visibleConfirmation = confirmation?.organizationId === activeOrganizationId
    ? confirmation : null;
  const totalPages = Math.max(1, Math.ceil(meta.total / meta.pageSize));

  return <>
    <PageHeader eyebrow="Human resources" title="Departments"
      description="Organize gym staff into operational departments without deleting historical references."
      actions={permissions.create && <Button onClick={() => setFormState({ department: null,
        organizationId: activeOrganizationId })}>Create department</Button>} />
    <section className="panel">
      <div className="toolbar toolbar--wrap">
        <form className="search" onSubmit={(event) => { event.preventDefault();
          setQuery((current) => ({ ...current, page: "1", search: searchInput })); }}>
          <Input aria-label="Search departments" placeholder="Search code, name, or description..."
            value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          <Button variant="secondary" type="submit">Search</Button>
        </form>
        <div className="filter-group">
          <select className="control" aria-label="Filter by department status" value={query.status}
            onChange={(event) => setQuery((current) => ({ ...current, page: "1",
              status: event.target.value }))}>
            <option value="">All statuses</option><option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select className="control sort-select" aria-label="Sort departments"
            value={`${query.sort}:${query.order}`}
            onChange={(event) => { const [sort, order] = event.target.value.split(":");
              setQuery((current) => ({ ...current, page: "1", sort, order })); }}>
            <option value="name:asc">Name A-Z</option><option value="name:desc">Name Z-A</option>
            <option value="code:asc">Code A-Z</option><option value="created_at:desc">Newest first</option>
          </select>
        </div>
      </div>
      {listLoading ? <LoadingState label="Loading departments..." />
        : error ? <ErrorState message={error} onRetry={load} />
          : visibleDepartments.length === 0 ? <EmptyState
            title={query.search || query.status ? "No matching departments" : "No departments yet"}
            description={query.search || query.status ? "Try a different search or status filter."
              : "Create the first gym staff department."}
            action={!query.search && !query.status && permissions.create
              && <Button onClick={() => setFormState({ department: null,
                organizationId: activeOrganizationId })}>Create department</Button>} />
            : <div className="table-scroll"><table><thead><tr><th>Code</th>
              <th>Department</th><th>Description</th><th>Status</th>
              <th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{visibleDepartments.map((department) => <tr key={department.id}>
                <td data-label="Code"><strong>{department.code}</strong></td>
                <td data-label="Department">{department.name}</td>
                <td data-label="Description">{department.description || "—"}</td>
                <td data-label="Status"><Badge
                  tone={department.status === "active" ? "success" : "warning"}>
                  {department.status}</Badge></td>
                <td data-label="Actions"><div className="row-actions">
                  <Button variant="ghost" onClick={() => loadDetail(department.id)}>View</Button>
                  {permissions.update && <Button variant="ghost"
                    onClick={() => setFormState({ department,
                      organizationId: activeOrganizationId })}>Edit</Button>}
                </div></td>
              </tr>)}</tbody></table></div>}
      <div className="pagination"><span>Page {meta.page} of {totalPages} · {meta.total} departments</span>
        <div><Button variant="secondary" disabled={meta.page <= 1}
          onClick={() => setQuery((current) => ({ ...current,
            page: String(Number(current.page) - 1) }))}>Previous</Button>
        <Button variant="secondary" disabled={meta.page >= totalPages}
          onClick={() => setQuery((current) => ({ ...current,
            page: String(Number(current.page) + 1) }))}>Next</Button></div></div>
    </section>
    {visibleViewing && <DepartmentDetailsModal state={visibleViewing} permissions={permissions}
      onRetry={() => loadDetail(visibleViewing.departmentId, visibleViewing.organizationId)}
      onEdit={(department) => { setViewing(null); setFormState({ department,
        organizationId: activeOrganizationId }); }} onStatus={requestStatus}
      onClose={() => setViewing(null)} />}
    {visibleForm && <DepartmentForm department={visibleForm.department}
      onSave={saveDepartment} onClose={() => setFormState(null)} />}
    {visibleConfirmation && <ConfirmDialog
      title={`${visibleConfirmation.status === "active" ? "Activate" : "Deactivate"} department?`}
      description={visibleConfirmation.status === "active"
        ? `${visibleConfirmation.department.name} will become available for future HR assignments.`
        : `${visibleConfirmation.department.name} will be unavailable for future assignments but will remain in historical records.`}
      confirmLabel={visibleConfirmation.status === "active" ? "Activate" : "Deactivate"}
      tone={visibleConfirmation.status === "active" ? "primary" : "danger"}
      busy={visibleConfirmation.busy} error={visibleConfirmation.error}
      onConfirm={confirmStatus} onClose={() => setConfirmation(null)} />}
  </>;
}

export default DepartmentsPage;
