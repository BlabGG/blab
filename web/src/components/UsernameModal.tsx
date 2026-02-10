import { useState } from "react";

interface Props {
  onSubmit: (username: string) => void;
}

export default function UsernameModal({ onSubmit }: Props) {
  const [name, setName] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed) onSubmit(trimmed);
  };

  return (
    <div style={styles.overlay}>
      <form onSubmit={handleSubmit} style={styles.modal}>
        <h2 style={styles.title}>Welcome to Harmony</h2>
        <p style={styles.subtitle}>Choose a display name to get started</p>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Enter your name..."
          autoFocus
          maxLength={32}
          style={styles.input}
        />
        <button type="submit" disabled={!name.trim()} style={styles.button}>
          Join
        </button>
      </form>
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
  },
  modal: {
    background: "var(--bg-secondary)",
    padding: 32,
    borderRadius: 12,
    display: "flex",
    flexDirection: "column",
    gap: 16,
    width: 360,
  },
  title: {
    fontSize: 24,
    fontWeight: 700,
    textAlign: "center",
  },
  subtitle: {
    color: "var(--text-secondary)",
    textAlign: "center",
    fontSize: 14,
  },
  input: {
    width: "100%",
  },
  button: {
    background: "var(--accent)",
    color: "white",
    padding: "10px 20px",
    fontSize: 16,
  },
};
