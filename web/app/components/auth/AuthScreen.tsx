import { useState } from "react";
import type { User, LoginResponse } from "../../types";
import { modalCard, primaryButton } from "../../styles/shared";

interface Props {
  serverUrl: string;
  onAuth: (user: User, token: string) => void;
}

export default function AuthScreen({ serverUrl, onAuth }: Props) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "signup" ? "/api/signup" : "/api/login";
      const res = await fetch(serverUrl + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password, rememberMe }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`${res.status}: ${text}`);
      }
      const resp: LoginResponse = await res.json();
      onAuth(resp.user, resp.token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      if (msg.includes("409") || msg.includes("already taken")) {
        setError("Username already taken");
      } else if (msg.includes("401") || msg.includes("invalid")) {
        setError("Invalid username or password");
      } else if (msg.includes("400")) {
        setError("Please check your username and password");
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const valid =
    username.trim().length >= 1 &&
    username.trim().length <= 32 &&
    password.length >= 6;

  return (
    <div style={styles.overlay}>
      <form onSubmit={handleSubmit} style={styles.modal}>
        <h1 style={styles.title}>Welcome to Blab</h1>
        <p style={styles.subtitle}>
          {mode === "login" ? "Sign in to your account" : "Create a new account"}
        </p>
        <input type="text" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username" aria-label="Username" autoFocus maxLength={32} style={styles.input} />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password (6+ characters)" aria-label="Password" style={styles.input} />
        <label style={styles.remember}>
          <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
          <span>Remember me</span>
        </label>
        {error && <p style={styles.error}>{error}</p>}
        <button type="submit" disabled={!valid || loading} style={styles.button}>
          {loading ? "..." : mode === "login" ? "Sign In" : "Create Account"}
        </button>
        <p style={styles.toggle}>
          {mode === "login" ? (
            <>
              Don't have an account?{" "}
              <button type="button" onClick={() => { setMode("signup"); setError(""); }} style={styles.link}>Sign up</button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button type="button" onClick={() => { setMode("login"); setError(""); }} style={styles.link}>Sign in</button>
            </>
          )}
        </p>
      </form>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--overlay-auth)", backdropFilter: "blur(2px)" },
  modal: { ...modalCard, background: "var(--surface-1)", border: "1px solid var(--border)", padding: 28, display: "flex", flexDirection: "column", gap: 14, width: "var(--modal-width-md)" },
  title: { fontSize: 26, fontWeight: 700, textAlign: "center", color: "var(--text-strong)" },
  subtitle: { color: "var(--text-muted)", textAlign: "center", fontSize: "var(--font-size-md)" },
  input: { width: "100%", background: "var(--surface-0)" },
  remember: { display: "flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--font-size-md)", color: "var(--text-muted)", cursor: "pointer" },
  error: { color: "var(--danger)", fontSize: "var(--font-size-sm)", textAlign: "center", minHeight: 18 },
  button: { ...primaryButton, padding: "11px 20px", fontSize: 15 },
  toggle: { textAlign: "center", fontSize: "var(--font-size-sm)", color: "var(--text-muted)" },
  link: { background: "none", color: "var(--accent)", padding: 0, fontSize: "var(--font-size-sm)", textDecoration: "underline", cursor: "pointer", border: "none", borderRadius: 0 },
};
