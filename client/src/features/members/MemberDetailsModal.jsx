import Badge from "../../components/ui/Badge.jsx";
import Button from "../../components/ui/Button.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import Modal from "../../components/ui/Modal.jsx";
import MemberSubscriptions from "../subscriptions/MemberSubscriptions.jsx";
import MemberAttendance from "../attendance/MemberAttendance.jsx";

function formatDate(value) {
  if (!value) return "Not provided";
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" });
}

function Detail({ label, children }) {
  return <div className="detail-item"><dt>{label}</dt><dd>{children || "Not provided"}</dd></div>;
}

function MemberDetailsModal({ state, permissions, organizationId,
  onRetry, onEdit, onStatus, onArchive, onAssign, onRenew, onCancelSubscription, onClose }) {
  const member = state.member;
  return (
    <Modal title={member?.fullName || "Member profile"} description={member ? `Gym member #${member.memberNumber}` : "Loading member information."} onClose={onClose} size="wide">
      {state.loading ? <LoadingState label="Loading member..." /> : state.error ? <ErrorState message={state.error} onRetry={onRetry} /> : member && (
        <div className="modal__body member-detail">
          <div className="member-detail__status"><Badge tone={member.status === "active" ? "success" : member.status === "inactive" ? "warning" : "neutral"}>{member.status}</Badge><span>Joined {formatDate(member.joinedOn)}</span></div>
          <section><h3>Contact information</h3><dl className="detail-grid"><Detail label="Email">{member.email}</Detail><Detail label="Phone">{member.phone}</Detail><Detail label="Date of birth">{formatDate(member.dateOfBirth)}</Detail><Detail label="Member number">#{member.memberNumber}</Detail></dl></section>
          <section><h3>Emergency contact</h3><dl className="detail-grid"><Detail label="Name">{member.emergencyContactName}</Detail><Detail label="Phone">{member.emergencyContactPhone}</Detail></dl></section>
          {member.notes && <section><h3>Internal notes</h3><p className="member-notes">{member.notes}</p></section>}
          <section><h3>Record history</h3><dl className="detail-grid"><Detail label="Created by">{member.createdByName || "System"}</Detail><Detail label="Last updated by">{member.updatedByName || "System"}</Detail></dl></section>
          {permissions.subscriptionsRead && <MemberSubscriptions member={member}
            organizationId={organizationId} permissions={{
              create: permissions.subscriptionsCreate,
              renew: permissions.subscriptionsRenew,
              cancel: permissions.subscriptionsCancel,
            }} onAssign={onAssign} onRenew={onRenew} onCancel={onCancelSubscription} />}
          {permissions.attendanceRead && <MemberAttendance key={`${organizationId}:${member.id}`}
            organizationId={organizationId} memberId={member.id} />}
          <div className="member-detail__actions">
            {member.status !== "archived" && permissions.update && <Button variant="secondary" onClick={() => onEdit(member)}>Edit profile</Button>}
            {member.status !== "archived" && permissions.status && <Button variant="secondary" onClick={() => onStatus(member, member.status === "active" ? "inactive" : "active")}>{member.status === "active" ? "Set inactive" : "Activate"}</Button>}
            {member.status !== "archived" && permissions.archive && <Button variant="danger-ghost" onClick={() => onArchive(member)}>Archive member</Button>}
          </div>
        </div>
      )}
    </Modal>
  );
}

export default MemberDetailsModal;
