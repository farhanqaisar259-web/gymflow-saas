import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import GymCurlLoader from "./GymCurlLoader.jsx";

function GlobalLoader() {
  const location = useLocation();
  const [pendingCount, setPendingCount] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);

  useEffect(() => {
    setRouteLoading(true);
    const timer = setTimeout(() => setRouteLoading(false), 320);
    return () => clearTimeout(timer);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleActivity = (event) => {
      const delta = Number(event?.detail?.delta || 0);
      setPendingCount((current) => Math.max(0, current + delta));
    };
    window.addEventListener("gym:activity", handleActivity);
    return () => window.removeEventListener("gym:activity", handleActivity);
  }, []);

  const active = routeLoading || pendingCount > 0;
  if (!active) return null;

  return (
    <>
      <div aria-hidden="true" className="gf-topbar">
        <span className="gf-topbar__bar" />
      </div>
      {pendingCount > 0 && (
        <div aria-live="polite" className="gf-pill-loader" role="status">
          <GymCurlLoader size="sm" />
          <span>Syncing…</span>
        </div>
      )}
    </>
  );
}

export default GlobalLoader;
