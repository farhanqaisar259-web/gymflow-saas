import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";

function SuperAdminLoginPage() {
  const { user, login, logout, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user?.isSuperAdmin) return <Navigate to="/super-admin" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setFields({});
    try {
      const data = await login(form);
      if (!data?.user?.isSuperAdmin) {
        await logout();
        setError("This account does not have Super Admin platform privileges.");
        return;
      }
      navigate("/super-admin", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
      setFields(requestError.fields || {});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page" style={{ background: "radial-gradient(circle at top, #1e1b4b 0%, #09090b 75%)" }}>
      <section className="auth-card" style={{ borderColor: "rgba(99, 102, 241, 0.35)" }}>
        <div className="brand brand--center">
          <span className="brand__mark" style={{ background: "linear-gradient(135deg, #4f46e5, #06b6d4)" }}>SA</span>
          <div>
            <strong>GymFlow Platform</strong>
            <small>Super Admin HQ</small>
          </div>
        </div>
        <div className="auth-card__heading">
          <h1>Super Admin Sign In</h1>
          <p>Manage all gym organizations, owners, plans, and platform users.</p>
        </div>
        {error && <Alert>{error}</Alert>}
        <form onSubmit={submit} noValidate>
          <FormField label="Super Admin Email" error={fields.email?.[0]}>
            <Input
              type="email"
              autoComplete="email"
              placeholder="farhanqaisar259@gmail.com"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </FormField>
          <FormField label="Password" error={fields.password?.[0]}>
            <Input
              type="password"
              autoComplete="current-password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
            />
          </FormField>
          <Button className="button--block" type="submit" disabled={submitting}>
            {submitting ? "Verifying Super Admin…" : "Enter Super Admin HQ"}
          </Button>
        </form>
        <p style={{ marginTop: "1rem", textAlign: "center", fontSize: "0.9rem" }}>
          Gym staff or member? <Link to="/login">Standard Workspace Login</Link>
        </p>
      </section>
    </main>
  );
}

export default SuperAdminLoginPage;
