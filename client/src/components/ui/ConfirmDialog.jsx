import Alert from "./Alert.jsx";
import Button from "./Button.jsx";
import Modal from "./Modal.jsx";

function ConfirmDialog({ title, description, confirmLabel, tone = "primary", busy, error, onConfirm, onClose }) {
  return (
    <Modal title={title} description={description} onClose={busy ? () => {} : onClose}>
      <div className="modal__body">
        {error && <Alert>{error}</Alert>}
        <div className="form-actions form-actions--flush">
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button variant={tone} disabled={busy} onClick={onConfirm}>{busy ? "Working..." : confirmLabel}</Button>
        </div>
      </div>
    </Modal>
  );
}

export default ConfirmDialog;
