import { useState } from "react";
import type { User, LoginResponse } from "../types";
import { signup, login } from "../api/client";

interface Props {
  onAuth: (user: User, token: string) => void;
}

export default function AuthScreen({ onAuth }: Props) {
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
      const fn = mode === "signup" ? signup : login;
      const resp: LoginResponse = await fn(username.trim(), password, rememberMe);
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
        <h2 style={styles.title}>Welcome to Banter</h2>
        <p style={styles.subtitle}>
          {mode === "login"
            ? "Sign in to your account"
            : "Create a new account"}
        </p>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username"
          autoFocus
          maxLength={32}
          style={styles.input}
        />
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password (6+ characters)"
          style={styles.input}
        />
        <label style={styles.remember}>
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
          />
          <span>Remember me</span>
        </label>
        {error && <p style={styles.error}>{error}</p>}
        <button
          type="submit"
          disabled={!valid || loading}
          style={styles.button}
        >
          {loading
            ? "..."
            : mode === "login"
              ? "Sign In"
              : "Create Account"}
        </button>
        <p style={styles.toggle}>
          {mode === "login" ? (
            <>
              Don't have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError("");
                }}
                style={styles.link}
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError("");
                }}
                style={styles.link}
              >
                Sign in
              </button>
            </>
          )}
        </p>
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
    maxWidth: "calc(100vw - 32px)",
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
  remember: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 14,
    color: "var(--text-secondary)",
    cursor: "pointer",
  },
  error: {
    color: "var(--danger)",
    fontSize: 13,
    textAlign: "center",
  },
  button: {
    background: "var(--accent)",
    color: "white",
    padding: "10px 20px",
    fontSize: 16,
  },
  toggle: {
    textAlign: "center",
    fontSize: 13,
    color: "var(--text-secondary)",
  },
  link: {
    background: "none",
    color: "var(--accent)",
    padding: 0,
    fontSize: 13,
    textDecoration: "underline",
    cursor: "pointer",
    border: "none",
    borderRadius: 0,
  },
};
