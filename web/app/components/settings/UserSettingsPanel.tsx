import { useState } from "react";
import type { User } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { ArrowLeftIcon, UserIcon } from "@heroicons/react/24/outline";
import RoomHeader from "../shared/RoomHeader";
import Avatar from "../shared/Avatar";
import RoleIcon from "../shared/RoleIcon";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { useServerStore } from "../../stores/serverStore";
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
  onUpdated: (user: User) => void;
}

const NAMEPLATES = [
  { id: "", label: "None" },
  { id: "pixel-meadow", label: "Pixel Meadow" },
  { id: "frontier-sunset", label: "Frontier Sunset" },
  { id: "neon-coast", label: "Neon Coast" },
  { id: "industrial-hazard", label: "Industrial Hazard" },
  { id: "volcanic-rift", label: "Volcanic Rift" },
  { id: "duct-crawl", label: "Duct Crawl" },
  { id: "alpine-sky", label: "Alpine Sky" },
];

export default function UserSettingsPanel({ api, onClose, onUpdated }: Props) {
  const currentUser = useServerStore((s) => s.user);
  const emojis = useServerStore((s) => s.emojis);
  const [nameplate, setNameplate] = useState(currentUser?.nameplate || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isDirty = currentUser !== null && nameplate !== (currentUser?.nameplate || "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty) return;
    setSaving(true);
    setError("");
    try {
      const updated = await api.updateNameplate(nameplate);
      onUpdated(updated);
      onClose();
    } catch {
      setError("Failed to update user settings");
    } finally {
      setSaving(false);
    }
  };

  const display = currentUser ? getUserDisplayRole(currentUser) : {};

  return (
    <div style={styles.container}>
      <RoomHeader style={{ gap: "var(--space-3)" }}>
        <button onClick={onClose} style={styles.backBtn} aria-label="Back">
          <ArrowLeftIcon style={{ width: 18, height: 18 }} />
        </button>
        <h2 style={styles.title}>
          <UserIcon style={{ width: 15, height: 15 }} /> User Settings
        </h2>
      </RoomHeader>
      <div style={styles.content}>
        <form onSubmit={handleSubmit} style={styles.form}>
          <label style={styles.label}>Nameplate</label>
          <select
            value={nameplate}
            onChange={(e) => setNameplate(e.target.value)}
            style={styles.input}
            aria-label="Nameplate"
          >
            {NAMEPLATES.map((n) => (
              <option key={n.id} value={n.id}>
                {n.label}
              </option>
            ))}
          </select>
          <p style={styles.hint}>
            Choose a decorative background for your row in the members list.
          </p>

          {currentUser && (
            <div style={styles.previewContainer}>
              <label style={styles.label}>Preview</label>
              <div style={styles.previewBox}>
                <div style={styles.previewWrapper}>
                  {nameplate && (
                    <div
                      style={{
                        ...styles.previewBg,
                        backgroundImage: `url(/nameplates/${nameplate}.svg)`,
                      }}
                    />
                  )}
                  <div style={styles.previewContent}>
                    <Avatar user={currentUser} size={32} decorative />
                    <span
                      style={{
                        ...styles.username,
                        ...(display.color ? { color: display.color } : {}),
                        ...(nameplate ? styles.usernameShadow : {}),
                      }}
                    >
                      {display.icon && (
                        <RoleIcon
                          icon={display.icon}
                          emojis={emojis}
                          size={14}
                          style={styles.leadingRoleIcon}
                        />
                      )}
                      {currentUser.username}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {error && <p style={styles.error}>{error}</p>}
          <button
            type="submit"
            disabled={!isDirty || saving}
            style={{ ...styles.saveBtn, marginTop: "var(--space-4)" }}
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </form>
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
  previewContainer: {
    marginTop: "var(--space-4)",
    display: "flex",
    flexDirection: "column",
    gap: "var(--space-2)",
  },
  previewBox: {
    background: "var(--surface-0)",
    padding: "var(--space-3)",
    borderRadius: "var(--radius-sm)",
    border: "1px solid var(--border)",
  },
  previewWrapper: {
    position: "relative",
    borderRadius: "var(--radius-sm)",
    overflow: "hidden",
    background: "var(--surface-1)", // mimic member list background
    display: "flex",
    alignItems: "center",
    padding: "7px 10px",
  },
  previewBg: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundSize: "cover",
    backgroundPosition: "center",
    maskImage: "linear-gradient(to right, transparent 20%, black 80%)",
    WebkitMaskImage: "linear-gradient(to right, transparent 20%, black 80%)",
  },
  previewContent: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    gap: 10,
    zIndex: 1,
  },
  username: {
    display: "inline-flex",
    alignItems: "center",
    fontSize: "var(--font-size-md)",
    fontWeight: 550,
    color: "var(--text-normal)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  leadingRoleIcon: { marginRight: 4 },
  usernameShadow: {
    textShadow: "var(--nameplate-text-shadow)",
  },
  saveBtn: { ...primaryButton, alignSelf: "flex-start" },
  error: {
    color: "var(--danger)",
    fontSize: "var(--font-size-sm)",
  },
};
