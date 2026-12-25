import { useCallback, useEffect, useState } from "react";
import Alert from "../../components/ui/Alert.jsx";
import Button from "../../components/ui/Button.jsx";
import ConfirmDialog from "../../components/ui/ConfirmDialog.jsx";
import Icon from "../../components/ui/Icon.jsx";
import LoadingState from "../../components/ui/LoadingState.jsx";
import Modal from "../../components/ui/Modal.jsx";
import {
  clearAiMemories,
  createAiMemory,
  deleteAiMemory,
  listAiMemories,
  updateAiMemory,
} from "./ai.api.js";

const CATEGORY_OPTIONS = [
  { value: "profile", label: "Profile" },
  { value: "preferences", label: "Preferences" },
  { value: "goals", label: "Goals" },
  { value: "routines", label: "Routines" },
  { value: "interests", label: "Interests" },
  { value: "context", label: "Context" },
  { value: "ai_preferences", label: "AI Preferences" },
];

export function MemoryManagerModal({ organizationId, onClose }) {
  const [memories, setMemories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [formCategory, setFormCategory] = useState("profile");
  const [formKey, setFormKey] = useState("");
  const [formValue, setFormValue] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  const [formError, setFormError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [clearError, setClearError] = useState("");

  const loadMemories = useCallback(async () => {
    if (!organizationId) return;
    setLoading(true);
    setError("");
    try {
      const categoryParam = selectedCategory !== "all" ? selectedCategory : undefined;
      const data = await listAiMemories(organizationId, { category: categoryParam });
      setMemories(data);
    } catch (err) {
      setError(err.message || "Failed to load personal memories.");
    } finally {
      setLoading(false);
    }
  }, [organizationId, selectedCategory]);

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void loadMemories();
  }, [loadMemories]);

  const openAddForm = () => {
    setEditingId(null);
    setFormCategory("profile");
    setFormKey("");
    setFormValue("");
    setFormError("");
    setFormOpen(true);
  };

  const openEditForm = (memory) => {
    setEditingId(memory.id);
    setFormCategory(memory.category);
    setFormKey(memory.memoryKey);
    setFormValue(memory.memoryValue);
    setFormError("");
    setFormOpen(true);
  };

  const handleSaveMemory = async () => {
    const key = formKey.trim();
    const val = formValue.trim();
    if (!key || !val) {
      setFormError("Both title and description are required.");
      return;
    }

    setFormBusy(true);
    setFormError("");
    try {
      if (editingId) {
        await updateAiMemory(organizationId, editingId, {
          category: formCategory,
          memoryKey: key,
          memoryValue: val,
        });
      } else {
        await createAiMemory(organizationId, {
          category: formCategory,
          memoryKey: key,
          memoryValue: val,
        });
      }
      setFormOpen(false);
      void loadMemories();
    } catch (err) {
      setFormError(err.message || "Failed to save memory.");
    } finally {
      setFormBusy(false);
    }
  };

  const handleDeleteMemory = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await deleteAiMemory(organizationId, deleteTarget.id);
      setDeleteTarget(null);
      void loadMemories();
    } catch (err) {
      setDeleteError(err.message || "Failed to delete memory.");
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleClearAll = async () => {
    setClearBusy(true);
    setClearError("");
    try {
      await clearAiMemories(organizationId);
      setClearConfirmOpen(false);
      void loadMemories();
    } catch (err) {
      setClearError(err.message || "Failed to clear memories.");
    } finally {
      setClearBusy(false);
    }
  };

  return (
    <Modal
      description="View, edit, or delete what Personal AI remembers across your conversations."
      onClose={onClose}
      title="Personal AI Memory"
    >
      <div className="memory-manager">
        {error && <Alert tone="danger">{error}</Alert>}

        <div className="memory-manager__header">
          <div className="memory-manager__categories">
            <button
              className={selectedCategory === "all" ? "chip chip--active" : "chip"}
              onClick={() => setSelectedCategory("all")}
              type="button"
            >
              All ({memories.length})
            </button>
            {CATEGORY_OPTIONS.map((cat) => (
              <button
                className={selectedCategory === cat.value ? "chip chip--active" : "chip"}
                key={cat.value}
                onClick={() => setSelectedCategory(cat.value)}
                type="button"
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="memory-manager__actions">
            <Button onClick={openAddForm} variant="secondary">
              <Icon name="plus" size={16} /> Add Memory
            </Button>
            {memories.length > 0 && (
              <Button onClick={() => setClearConfirmOpen(true)} variant="secondary">
                <Icon name="trash" size={16} /> Clear All
              </Button>
            )}
          </div>
        </div>

        {formOpen && (
          <div className="memory-manager__form-panel">
            <h3>{editingId ? "Edit Memory" : "Add New Memory"}</h3>
            {formError && <Alert tone="danger">{formError}</Alert>}
            <div className="memory-manager__form-grid">
              <label className="form-field">
                Category
                <select
                  className="control"
                  disabled={formBusy}
                  onChange={(e) => setFormCategory(e.target.value)}
                  value={formCategory}
                >
                  {CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat.value} value={cat.value}>{cat.label}</option>
                  ))}
                </select>
              </label>

              <label className="form-field">
                Title / Key
                <input
                  className="control"
                  disabled={formBusy}
                  maxLength={120}
                  onChange={(e) => setFormKey(e.target.value)}
                  placeholder="e.g. Fitness Goal, Preferred Stance, Answer Format"
                  value={formKey}
                />
              </label>

              <label className="form-field form-field--full">
                Description / Value
                <textarea
                  className="control"
                  disabled={formBusy}
                  maxLength={1000}
                  onChange={(e) => setFormValue(e.target.value)}
                  placeholder="e.g. Wants to lose weight and train 4 times per week with concise explanations"
                  rows={2}
                  value={formValue}
                />
              </label>
            </div>

            <div className="form-actions form-actions--flush">
              <Button disabled={formBusy} onClick={() => setFormOpen(false)} variant="secondary">
                Cancel
              </Button>
              <Button disabled={formBusy || !formKey.trim() || !formValue.trim()} onClick={handleSaveMemory}>
                {formBusy ? "Saving..." : editingId ? "Update Memory" : "Save Memory"}
              </Button>
            </div>
          </div>
        )}

        {loading ? (
          <LoadingState label="Loading personal memories..." />
        ) : !memories.length ? (
          <div className="memory-manager__empty">
            <Icon name="sparkles" size={28} />
            <strong>No memories saved yet</strong>
            <span>Personal AI can remember your goals, preferences, and context to personalize future responses.</span>
          </div>
        ) : (
          <ul className="memory-manager__list">
            {memories.map((mem) => (
              <li className="memory-card" key={mem.id}>
                <div className="memory-card__header">
                  <span className="memory-card__category">{mem.category}</span>
                  <strong>{mem.memoryKey}</strong>
                  <span className="memory-card__source">{mem.source === "auto_extracted" ? "Auto" : "Explicit"}</span>
                </div>
                <p className="memory-card__value">{mem.memoryValue}</p>
                <div className="memory-card__footer">
                  <small>{new Date(mem.updatedAt || mem.createdAt).toLocaleDateString()}</small>
                  <div className="memory-card__actions">
                    <button
                      aria-label={`Edit ${mem.memoryKey}`}
                      className="icon-button"
                      onClick={() => openEditForm(mem)}
                      type="button"
                    >
                      <Icon name="edit" size={15} />
                    </button>
                    <button
                      aria-label={`Delete ${mem.memoryKey}`}
                      className="icon-button"
                      onClick={() => setDeleteTarget(mem)}
                      type="button"
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {deleteTarget && (
          <ConfirmDialog
            busy={deleteBusy}
            confirmLabel="Delete Memory"
            description={`Are you sure you want to delete "${deleteTarget.memoryKey}"? Personal AI will no longer use this information.`}
            error={deleteError}
            onClose={() => setDeleteTarget(null)}
            onConfirm={handleDeleteMemory}
            title="Delete Memory"
            tone="danger"
          />
        )}

        {clearConfirmOpen && (
          <ConfirmDialog
            busy={clearBusy}
            confirmLabel="Clear All Memories"
            description="Are you sure you want to delete all personal memories? This action cannot be undone."
            error={clearError}
            onClose={() => setClearConfirmOpen(false)}
            onConfirm={handleClearAll}
            title="Clear All Personal Memories?"
            tone="danger"
          />
        )}
      </div>
    </Modal>
  );
}

export default MemoryManagerModal;
