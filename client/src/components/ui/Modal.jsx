import { useEffect, useEffectEvent, useId, useRef } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon.jsx";

function Modal({ title, description, onClose, children, size = "default" }) {
  const closeButton = useRef(null);
  const dialog = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const close = useEffectEvent(onClose);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    closeButton.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab") return;
      const focusable = [...dialog.current.querySelectorAll(
        "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])"
      )];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, []);

  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        aria-describedby={description ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={`modal modal--${size}`}
        ref={dialog}
        role="dialog"
      >
        <header className="modal__header">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          <button ref={closeButton} className="icon-button" type="button" onClick={onClose} aria-label="Close dialog"><Icon name="close" /></button>
        </header>
        {children}
      </section>
    </div>,
    document.body
  );
}

export default Modal;
