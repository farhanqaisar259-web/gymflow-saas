import { Link, useLocation } from "react-router-dom";

function AccessDeniedPage() {
  const location = useLocation();
  return (
    <section className="state state--page">
      <div className="state__icon">!</div>
      <h1>Access denied</h1>
      <p>You do not have permission to open {location.state?.from?.pathname || "that page"}.</p>
      <Link className="button button--primary" to="/dashboard">Return to dashboard</Link>
    </section>
  );
}

export default AccessDeniedPage;
