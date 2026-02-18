import { useState } from "react";
import type { Category } from "../types";
import { createCategory } from "../api/client";

interface Props {
  onCreated: (c: Category) => void;
  onClose: () => void;
}

export default function CreateCategoryModal({ onCreated, onClose }: Props) {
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
      const category = await createCategory(trimmed);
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
  backdrop: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.5)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 300,
  },
  modal: {
    background: "var(--surface-overlay)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius)",
    padding: 24,
    width: 340,
    boxShadow: "var(--shadow-2)",
  },
  title: {
    fontSize: 18,
    fontWeight: 700,
    color: "var(--text-strong)",
    marginBottom: 16,
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  input: {
    padding: "9px 12px",
    fontSize: 14,
    background: "var(--surface-0)",
    width: "100%",
    boxSizing: "border-box" as const,
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
    margin: 0,
  },
  actions: {
    display: "flex",
    gap: 8,
    justifyContent: "flex-end",
    marginTop: 4,
  },
  cancelBtn: {
    background: "var(--surface-2)",
    color: "var(--text-muted)",
    border: "1px solid var(--border-strong)",
    padding: "8px 16px",
    fontSize: 14,
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
  },
  createBtn: {
    background: "var(--accent)",
    color: "white",
    border: "none",
    padding: "8px 16px",
    fontSize: 14,
    fontWeight: 600,
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
  },
};
