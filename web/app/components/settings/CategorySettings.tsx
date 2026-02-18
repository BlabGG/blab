import { useState } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import type { Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import RoomHeader from "../shared/RoomHeader";

interface Props {
  api: ScopedApi;
  category: Category;
  onUpdated: (c: Category) => void;
  onDeleted: () => void;
  onClose: () => void;
}

export default function CategorySettings({ api, category, onUpdated, onDeleted, onClose }: Props) {
  const [name, setName] = useState(category.name);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const isDirty = name.trim() !== "" && name.trim() !== category.name;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api.updateCategory(category.id, { name: name.trim() });
      onUpdated(updated);
    } catch {
      setError("Failed to update category");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm(`Delete category "${category.name}"?`)) return;
    setDeleting(true);
    setError("");
    try {
      await api.deleteCategory(category.id);
      onDeleted();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete category";
      // Extract the server error message if available
      const match = msg.match(/:\s*({.+})/);
      if (match) {
        try {
          const body = JSON.parse(match[1]);
          setError(body.error || msg);
        } catch {
          setError(msg);
        }
      } else {
        setError(msg);
      }
      setDeleting(false);
    }
  };

  return (
    <div style={styles.container}>
      <RoomHeader style={{ gap: 12 }}>
        <button onClick={onClose} style={styles.backBtn} aria-label="Back">
          <ArrowLeftIcon style={{ width: 18, height: 18 }} />
        </button>
        <h2 style={styles.title}>{category.name} - Settings</h2>
      </RoomHeader>
      <div style={styles.content}>
        <form onSubmit={handleSubmit} style={styles.section}>
          <label style={styles.label}>Category Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={64}
            style={styles.input}
          />
          {error && <p style={styles.error}>{error}</p>}
          <button type="submit" disabled={!isDirty || saving} style={{ ...styles.saveBtn, marginTop: 16 }}>
            {saving ? "Saving..." : "Save"}
          </button>
        </form>
        {!category.isSystem && (
          <div style={{ marginTop: 32, display: "flex", flexDirection: "column", gap: 10 }}>
            <label style={{ ...styles.label, color: "var(--danger)" }}>Danger Zone</label>
            <button
              onClick={handleDelete}
              disabled={deleting}
              style={styles.deleteBtn}
            >
              {deleting ? "Deleting..." : "Delete Category"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    flex: 1,
    display: "flex",
    flexDirection: "column",
    overflow: "auto",
  },
  backBtn: {
    background: "var(--surface-2)",
    color: "var(--text-normal)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-sm)",
    width: 32,
    height: 32,
    padding: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    cursor: "pointer",
  },
  title: {
    fontSize: 17,
    fontWeight: 650,
    color: "var(--text-strong)",
    lineHeight: 1,
  },
  content: {
    padding: 24,
    maxWidth: 600,
  },
  section: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  label: {
    fontSize: 13,
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
  },
  input: {
    padding: "9px 12px",
    fontSize: 14,
    background: "var(--surface-0)",
  },
  saveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "10px 20px",
    fontSize: 14,
    fontWeight: 650,
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
    alignSelf: "flex-start",
  },
  deleteBtn: {
    background: "var(--danger)",
    color: "white",
    padding: "10px 20px",
    fontSize: 14,
    fontWeight: 650,
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
    border: "none",
    alignSelf: "flex-start",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
  },
};
