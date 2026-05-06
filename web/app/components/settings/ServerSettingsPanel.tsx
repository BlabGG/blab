import { useState, useEffect, useRef } from "react";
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
import { fixedImageVariantAttrs, responsiveImageVariantAttrs } from "../../utils/imageVariants";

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
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconPreviewUrl, setIconPreviewUrl] = useState("");
  const [removeIcon, setRemoveIcon] = useState(false);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState("");
  const [removeBanner, setRemoveBanner] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const iconInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([api.getServerSettings(), api.listRooms()]).then(([s, r]) => {
      setSettings(s);
      setServerName(s.serverName);
      setSystemChannelId(s.systemChannelId);
      setIconFile(null);
      setIconPreviewUrl("");
      setRemoveIcon(false);
      setBannerFile(null);
      setBannerPreviewUrl("");
      setRemoveBanner(false);
      setRooms(r);
    });
  }, [api]);

  useEffect(() => () => {
    if (iconPreviewUrl) URL.revokeObjectURL(iconPreviewUrl);
  }, [iconPreviewUrl]);

  useEffect(() => () => {
    if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
  }, [bannerPreviewUrl]);

  const isDirty =
    settings !== null &&
    (serverName.trim() !== settings.serverName ||
      systemChannelId !== settings.systemChannelId ||
      iconFile !== null ||
      removeIcon ||
      bannerFile !== null ||
      removeBanner);

  const currentIconUrl = settings?.serverIconUrl ? api.resolveUrl(settings.serverIconUrl) : "";
  const shownIconUrl = removeIcon ? "" : iconPreviewUrl || currentIconUrl;
  const currentBannerUrl = settings?.serverBannerUrl ? api.resolveUrl(settings.serverBannerUrl) : "";
  const shownBannerUrl = removeBanner ? "" : bannerPreviewUrl || currentBannerUrl;
  const shownIconAttrs = shownIconUrl ? fixedImageVariantAttrs(shownIconUrl, 72, [64, 128, 256]) : null;
  const shownBannerAttrs = shownBannerUrl
    ? responsiveImageVariantAttrs(
        shownBannerUrl,
        [320, 640, 960, 1280],
        "(max-width: 720px) calc(100vw - 48px), 640px",
        640,
      )
    : null;

  const validateImageFile = (file: File, label: string) => {
    const allowed = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml"];
    const extension = file.name.split(".").pop()?.toLowerCase();
    const allowedExtension = extension && ["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(extension);
    if (!allowed.includes(file.type) && !allowedExtension) {
      return `Use JPEG, PNG, GIF, WebP, or SVG for the ${label}.`;
    }
    if (file.size > 10 * 1024 * 1024) {
      return `${label[0].toUpperCase()}${label.slice(1)} must be under 10MB.`;
    }
    return "";
  };

  const handleIconFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    const file = e.target.files?.[0];
    if (!file) return;
    const validationError = validateImageFile(file, "icon");
    if (validationError) {
      setError(validationError);
      return;
    }
    if (iconPreviewUrl) URL.revokeObjectURL(iconPreviewUrl);
    setIconFile(file);
    setIconPreviewUrl(URL.createObjectURL(file));
    setRemoveIcon(false);
  };

  const handleBannerFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    const file = e.target.files?.[0];
    if (!file) return;
    const validationError = validateImageFile(file, "banner");
    if (validationError) {
      setError(validationError);
      return;
    }
    if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
    setBannerFile(file);
    setBannerPreviewUrl(URL.createObjectURL(file));
    setRemoveBanner(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isDirty || !settings) return;
    setSaving(true);
    setError("");
    try {
      let updated = await api.updateServerSettings({
        serverName: serverName.trim(),
        systemChannelId,
        serverBannerUrl: settings.serverBannerUrl,
        serverIconUrl: settings.serverIconUrl,
      });
      if (bannerFile) {
        updated = await api.uploadServerBanner(bannerFile);
      } else if (removeBanner) {
        updated = await api.deleteServerBanner();
      }
      if (iconFile) {
        updated = await api.uploadServerIcon(iconFile);
      } else if (removeIcon) {
        updated = await api.deleteServerIcon();
      }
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
              aria-label="Server name"
              style={styles.input}
            />
            <label style={{ ...styles.label, marginTop: "var(--space-4)" }}>
              Server Icon
            </label>
            <div style={styles.iconRow}>
              <div style={styles.iconPreview}>
                {shownIconUrl ? (
                  <img
                    {...shownIconAttrs!}
                    alt="Server icon preview"
                    style={styles.iconImage}
                    decoding="async"
                  />
                ) : (
                  <span style={styles.iconEmpty}>{serverName.charAt(0).toUpperCase() || "B"}</span>
                )}
              </div>
              <div style={styles.iconActions}>
                <button
                  type="button"
                  onClick={() => iconInputRef.current?.click()}
                  style={styles.secondaryBtn}
                  disabled={saving}
                >
                  Choose Image
                </button>
                {(settings.serverIconUrl || iconFile) && !removeIcon && (
                  <button
                    type="button"
                    onClick={() => {
                      if (iconPreviewUrl) URL.revokeObjectURL(iconPreviewUrl);
                      setIconFile(null);
                      setIconPreviewUrl("");
                      setRemoveIcon(true);
                    }}
                    style={styles.removeBtn}
                    disabled={saving}
                  >
                    Remove Icon
                  </button>
                )}
                {removeIcon && (
                  <button
                    type="button"
                    onClick={() => setRemoveIcon(false)}
                    style={styles.secondaryBtn}
                    disabled={saving}
                  >
                    Keep Current
                  </button>
                )}
              </div>
            </div>
            <input
              ref={iconInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
              onChange={handleIconFile}
              aria-label="Server icon image"
              style={{ display: "none" }}
            />
            <label style={{ ...styles.label, marginTop: "var(--space-4)" }}>
              System Channel
            </label>
            <select
              value={systemChannelId}
              onChange={(e) => setSystemChannelId(e.target.value)}
              style={styles.input}
              aria-label="System channel"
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
            <label style={{ ...styles.label, marginTop: "var(--space-4)" }}>
              Server Banner
            </label>
            <div style={styles.bannerPreview}>
              {shownBannerUrl ? (
                <img
                  {...shownBannerAttrs!}
                  alt="Server banner preview"
                  style={styles.bannerImage}
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <span style={styles.bannerEmpty}>No banner selected</span>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
              onChange={handleBannerFile}
              aria-label="Server banner image"
              style={{ display: "none" }}
            />
            <div style={styles.bannerActions}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={styles.secondaryBtn}
                disabled={saving}
              >
                Choose Image
              </button>
              {(settings.serverBannerUrl || bannerFile) && !removeBanner && (
                <button
                  type="button"
                  onClick={() => {
                    if (bannerPreviewUrl) URL.revokeObjectURL(bannerPreviewUrl);
                    setBannerFile(null);
                    setBannerPreviewUrl("");
                    setRemoveBanner(true);
                  }}
                  style={styles.removeBtn}
                  disabled={saving}
                >
                  Remove Banner
                </button>
              )}
              {removeBanner && (
                <button
                  type="button"
                  onClick={() => setRemoveBanner(false)}
                  style={styles.secondaryBtn}
                  disabled={saving}
                >
                  Keep Current
                </button>
              )}
            </div>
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
  iconRow: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-3)",
    flexWrap: "wrap",
  },
  iconPreview: {
    width: 72,
    height: 72,
    borderRadius: "var(--radius-lg)",
    overflow: "hidden",
    border: "1px solid var(--border)",
    background: "var(--surface-0)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "var(--server-icon-shadow)",
    flexShrink: 0,
  },
  iconImage: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  },
  iconEmpty: {
    color: "var(--text-normal)",
    fontSize: "var(--font-size-xl)",
    fontWeight: 700,
  },
  iconActions: {
    display: "flex",
    gap: "var(--space-2)",
    flexWrap: "wrap",
  },
  bannerPreview: {
    width: "100%",
    aspectRatio: "16 / 9",
    borderRadius: "var(--radius-sm)",
    overflow: "hidden",
    border: "1px solid var(--border)",
    background: "var(--surface-0)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  bannerImage: {
    width: "100%",
    height: "100%",
    objectFit: "cover",
    display: "block",
  },
  bannerEmpty: {
    color: "var(--text-muted)",
    fontSize: "var(--font-size-sm)",
  },
  bannerActions: {
    display: "flex",
    gap: "var(--space-2)",
    flexWrap: "wrap",
  },
  secondaryBtn: {
    padding: "8px 12px",
    borderRadius: "var(--radius-sm)",
    border: "1px solid var(--border)",
    background: "var(--surface-2)",
    color: "var(--text-primary)",
    cursor: "pointer",
  },
  removeBtn: {
    padding: "8px 12px",
    borderRadius: "var(--radius-sm)",
    border: "1px solid var(--danger)",
    background: "transparent",
    color: "var(--danger)",
    cursor: "pointer",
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
