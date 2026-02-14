import { useState, useEffect } from "react";
import type { Room, ServerSettings } from "../types";
import { getServerSettings, updateServerSettings, listRooms } from "../api/client";

interface Props {
  onClose: () => void;
  onUpdated: (settings: ServerSettings) => void;
}

export default function ServerSettingsModal({ onClose, onUpdated }: Props) {
  const [settings, setSettings] = useState<ServerSettings | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [serverName, setServerName] = useState("");
  const [systemChannelId, setSystemChannelId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([getServerSettings(), listRooms()]).then(([s, r]) => {
      setSettings(s);
      setServerName(s.serverName);
      setSystemChannelId(s.systemChannelId);
      setRooms(r);
    });
  }, []);

  const isDirty =
    settings !== null &&
    (serverName.trim() !== settings.serverName ||
      systemChannelId !== settings.systemChannelId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    setError("");
    try {
      const updated = await updateServerSettings({
        serverName: serverName.trim(),
        systemChannelId,
      });
      onUpdated(updated);
      onClose();
    } catch {
      setError("Failed to update server settings");
    } finally {
      setSaving(false);
    }
  };

  const textChannels = rooms.filter((r) => r.type === "text");

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>Server Settings</h2>
          <button onClick={onClose} style={styles.closeBtn}>
            &times;
          </button>
        </div>
        {settings === null ? (
          <div style={styles.loading}>Loading...</div>
        ) : (
          <form onSubmit={handleSubmit} style={styles.form}>
            <label style={styles.label}>Server Name</label>
            <input
              value={serverName}
              onChange={(e) => setServerName(e.target.value)}
              maxLength={64}
              style={styles.input}
            />
            <label style={{ ...styles.label, marginTop: 16 }}>
              System Channel
            </label>
            <select
              value={systemChannelId}
              onChange={(e) => setSystemChannelId(e.target.value)}
              style={styles.input}
            >
              <option value="">None</option>
              {textChannels.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.name}
                </option>
              ))}
            </select>
            <p style={styles.hint}>
              Welcome messages are sent here when new users sign up.
            </p>
            {error && <p style={styles.error}>{error}</p>}
            <button
              type="submit"
              disabled={!isDirty || saving || !serverName.trim()}
              style={{ ...styles.saveBtn, marginTop: 16 }}
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.6)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 200,
  },
  modal: {
    background: "var(--bg-primary)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    width: 440,
    maxWidth: "90vw",
    maxHeight: "80vh",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "16px 20px",
    borderBottom: "1px solid var(--border)",
  },
  title: {
    fontSize: 18,
    fontWeight: 600,
    color: "var(--text-primary)",
  },
  closeBtn: {
    background: "none",
    border: "none",
    fontSize: 22,
    color: "var(--text-secondary)",
    cursor: "pointer",
    padding: "0 4px",
  },
  form: {
    padding: 20,
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    color: "var(--text-secondary)",
  },
  input: {
    padding: "8px 12px",
    fontSize: 14,
  },
  hint: {
    fontSize: 12,
    color: "var(--text-secondary)",
    margin: 0,
  },
  saveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "8px 20px",
    fontSize: 14,
    fontWeight: 600,
    cursor: "pointer",
    alignSelf: "flex-start",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
  },
  loading: {
    padding: 20,
    color: "var(--text-secondary)",
    textAlign: "center",
  },
};
