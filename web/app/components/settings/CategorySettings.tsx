import { useState } from "react";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import type { Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import RoomHeader from "../shared/RoomHeader";
import {
  dangerButton,
  fieldLabel,
  panelBackButton,
  panelTitle,
  primaryButton,
  settingsContent,
  settingsForm,
} from "../../styles/shared";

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
      <RoomHeader style={{ gap: "var(--space-3)" }}>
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
            aria-label="Category name"
            style={styles.input}
          />
          {error && <p style={styles.error}>{error}</p>}
          <button type="submit" disabled={!isDirty || saving} style={{ ...styles.saveBtn, marginTop: "var(--space-4)" }}>
            {saving ? "Saving..." : "Save"}
          </button>
        </form>
        {!category.isSystem && (
          <div style={{ marginTop: "var(--space-7)", display: "flex", flexDirection: "column", gap: "var(--space-3)" }}>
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
  backBtn: panelBackButton,
  title: panelTitle,
  content: settingsContent,
  section: settingsForm,
  label: fieldLabel,
  input: {
    padding: "9px 12px",
    fontSize: "var(--font-size-md)",
    background: "var(--surface-0)",
  },
  saveBtn: { ...primaryButton, alignSelf: "flex-start" },
  deleteBtn: { ...dangerButton, alignSelf: "flex-start" },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
  },
};
