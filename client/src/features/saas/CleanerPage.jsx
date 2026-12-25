import { useCallback, useEffect, useState } from "react";
import { useAuth } from "../../auth/AuthContext.js";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import { FormField, Input, Select } from "../../components/ui/FormField.jsx";
import { useToast } from "../../components/ui/ToastContext.js";
import { addCleaningTask, getCleanerShift, listCleaningTasks, toggleCleanerShift, updateCleaningTask } from "./saas.api.js";

function CleanerPage() {
  const { activeOrganizationId, hasPermission } = useAuth();
  const { notify } = useToast();
  const [tasks, setTasks] = useState([]);
  const [shift, setShift] = useState({ today: null, history: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [zoneName, setZoneName] = useState("");
  const [shiftLabel, setShiftLabel] = useState("Morning");
  const [notesById, setNotesById] = useState({});

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    setError("");
    try {
      const [tasksRes, shiftRes] = await Promise.all([
        listCleaningTasks(activeOrganizationId),
        getCleanerShift(activeOrganizationId),
      ]);
      setTasks(tasksRes.data || []);
      setShift(shiftRes.data || { today: null, history: [] });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => { void load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!zoneName.trim()) return;
    try {
      await addCleaningTask(activeOrganizationId, { zoneName, shiftLabel });
      setZoneName("");
      notify("Cleaning zone added.");
      await load();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleStatus = async (taskId, status) => {
    try {
      await updateCleaningTask(activeOrganizationId, taskId, {
        status,
        notes: notesById[taskId] ?? undefined,
      });
      notify(`Marked ${status.replace("_", " ")}`);
      await load();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const handleShift = async (action) => {
    try {
      const res = await toggleCleanerShift(activeOrganizationId, action);
      setShift(res.data || { today: null, history: [] });
      notify(action === "clock_in" ? "Shift clocked in!" : "Shift clocked out!");
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const completedCount = tasks.filter((t) => t.status === "completed").length;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Cleaner & Housekeeping Hub</h1>
          <p>Daily gym hygiene checklist — {completedCount} of {tasks.length} zones completed today.</p>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      <section className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
          <div>
            <h2>My Shift Attendance</h2>
            <p style={{ margin: 0, opacity: 0.8 }}>
              {shift.today
                ? `Clocked in: ${String(shift.today.clockedInAt).slice(11, 19)} UTC${shift.today.clockedOutAt ? ` • Clocked out: ${String(shift.today.clockedOutAt).slice(11, 19)} UTC` : " (Active)"}`
                : "You have not clocked in for today's shift yet."}
            </p>
          </div>
          {hasPermission("cleaner.tasks.manage") && (
            <div style={{ display: "flex", gap: "0.5rem" }}>
              {(!shift.today || shift.today.clockedOutAt) && (
                <Button onClick={() => handleShift("clock_in")}>Clock In Shift</Button>
              )}
              {shift.today && !shift.today.clockedOutAt && (
                <Button variant="secondary" onClick={() => handleShift("clock_out")}>Clock Out Shift</Button>
              )}
            </div>
          )}
        </div>
      </section>

      {hasPermission("cleaner.tasks.manage") && (
        <section className="card">
          <h2>Add Cleaning Zone</h2>
          <form className="inline-form" onSubmit={handleAdd} style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "flex-end" }}>
            <FormField label="Zone / Area">
              <Input value={zoneName} onChange={(e) => setZoneName(e.target.value)} placeholder="e.g. Steam Room & Showers" />
            </FormField>
            <FormField label="Shift">
              <Select value={shiftLabel} onChange={(e) => setShiftLabel(e.target.value)}>
                <option value="Morning">Morning</option>
                <option value="Afternoon">Afternoon</option>
                <option value="Evening">Evening</option>
              </Select>
            </FormField>
            <Button type="submit">Add Zone</Button>
          </form>
        </section>
      )}

      <section className="card">
        <h2>Today&apos;s Checklist</h2>
        {loading ? <p>Loading checklist…</p> : tasks.length === 0 ? <p>No cleaning tasks for today yet.</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Zone</th>
                  <th>Shift</th>
                  <th>Status</th>
                  <th>Notes</th>
                  <th>Completed By</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.zone_name}</strong></td>
                    <td>{t.shift_label}</td>
                    <td>
                      <span className={`badge badge--${t.status === "completed" ? "success" : t.status === "in_progress" ? "warning" : "neutral"}`}>
                        {t.status.replace("_", " ")}
                      </span>
                    </td>
                    <td>
                      <Input
                        value={notesById[t.id] ?? t.notes ?? ""}
                        onChange={(e) => setNotesById({ ...notesById, [t.id]: e.target.value })}
                        placeholder="Add hygiene note…"
                      />
                    </td>
                    <td>{t.completed_by_name || "—"}</td>
                    <td style={{ display: "flex", gap: "0.4rem" }}>
                      {t.status !== "in_progress" && t.status !== "completed" && (
                        <Button size="sm" variant="secondary" onClick={() => handleStatus(t.id, "in_progress")}>Start</Button>
                      )}
                      {t.status !== "completed" && (
                        <Button size="sm" onClick={() => handleStatus(t.id, "completed")}>Done</Button>
                      )}
                      {t.status === "completed" && (
                        <Button size="sm" variant="secondary" onClick={() => handleStatus(t.id, "pending")}>Reopen</Button>
                      )}
                    </td>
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

export default CleanerPage;
