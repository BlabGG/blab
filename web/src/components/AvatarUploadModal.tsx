import { useState, useRef } from "react";
import type { User } from "../types";
import { uploadAvatar, deleteAvatar } from "../api/client";
import Avatar from "./Avatar";

interface Props {
  user: User;
  onUpdate: (user: User) => void;
  onClose: () => void;
}

const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export default function AvatarUploadModal({ user, onUpdate, onClose }: Props) {
  const [preview, setPreview] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError("");
    const f = e.target.files?.[0];
    if (!f) return;

    if (!ALLOWED_TYPES.includes(f.type)) {
      setError("Unsupported file type. Use JPEG, PNG, GIF, or WebP.");
      return;
    }
    if (f.size > MAX_SIZE) {
      setError("File too large. Maximum size is 5MB.");
      return;
    }

    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const handleUpload = async () => {
    if (!file) return;
    setLoading(true);
    setError("");
    try {
      const updated = await uploadAvatar(file);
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
      const updated = await deleteAvatar();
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
          {preview ? (
            <img src={preview} alt="Preview" style={styles.previewImg} />
          ) : (
            <Avatar user={user} size={96} />
          )}
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp"
          onChange={handleFile}
          style={{ display: "none" }}
        />

        {error && <p style={styles.error}>{error}</p>}

        <div style={styles.actions}>
          <button
            onClick={() => inputRef.current?.click()}
            style={styles.secondaryBtn}
            disabled={loading}
          >
            Choose Image
          </button>

          {file && (
            <button
              onClick={handleUpload}
              style={styles.primaryBtn}
              disabled={loading}
            >
              {loading ? "Uploading..." : "Upload"}
            </button>
          )}
        </div>

        {user.avatarUrl && !file && (
          <button
            onClick={handleRemove}
            style={styles.dangerBtn}
            disabled={loading}
          >
            {loading ? "Removing..." : "Remove Avatar"}
          </button>
        )}

        <button onClick={onClose} style={styles.cancelBtn} disabled={loading}>
          Cancel
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "rgba(0,0,0,0.7)",
    zIndex: 200,
  },
  modal: {
    background: "var(--bg-secondary)",
    padding: 32,
    borderRadius: 12,
    display: "flex",
    flexDirection: "column",
    gap: 16,
    width: 360,
    alignItems: "center",
  },
  title: {
    fontSize: 20,
    fontWeight: 700,
    textAlign: "center",
  },
  previewWrap: {
    display: "flex",
    justifyContent: "center",
  },
  previewImg: {
    width: 96,
    height: 96,
    borderRadius: "50%",
    objectFit: "cover",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
    textAlign: "center",
  },
  actions: {
    display: "flex",
    gap: 12,
    width: "100%",
    justifyContent: "center",
  },
  primaryBtn: {
    background: "var(--accent)",
    color: "white",
    padding: "8px 20px",
    fontSize: 14,
  },
  secondaryBtn: {
    background: "var(--bg-tertiary)",
    color: "var(--text-primary)",
    padding: "8px 20px",
    fontSize: 14,
  },
  dangerBtn: {
    background: "transparent",
    color: "var(--danger)",
    padding: "8px 20px",
    fontSize: 13,
    border: "1px solid var(--danger)",
    width: "100%",
  },
  cancelBtn: {
    background: "none",
    color: "var(--text-secondary)",
    padding: "4px 12px",
    fontSize: 13,
    border: "none",
  },
};
