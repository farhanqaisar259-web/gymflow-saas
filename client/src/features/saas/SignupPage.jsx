import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Select } from "../../components/ui/FormField.jsx";
import { signupGym } from "./saas.api.js";

function SignupPage() {
  const { user, login, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    gymName: "",
    ownerName: "",
    email: "",
    phone: "",
    password: "",
    plan: "pro",
  });
  const [error, setError] = useState("");
  const [fields, setFields] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (!loading && user) return <Navigate to="/dashboard" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    setFields({});
    try {
      await signupGym(form);
      await login({ email: form.email, password: form.password });
      navigate("/gym-hub", { replace: true });
    } catch (err) {
      setError(err.message || "Could not create gym workspace.");
      setFields(err.fields || {});
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand brand--center">
          <span className="brand__mark">GF</span>
          <div><strong>GymFlow SaaS</strong><small>14-Day Free Trial</small></div>
        </div>
        <div className="auth-card__heading">
          <h1>Launch your gym</h1>
          <p>Create your gym workspace with all staff roles, POS, accounting & AI ready.</p>
        </div>
        {error && <Alert>{error}</Alert>}
        <form onSubmit={submit} noValidate>
          <FormField label="Gym name" error={fields.gymName?.[0]}>
            <Input value={form.gymName} onChange={(e) => setForm({ ...form, gymName: e.target.value })} placeholder="Iron Core Fitness" />
          </FormField>
          <FormField label="Owner full name" error={fields.ownerName?.[0]}>
            <Input value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} placeholder="Farhan Ali" />
          </FormField>
          <FormField label="Email address" error={fields.email?.[0]}>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="owner@ironcore.com" />
          </FormField>
          <FormField label="Phone (optional)" error={fields.phone?.[0]}>
            <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="03001234567" />
          </FormField>
          <FormField label="Password (min 12 chars)" error={fields.password?.[0]}>
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </FormField>
          <FormField label="SaaS Plan" error={fields.plan?.[0]}>
            <Select value={form.plan} onChange={(e) => setForm({ ...form, plan: e.target.value })}>
              <option value="starter">Starter — $29/mo (up to 150 members)</option>
              <option value="pro">Pro — $59/mo (POS, Trainers, Member Portal, AI)</option>
              <option value="enterprise">Enterprise — $119/mo (Full Accounting & HR)</option>
            </Select>
          </FormField>
          <Button className="button--block" type="submit" disabled={submitting}>
            {submitting ? "Creating workspace…" : "Start 14-day free trial"}
          </Button>
        </form>
        <p style={{ marginTop: "1rem", textAlign: "center", fontSize: "0.9rem" }}>
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  );
}

export default SignupPage;
