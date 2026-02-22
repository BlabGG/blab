import { useState, useEffect } from "react";
import type { Room, ServerSettings } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { ArrowLeftIcon, Cog6ToothIcon } from "@heroicons/react/24/outline";
import RoomHeader from "../shared/RoomHeader";
import {
  fieldLabel,
  panelBackButton,
  panelTitle,
  primaryButton,
  settingsContent,
  settingsForm,
} from "../../styles/shared";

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
  }, [api]);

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
      <RoomHeader style={{ gap: "var(--space-3)" }}>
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
            <label style={{ ...styles.label, marginTop: "var(--space-4)" }}>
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
              style={{ ...styles.saveBtn, marginTop: "var(--space-4)" }}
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
  backBtn: panelBackButton,
  title: panelTitle,
  content: settingsContent,
  form: settingsForm,
  label: fieldLabel,
  input: {
    padding: "9px 12px",
    fontSize: "var(--font-size-md)",
    background: "var(--surface-0)",
  },
  hint: {
    fontSize: "var(--font-size-xs)",
    color: "var(--text-subtle)",
    margin: 0,
  },
  saveBtn: { ...primaryButton, alignSelf: "flex-start" },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
  },
  loading: {
    padding: "var(--space-5)",
    color: "var(--text-muted)",
    textAlign: "center",
  },
};
