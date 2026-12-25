import Badge from "../../../components/ui/Badge.jsx";
import Button from "../../../components/ui/Button.jsx";
import ErrorState from "../../../components/ui/ErrorState.jsx";
import LoadingState from "../../../components/ui/LoadingState.jsx";
import Modal from "../../../components/ui/Modal.jsx";

function DepartmentDetailsModal({ state, permissions, onRetry, onEdit, onStatus, onClose }) {
  const department = state.department;
  return <Modal title={department?.name || "Department"}
    description="Gym staff organizational department." onClose={onClose} size="wide">
    {state.loading ? <LoadingState label="Loading department..." />
      : state.error ? <ErrorState message={state.error} onRetry={onRetry} />
        : department && <div className="modal__body member-detail">
          <div className="member-detail__status"><Badge
            tone={department.status === "active" ? "success" : "warning"}>
            {department.status}
          </Badge></div>
          <section><h3>Department details</h3><dl className="detail-grid">
            <div className="detail-item"><dt>Code</dt><dd>{department.code}</dd></div>
            <div className="detail-item"><dt>Name</dt><dd>{department.name}</dd></div>
          </dl></section>
          {department.description && <section><h3>Description</h3>
            <p className="member-notes">{department.description}</p></section>}
          <div className="member-detail__actions">
            {permissions.update && <Button variant="secondary"
              onClick={() => onEdit(department)}>Edit department</Button>}
            {permissions.status && <Button
              variant={department.status === "active" ? "danger-ghost" : "secondary"}
              onClick={() => onStatus(department,
                department.status === "active" ? "inactive" : "active")}>
              {department.status === "active" ? "Deactivate department" : "Activate department"}
            </Button>}
          </div>
        </div>}
  </Modal>;
}

export default DepartmentDetailsModal;
