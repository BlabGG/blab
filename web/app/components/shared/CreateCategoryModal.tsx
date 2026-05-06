import { useState } from "react";
import type { Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { modalCard, modalOverlay, primaryButton, secondaryButton } from "../../styles/shared";

interface Props {
  api: ScopedApi;
  onCreated: (c: Category) => void;
  onClose: () => void;
}

export default function CreateCategoryModal({ api, onCreated, onClose }: Props) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setError("");
    try {
      const category = await api.createCategory(trimmed);
      onCreated(category);
    } catch {
      setError("Failed to create category");
      setSaving(false);
    }
  };

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <h2 style={styles.title}>Create Category</h2>
        <form onSubmit={handleSubmit} style={styles.form}>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Category name"
            maxLength={64}
            aria-label="Category name"
            style={styles.input}
          />
          {error && <p style={styles.error}>{error}</p>}
          <div style={styles.actions}>
            <button type="button" onClick={onClose} style={styles.cancelBtn}>
              Cancel
            </button>
            <button type="submit" disabled={!name.trim() || saving} style={styles.createBtn}>
              {saving ? "Creating..." : "Create"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  backdrop: modalOverlay,
  modal: { ...modalCard, width: "var(--modal-width-sm)" },
  title: { fontSize: "var(--font-size-xl)", fontWeight: 700, color: "var(--text-strong)", marginBottom: "var(--space-4)" },
  form: { display: "flex", flexDirection: "column", gap: "var(--space-3)" },
  input: { padding: "9px 12px", fontSize: "var(--font-size-md)", background: "var(--surface-0)", width: "100%", boxSizing: "border-box" as const },
  error: { color: "var(--danger)", fontSize: "var(--font-size-sm)", margin: 0 },
  actions: { display: "flex", gap: "var(--space-2)", justifyContent: "flex-end", marginTop: "var(--space-1)" },
  cancelBtn: secondaryButton,
  createBtn: { ...primaryButton, padding: "8px 16px", fontWeight: 600 },
};
