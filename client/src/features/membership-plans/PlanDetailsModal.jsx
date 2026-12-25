import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import Modal from "../../components/ui/Modal.jsx";
import { formatPrice } from "./plan-format.js";

function PlanDetailsModal({ state, permissions, onRetry, onEdit, onStatus, onClose }) {
  const plan = state.plan;
  return (
    <Modal title={plan?.name || "Membership plan"}
      description="Plan terms used when assigning or renewing a membership."
      onClose={onClose} size="wide">
      {state.loading ? <LoadingState label="Loading plan..." />
        : state.error ? <ErrorState message={state.error} onRetry={onRetry} />
          : plan && <div className="modal__body member-detail">
            <div className="member-detail__status"><Badge tone={plan.status === "active" ? "success" : "warning"}>{plan.status}</Badge></div>
            <section><h3>Plan terms</h3><dl className="detail-grid">
              <div className="detail-item"><dt>Price</dt><dd>{formatPrice(plan.priceAmount, plan.currencyCode)}</dd></div>
              <div className="detail-item"><dt>Duration</dt><dd>{plan.durationDays} day{plan.durationDays === 1 ? "" : "s"}</dd></div>
            </dl></section>
            {plan.description && <section><h3>Description</h3><p className="member-notes">{plan.description}</p></section>}
            <div className="member-detail__actions">
              {permissions.update && <Button variant="secondary" onClick={() => onEdit(plan)}>Edit plan</Button>}
              {permissions.status && <Button variant={plan.status === "active" ? "danger-ghost" : "secondary"}
                onClick={() => onStatus(plan, plan.status === "active" ? "inactive" : "active")}>
                {plan.status === "active" ? "Deactivate plan" : "Activate plan"}
              </Button>}
            </div>
          </div>}
    </Modal>
  );
}

export default PlanDetailsModal;
