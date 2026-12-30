import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input } from "../../components/ui/FormField.jsx";

function LoginPage() {
  const { user, login, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) return <Navigate to="/" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setFields({});
    try {
      await login(form);
      navigate(location.state?.from?.pathname || "/", { replace: true });
    } catch (requestError) {
      setError(requestError.message);
      setFields(requestError.fields || {});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand brand--center"><span className="brand__mark">GF</span><div><strong>GymFlow</strong><small>Management</small></div></div>
        <div className="auth-card__heading"><h1>Welcome back</h1><p>Sign in to your organization workspace.</p></div>
        {error && <Alert>{error}</Alert>}
        <form onSubmit={submit} noValidate>
          <FormField label="Email address" error={fields.email?.[0]}>
            <Input type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </FormField>
          <FormField label="Password" error={fields.password?.[0]}>
            <Input type="password" autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />
          </FormField>
          <Button className="button--block" type="submit" disabled={submitting}>{submitting ? "Signing in…" : "Sign in"}</Button>
        </form>
        <p style={{ marginTop: "1rem", textAlign: "center", fontSize: "0.9rem" }}>
          New gym owner? <Link to="/signup">Start free 14-day SaaS trial</Link>
        </p>
        <p style={{ marginTop: "0.5rem", textAlign: "center", fontSize: "0.85rem" }}>
          Platform Owner? <Link to="/super-admin/login">Super Admin HQ Login →</Link>
        </p>
      </section>
    </main>
  );
}

export default LoginPage;
