import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.js";

function PermissionRoute({ permission }) {
  const { hasPermission } = useAuth();
  const location = useLocation();
  if (!hasPermission(permission)) {
    return <Navigate to="/access-denied" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

export default PermissionRoute;
