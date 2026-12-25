import { cloneElement, useId } from "react";

export function FormField({ label, error, hint, required = false, children }) {
  const generatedId = useId();
  const controlId = children.props.id || generatedId;
  const errorId = `${controlId}-error`;
  const hintId = `${controlId}-hint`;
  const describedBy = [children.props["aria-describedby"], hint ? hintId : null, error ? errorId : null]
    .filter(Boolean).join(" ") || undefined;
  return (
    <div className="form-field">
      <label htmlFor={controlId}>{label}{required && <span aria-hidden="true" className="required-indicator"> *</span>}</label>
      {cloneElement(children, {
        id: controlId,
        required: required || children.props.required,
        "aria-invalid": error ? "true" : undefined,
        "aria-describedby": describedBy,
      })}
      {hint && <span className="field-hint" id={hintId}>{hint}</span>}
      {error && <span className="field-error" id={errorId}>{error}</span>}
    </div>
  );
}

export function Input(props) {
  return <input className="control" {...props} />;
}

export function Textarea(props) {
  return <textarea className="control" {...props} />;
}

export function Select(props) {
  return <select className="control" {...props} />;
}

export default FormField;
