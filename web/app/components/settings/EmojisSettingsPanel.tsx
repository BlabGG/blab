import { useMemo, useState } from "react";
import { ArrowLeftIcon, FaceSmileIcon, TrashIcon } from "@heroicons/react/24/outline";
import type { Emoji } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import RoomHeader from "../shared/RoomHeader";
import { useServerStore } from "../../stores/serverStore";
import {
  dangerButton,
  fieldLabel,
  panelBackButton,
  panelTitle,
  primaryButton,
  settingsContent,
  settingsForm,
} from "../../styles/shared";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";

interface Props {
  api: ScopedApi;
  onClose: () => void;
}

export default function EmojisSettingsPanel({ api, onClose }: Props) {
  const emojis = useServerStore((s) => s.emojis);
  const addEmoji = useServerStore((s) => s.addEmoji);
  const removeEmoji = useServerStore((s) => s.removeEmoji);

  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const normalizedName = useMemo(() => name.trim().toLowerCase(), [name]);
  const canSave =
    normalizedName.length >= 2 &&
    /^[a-z0-9_]{2,32}$/.test(normalizedName) &&
    file !== null &&
    !saving;

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave || !file) return;
    setSaving(true);
    setError("");
    try {
      const created = await api.uploadEmoji(normalizedName, file);
      addEmoji(created);
      setName("");
      setFile(null);
    } catch {
      setError("Failed to upload emoji");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (emoji: Emoji) => {
    setError("");
    try {
      await api.deleteEmoji(emoji.id);
      removeEmoji(emoji.id);
    } catch {
      setError("Failed to delete emoji");
    }
  };

  return (
    <div style={styles.container}>
      <RoomHeader style={{ gap: "var(--space-3)" }}>
        <button onClick={onClose} style={styles.backBtn} aria-label="Back">
          <ArrowLeftIcon style={{ width: 18, height: 18 }} />
        </button>
        <h2 style={styles.title}>
          <FaceSmileIcon style={{ width: 16, height: 16 }} />
          {" "}Emojis
        </h2>
      </RoomHeader>
      <div style={styles.content}>
        <form onSubmit={handleUpload} style={styles.form}>
          <label style={styles.label}>Emoji Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="smile"
            maxLength={32}
            aria-label="Emoji name"
            style={styles.input}
          />
          <p style={styles.hint}>Use lowercase letters, numbers, and underscores only (2-32 chars).</p>

          <label style={{ ...styles.label, marginTop: "var(--space-2)" }}>Image</label>
          <input
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-label="Emoji image"
            style={styles.fileInput}
          />
          <p style={styles.hint}>Supported formats: PNG, JPG, GIF, WEBP. Max 5MB.</p>

          <button type="submit" disabled={!canSave} style={styles.saveBtn}>
            {saving ? "Uploading..." : "Upload Emoji"}
          </button>
        </form>

        {error && <p style={styles.error}>{error}</p>}

        <div style={styles.grid}>
          {emojis.map((emoji) => (
            <div key={emoji.id} style={styles.card}>
              <img
                {...fixedImageVariantAttrs(emoji.imageUrl, 48, [64])}
                alt={`:${emoji.name}:`}
                style={styles.image}
                loading="lazy"
                decoding="async"
              />
              <div style={styles.meta}>
                <code style={styles.code}>:{emoji.name}:</code>
                <button
                  onClick={() => handleDelete(emoji)}
                  aria-label={`Delete ${emoji.name}`}
                  style={styles.deleteBtn}
                >
                  <TrashIcon style={{ width: 14, height: 14 }} />
                </button>
              </div>
            </div>
          ))}
          {emojis.length === 0 && (
            <p style={styles.empty}>No emojis uploaded yet.</p>
          )}
        </div>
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
  form: settingsForm,
  label: fieldLabel,
  input: {
    padding: "var(--space-2) var(--space-3)",
    fontSize: "var(--font-size-md)",
    background: "var(--surface-0)",
  },
  fileInput: {
    color: "var(--text-normal)",
  },
  hint: {
    margin: 0,
    fontSize: "var(--font-size-xs)",
    color: "var(--text-subtle)",
  },
  saveBtn: { ...primaryButton, alignSelf: "flex-start", marginTop: "var(--space-2)" },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
    margin: "var(--space-3) 0 0",
  },
  grid: {
    marginTop: "var(--space-5)",
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(96px, 1fr))",
    gap: "var(--space-3)",
  },
  card: {
    border: "1px solid var(--border)",
    background: "var(--surface-1)",
    borderRadius: "var(--radius-sm)",
    padding: "var(--space-2)",
    display: "flex",
    flexDirection: "column",
    gap: "var(--space-2)",
  },
  image: {
    width: 48,
    height: 48,
    objectFit: "contain",
    alignSelf: "center",
  },
  meta: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "var(--space-1)",
  },
  code: {
    fontSize: "var(--font-size-xs)",
    color: "var(--text-muted)",
  },
  deleteBtn: {
    ...dangerButton,
    padding: "var(--space-1)",
    minWidth: 24,
    minHeight: 24,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    margin: 0,
    color: "var(--text-muted)",
    gridColumn: "1 / -1",
  },
};
