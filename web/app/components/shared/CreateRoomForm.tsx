import { useState } from "react";
import { HashtagIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import type { Room, Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { fieldLabel, modalCard, modalOverlay, primaryButton, secondaryButton } from "../../styles/shared";

interface Props {
  api: ScopedApi;
  categories: Category[];
  defaultCategoryId?: string;
  onCreated: (room: Room) => void;
  onClose: () => void;
}

export default function CreateRoomForm({ api, categories, defaultCategoryId, onCreated, onClose }: Props) {
  const [name, setName] = useState("");
  const [type, setType] = useState<"text" | "voice">("text");
  const [categoryId, setCategoryId] = useState(defaultCategoryId || (categories[0]?.id ?? ""));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setError("");
    try {
      const room = await api.createRoom(trimmed, type, categoryId || undefined);
      onCreated(room);
    } catch {
      setError("Failed to create channel");
      setSaving(false);
    }
  };

  return (
    <div style={styles.backdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <h2 style={styles.title}>Create Channel</h2>
        <form onSubmit={handleSubmit} style={styles.form}>
          <div>
            <label style={styles.label}>Channel Type</label>
            <div style={styles.typeRow}>
              <button
                type="button"
                onClick={() => setType("text")}
                style={{
                  ...styles.typeBtn,
                  background: type === "text" ? "var(--accent)" : "var(--surface-2)",
                  color: type === "text" ? "white" : "var(--text-muted)",
                  borderColor: type === "text" ? "var(--accent)" : "var(--border)",
                }}
              >
                <HashtagIcon style={{ width: 14, height: 14 }} />
                Text
              </button>
              <button
                type="button"
                onClick={() => setType("voice")}
                style={{
                  ...styles.typeBtn,
                  background: type === "voice" ? "var(--accent)" : "var(--surface-2)",
                  color: type === "voice" ? "white" : "var(--text-muted)",
                  borderColor: type === "voice" ? "var(--accent)" : "var(--border)",
                }}
              >
                <SpeakerWaveIcon style={{ width: 14, height: 14 }} />
                Voice
              </button>
            </div>
          </div>
          <div>
            <label style={styles.label}>Channel Name</label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="new-channel"
              maxLength={48}
              aria-label="Channel name"
              style={styles.input}
            />
          </div>
          {categories.length > 0 && (
            <div>
              <label style={styles.label}>Category</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                style={styles.input}
                aria-label="Category"
              >
                <option value="">— No category —</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          )}
          {error && <p style={styles.error}>{error}</p>}
          <div style={styles.actions}>
            <button type="button" onClick={onClose} style={styles.cancelBtn}>
              Cancel
            </button>
            <button type="submit" disabled={!name.trim() || saving} style={styles.createBtn}>
              {saving ? "Creating..." : "Create Channel"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  backdrop: modalOverlay,
  modal: { ...modalCard, width: "var(--modal-width-md)" },
  title: { fontSize: "var(--font-size-xl)", fontWeight: 700, color: "var(--text-strong)", marginBottom: "var(--space-4)" },
  form: { display: "flex", flexDirection: "column", gap: "14px" },
  label: { ...fieldLabel, marginBottom: 6 },
  typeRow: { display: "flex", gap: "var(--space-2)" },
  typeBtn: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 12px", fontSize: "var(--font-size-sm)", fontWeight: 600, borderRadius: "var(--radius-sm)", border: "1px solid", cursor: "pointer", transition: "background var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard)" },
  input: { width: "100%", padding: "9px 12px", fontSize: "var(--font-size-md)", background: "var(--surface-0)", boxSizing: "border-box" as const },
  error: { color: "var(--danger)", fontSize: "var(--font-size-sm)", margin: 0 },
  actions: { display: "flex", gap: "var(--space-2)", justifyContent: "flex-end", marginTop: "var(--space-1)" },
  cancelBtn: secondaryButton,
  createBtn: { ...primaryButton, padding: "8px 16px", fontWeight: 600 },
};
