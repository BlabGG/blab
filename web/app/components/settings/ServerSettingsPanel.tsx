import { useState, useEffect } from "react";
import type { Room, ServerSettings } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { ArrowLeftIcon, Cog6ToothIcon } from "@heroicons/react/24/outline";
import RoomHeader from "../shared/RoomHeader";

interface Props {
  api: ScopedApi;
  onClose: () => void;
  onUpdated: (settings: ServerSettings) => void;
}

export default function ServerSettingsPanel({ api, onClose, onUpdated }: Props) {
  const [settings, setSettings] = useState<ServerSettings | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [serverName, setServerName] = useState("");
  const [systemChannelId, setSystemChannelId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.getServerSettings(), api.listRooms()]).then(([s, r]) => {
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
      const updated = await api.updateServerSettings({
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
    <div style={styles.container}>
      <RoomHeader style={{ gap: 12 }}>
        <button onClick={onClose} style={styles.backBtn} aria-label="Back">
          <ArrowLeftIcon style={{ width: 18, height: 18 }} />
        </button>
        <h2 style={styles.title}>
          <Cog6ToothIcon style={{ width: 15, height: 15 }} />
          {" "}Server Settings
        </h2>
      </RoomHeader>
      <div style={styles.content}>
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
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 17,
    fontWeight: 650,
    color: "var(--text-strong)",
    lineHeight: 1,
  },
  content: {
    padding: 24,
    maxWidth: 600,
  },
  form: {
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
  hint: {
    fontSize: 12,
    color: "var(--text-subtle)",
    margin: 0,
  },
  saveBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "10px 20px",
    fontSize: 14,
    fontWeight: 650,
    borderRadius: "var(--radius-sm)",
    cursor: "pointer",
    alignSelf: "flex-start",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
  },
  loading: {
    padding: 20,
    color: "var(--text-muted)",
    textAlign: "center",
  },
};
