import { useState } from "react";
import type { SavedServer } from "../types";
import { ServerApiClient } from "../api/serverClient";
import { useMultiServer } from "../contexts/MultiServerContext";

interface Props {
  onClose: () => void;
  isInitial?: boolean;
}

export default function AddServerModal({ onClose, isInitial }: Props) {
  const { addServer } = useMultiServer();
  const [step, setStep] = useState<"url" | "auth">("url");
  const [serverUrl, setServerUrl] = useState("");
  const [serverName, setServerName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Auth fields
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);

  const handleProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      let url = serverUrl.trim();
      if (!url.startsWith("http://") && !url.startsWith("https://")) {
        url = "https://" + url;
      }
      url = url.replace(/\/+$/, "");
      const info = await ServerApiClient.probeServer(url);
      setServerUrl(url);
      setServerName(info.name);
      setStep("auth");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect to server");
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const fn = mode === "signup"
        ? ServerApiClient.signupToServer
        : ServerApiClient.loginToServer;
      const resp = await fn(serverUrl, username.trim(), password, rememberMe);

      const server: SavedServer = {
        url: serverUrl,
        name: serverName,
        token: resp.token,
        username: resp.user.username,
        userId: resp.user.id,
        avatarUrl: resp.user.avatarUrl,
        order: 0,
      };
      addServer(server);
      onClose();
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
      <div style={styles.modal}>
        {step === "url" ? (
          <form onSubmit={handleProbe} style={styles.form}>
            <h2 style={styles.title}>Add a Server</h2>
            <p style={styles.subtitle}>Enter the URL of a Banter server</p>
            <input
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://chat.example.com"
              autoFocus
              style={styles.input}
            />
            {error && <p style={styles.error}>{error}</p>}
            <button type="submit" disabled={!serverUrl.trim() || loading} style={styles.button}>
              {loading ? "Connecting..." : "Connect"}
            </button>
            {!isInitial && (
              <button type="button" onClick={onClose} style={styles.cancelBtn}>
                Cancel
              </button>
            )}
          </form>
        ) : (
          <form onSubmit={handleAuth} style={styles.form}>
            <h2 style={styles.title}>{serverName}</h2>
            <p style={styles.subtitle}>
              {mode === "login" ? "Sign in to your account" : "Create a new account"}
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
            <button type="submit" disabled={!valid || loading} style={styles.button}>
              {loading ? "..." : mode === "login" ? "Sign In" : "Create Account"}
            </button>
            <p style={styles.toggle}>
              {mode === "login" ? (
                <>
                  Don't have an account?{" "}
                  <button
                    type="button"
                    onClick={() => { setMode("signup"); setError(""); }}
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
                    onClick={() => { setMode("login"); setError(""); }}
                    style={styles.link}
                  >
                    Sign in
                  </button>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => { setStep("url"); setError(""); }}
              style={styles.cancelBtn}
            >
              Back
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
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "rgba(4, 6, 14, 0.74)",
    backdropFilter: "blur(2px)",
    zIndex: 200,
  },
  modal: {
    background: "var(--surface-1)",
    border: "1px solid var(--border)",
    boxShadow: "var(--shadow-2)",
    padding: 28,
    borderRadius: "var(--radius-lg)",
    width: 380,
    maxWidth: "calc(100vw - 32px)",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  title: {
    fontSize: 24,
    fontWeight: 700,
    textAlign: "center",
    color: "var(--text-strong)",
  },
  subtitle: {
    color: "var(--text-muted)",
    textAlign: "center",
    fontSize: 14,
  },
  input: {
    width: "100%",
    background: "var(--surface-0)",
  },
  remember: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    fontSize: 14,
    color: "var(--text-muted)",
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
    border: "1px solid transparent",
    borderRadius: "var(--radius-sm)",
    padding: "11px 20px",
    fontSize: 15,
    fontWeight: 650,
  },
  cancelBtn: {
    background: "none",
    color: "var(--text-muted)",
    padding: "8px 16px",
    fontSize: 14,
    border: "none",
    cursor: "pointer",
    textAlign: "center",
  },
  toggle: {
    textAlign: "center",
    fontSize: 13,
    color: "var(--text-muted)",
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
