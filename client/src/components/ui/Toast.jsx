import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ToastContext } from "./ToastContext.js";

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timeout = useRef(null);
  useEffect(() => () => window.clearTimeout(timeout.current), []);
  const notify = useCallback((message, variant = "success") => {
    window.clearTimeout(timeout.current);
    setToast({ message, variant });
    timeout.current = window.setTimeout(() => setToast(null), 3500);
  }, []);
  const value = useMemo(() => ({ notify }), [notify]);
  return <ToastContext.Provider value={value}>{children}{toast && <div className={`toast toast--${toast.variant}`} role="status">{toast.message}</div>}</ToastContext.Provider>;
}
