import { useState, useRef } from "react";
import type { User } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import Avatar from "./Avatar";
import { dangerButton, modalCard, modalOverlay, primaryButton, secondaryButton } from "../../styles/shared";

interface Props {
  user: User;
  api: ScopedApi;
  onUpdate: (user: User) => void;
  onClose: () => void;
}

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export default function AvatarUploadModal({ user, api, onUpdate, onClose }: Props) {
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    const f = e.target.files?.[0];
    if (!f) return;
    if (!ALLOWED_TYPES.includes(f.type)) { setError("Unsupported file type. Use JPEG, PNG, GIF, or WebP."); return; }
    if (f.size > MAX_SIZE) { setError("File too large. Maximum size is 5MB."); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const handleUpload = async () => {
    if (!file) return;
    setLoading(true);
    setError("");
    try {
      const updated = await api.uploadAvatar(file);
      onUpdate(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async () => {
    setLoading(true);
    setError("");
    try {
      const updated = await api.deleteAvatar();
      onUpdate(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <h2 style={styles.title}>Change Avatar</h2>
        <div style={styles.previewWrap}>
          {preview ? <img src={preview} alt="New avatar preview" style={styles.previewImg} /> : <Avatar user={user} size={96} alt={`Current avatar for ${user.username}`} />}
        </div>
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" onChange={handleFile} style={{ display: "none" }} aria-label="Choose avatar image" />
        {error && <p style={styles.error}>{error}</p>}
        <div style={styles.actions}>
          <button onClick={() => inputRef.current?.click()} style={styles.secondaryBtn} disabled={loading}>Choose Image</button>
          {file && <button onClick={handleUpload} style={styles.primaryBtn} disabled={loading}>{loading ? "Uploading..." : "Upload"}</button>}
        </div>
        {user.avatarUrl && !file && (
          <button onClick={handleRemove} style={styles.dangerBtn} disabled={loading}>{loading ? "Removing..." : "Remove Avatar"}</button>
        )}
        <button onClick={onClose} style={styles.cancelBtn} disabled={loading}>Cancel</button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { ...modalOverlay, background: "var(--overlay-strong)" },
  modal: { ...modalCard, background: "var(--surface-1)", border: "1px solid var(--border)", padding: "var(--space-7)", display: "flex", flexDirection: "column", gap: "var(--space-4)", width: 360, alignItems: "center" },
  title: { fontSize: "var(--font-size-xl)", fontWeight: 700, textAlign: "center", color: "var(--text-strong)" },
  previewWrap: { display: "flex", justifyContent: "center" },
  previewImg: { width: 96, height: 96, borderRadius: "50%", objectFit: "cover" },
  error: { color: "var(--danger)", fontSize: "var(--font-size-sm)", textAlign: "center" },
  actions: { display: "flex", gap: "var(--space-3)", width: "100%", justifyContent: "center" },
  primaryBtn: { ...primaryButton, padding: "8px 20px" },
  secondaryBtn: { ...secondaryButton, padding: "8px 20px", background: "var(--surface-2)", color: "var(--text-primary)" },
  dangerBtn: { ...dangerButton, background: "transparent", color: "var(--danger)", border: "1px solid var(--danger)", width: "100%" },
  cancelBtn: { ...secondaryButton, background: "none", border: "none", color: "var(--text-secondary)", padding: "4px 12px", fontSize: "var(--font-size-sm)" },
};
