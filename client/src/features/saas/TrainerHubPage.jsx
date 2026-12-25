import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";

const Gym3DStudio = lazy(() => import("../../components/ui/Gym3DStudio.jsx"));
import { apiRequest } from "../../api/client.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Select } from "../../components/ui/FormField.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import { addProgressLog, createFitnessPlan, listFitnessPlans, listProgressLogs } from "./saas.api.js";

function TrainerHubPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [plans, setPlans] = useState([]);
  const [progressLogs, setProgressLogs] = useState([]);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [progressForm, setProgressForm] = useState({
    memberId: "",
    logDate: new Date().toISOString().slice(0, 10),
    weightKg: "",
    bodyFatPct: "",
    bmi: "",
    notes: "",
  });
  const [form, setForm] = useState({
    memberId: "",
    goal: "Muscle Gain",
    caloriesTarget: "2600",
    proteinTargetG: "150",
    workoutPlan: "Mon: Chest/Triceps\nTue: Back/Biceps\nWed: Rest/Cardio\nThu: Shoulders\nFri: Legs",
    dietPlan: "Breakfast: 4 Eggs + Oats + Banana\nLunch: Chicken + Rice + Salad\nDinner: Fish/Paneer + Veggies",
    notes: "",
  });

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    setError("");
    try {
      const [plansRes, membersRes, logsRes] = await Promise.all([
        listFitnessPlans(activeOrganizationId),
        apiRequest("/members?pageSize=100", { organizationId: activeOrganizationId }),
        listProgressLogs(activeOrganizationId),
      ]);
      setPlans(plansRes.data || []);
      setMembers(membersRes.data || []);
      setProgressLogs(logsRes.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => { void load(); }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await createFitnessPlan(activeOrganizationId, form);
      notify("Workout & Diet Plan assigned to member!");
      await load();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleProgressSubmit = async (e) => {
    e.preventDefault();
    try {
      await addProgressLog(activeOrganizationId, progressForm);
      notify("Member progress logged!");
      setProgressForm((prev) => ({ ...prev, weightKg: "", bodyFatPct: "", bmi: "", notes: "" }));
      await load();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Trainer Hub & Workout/Diet Plans</h1>
          <p>Assign personalized workout routines and nutrition targets to gym members.</p>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <Suspense fallback={null}>
        <Gym3DStudio />
      </Suspense>

      {hasPermission("trainer.plans.manage") && (
        <section className="card">
          <h2>Assign New Fitness Plan</h2>
          <form onSubmit={handleSubmit} className="stack">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "0.75rem" }}>
              <FormField label="Member">
                <Select value={form.memberId} onChange={(e) => setForm({ ...form, memberId: e.target.value })}>
                  <option value="">Select member…</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>#{m.member_number || m.id} — {m.first_name} {m.last_name}</option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Goal">
                <Select value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })}>
                  <option value="Muscle Gain">Muscle Gain</option>
                  <option value="Fat Loss">Fat Loss</option>
                  <option value="Strength & Conditioning">Strength & Conditioning</option>
                  <option value="General Fitness">General Fitness</option>
                </Select>
              </FormField>
              <FormField label="Daily Calories (kcal)">
                <Input type="number" value={form.caloriesTarget} onChange={(e) => setForm({ ...form, caloriesTarget: e.target.value })} />
              </FormField>
              <FormField label="Daily Protein (g)">
                <Input type="number" value={form.proteinTargetG} onChange={(e) => setForm({ ...form, proteinTargetG: e.target.value })} />
              </FormField>
            </div>
            <FormField label="Workout Plan">
              <textarea className="input" rows={4} value={form.workoutPlan} onChange={(e) => setForm({ ...form, workoutPlan: e.target.value })} />
            </FormField>
            <FormField label="Diet Plan">
              <textarea className="input" rows={4} value={form.dietPlan} onChange={(e) => setForm({ ...form, dietPlan: e.target.value })} />
            </FormField>
            <div>
              <Button type="submit">Assign Plan</Button>
            </div>
          </form>
        </section>
      )}

      <section className="card">
        <h2>Assigned Member Plans</h2>
        {loading ? <p>Loading plans…</p> : plans.length === 0 ? <p>No fitness plans assigned yet.</p> : (
          <div className="stack">
            {plans.map((p) => (
              <div key={p.id} className="card" style={{ border: "1px solid var(--border)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem" }}>
                  <strong>#{p.member_number || p.member_id} {p.member_name} — {p.goal}</strong>
                  <span className="badge badge--success">{p.calories_target || "—"} kcal | {p.protein_target_g || "—"}g protein</span>
                </div>
                <p style={{ fontSize: "0.85rem", opacity: 0.75 }}>Trainer: {p.trainer_name || "Staff"} • Status: {p.status}</p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "0.75rem", marginTop: "0.5rem" }}>
                  <div><strong>Workout:</strong><pre style={{ whiteSpace: "pre-wrap", margin: "0.25rem 0" }}>{p.workout_plan}</pre></div>
                  <div><strong>Diet:</strong><pre style={{ whiteSpace: "pre-wrap", margin: "0.25rem 0" }}>{p.diet_plan}</pre></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {hasPermission("trainer.plans.manage") && (
        <section className="card">
          <h2>Log Member Body Progress</h2>
          <form onSubmit={handleProgressSubmit} className="stack">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.75rem" }}>
              <FormField label="Member">
                <Select value={progressForm.memberId} onChange={(e) => setProgressForm({ ...progressForm, memberId: e.target.value })}>
                  <option value="">Select member…</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>#{m.member_number || m.id} — {m.first_name} {m.last_name}</option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Date">
                <Input type="date" value={progressForm.logDate} onChange={(e) => setProgressForm({ ...progressForm, logDate: e.target.value })} />
              </FormField>
              <FormField label="Weight (kg)">
                <Input type="number" step="0.1" value={progressForm.weightKg} onChange={(e) => setProgressForm({ ...progressForm, weightKg: e.target.value })} placeholder="74.5" />
              </FormField>
              <FormField label="Body Fat (%)">
                <Input type="number" step="0.1" value={progressForm.bodyFatPct} onChange={(e) => setProgressForm({ ...progressForm, bodyFatPct: e.target.value })} placeholder="16.2" />
              </FormField>
              <FormField label="BMI">
                <Input type="number" step="0.1" value={progressForm.bmi} onChange={(e) => setProgressForm({ ...progressForm, bmi: e.target.value })} placeholder="23.4" />
              </FormField>
            </div>
            <FormField label="Notes">
              <Input value={progressForm.notes} onChange={(e) => setProgressForm({ ...progressForm, notes: e.target.value })} placeholder="Strength up on bench press, waist -1cm" />
            </FormField>
            <div>
              <Button type="submit">Save Progress Log</Button>
            </div>
          </form>
        </section>
      )}

      <section className="card">
        <h2>Recent Member Progress Logs</h2>
        {progressLogs.length === 0 ? <p>No progress logs recorded yet.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Member</th>
                  <th>Weight (kg)</th>
                  <th>Body Fat (%)</th>
                  <th>BMI</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {progressLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{String(log.logDate).slice(0, 10)}</td>
                    <td><strong>#{log.memberNumber || log.memberId} {log.memberName}</strong></td>
                    <td>{log.weightKg}</td>
                    <td>{log.bodyFatPct ?? "—"}</td>
                    <td>{log.bmi ?? "—"}</td>
                    <td>{log.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default TrainerHubPage;
