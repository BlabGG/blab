import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type { SavedServer } from "../../types";
import { ServerApiClient } from "../../services/api/client";
import { useMultiServerStore } from "../../stores/multiServerStore";
import { encodeServerUrl } from "../../utils/serverUrl";
import { modalCard, primaryButton, secondaryButton } from "../../styles/shared";

const HOSTING_API_URL = import.meta.env.VITE_HOSTING_API_URL as string | undefined;

interface Props {
  onClose: () => void;
  isInitial?: boolean;
  initialServerUrl?: string;
  returnPath?: string;
}

function getDefaultServerName(serverUrl: string): string {
  try {
    return new URL(serverUrl).host;
  } catch {
    return serverUrl;
  }
}

function isSafeInternalPath(path: string): boolean {
  if (!path.startsWith("/")) return false;
  if (path.startsWith("//")) return false;
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(path)) return false;
  return true;
}

function isValidSubdomain(value: string): boolean {
  if (value.length < 3 || value.length > 63) return false;
  if (/^-|-$/.test(value)) return false;
  return /^[a-z0-9-]+$/.test(value);
}

export default function AddServerModal({ onClose, isInitial, initialServerUrl, returnPath }: Props) {
  const addServer = useMultiServerStore((s) => s.addServer);
  const navigate = useNavigate();
  const hasKnownServer = !!initialServerUrl;
  const showHosting = !!HOSTING_API_URL;
  const [step, setStep] = useState<"choose" | "url" | "create" | "auth">(
    hasKnownServer ? "auth" : showHosting ? "choose" : "url",
  );
  const [serverUrl, setServerUrl] = useState(initialServerUrl ?? "");
  const [serverName, setServerName] = useState(initialServerUrl ? getDefaultServerName(initialServerUrl) : "");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);

  // Create server state
  const [subdomain, setSubdomain] = useState("");
  const [newServerName, setNewServerName] = useState("");

  const safeReturnPath = useMemo(() => {
    if (!returnPath) return undefined;
    return isSafeInternalPath(returnPath) ? returnPath : undefined;
  }, [returnPath]);

  useEffect(() => {
    if (!hasKnownServer || !initialServerUrl) return;

    let cancelled = false;
    setError("");

    (async () => {
      try {
        const info = await ServerApiClient.probeServer(initialServerUrl);
        if (!cancelled) {
          setServerName(info.name);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not connect to server");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hasKnownServer, initialServerUrl]);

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
        name: serverName || getDefaultServerName(serverUrl),
        token: resp.token,
        username: resp.user.username,
        userId: resp.user.id,
        avatarUrl: resp.user.avatarUrl,
        order: 0,
      };
      addServer(server);
      onClose();
      const fallbackRoute = `/servers/${encodeServerUrl(serverUrl)}`;
      navigate(safeReturnPath ?? fallbackRoute);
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

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const trimmed = subdomain.trim().toLowerCase();
    if (!isValidSubdomain(trimmed)) {
      setError("Subdomain must be 3-63 characters, lowercase letters, numbers, and hyphens only. No leading or trailing hyphens.");
      return;
    }
    setLoading(true);
    try {
      const result = await ServerApiClient.createHostedServer(
        HOSTING_API_URL!,
        trimmed,
        newServerName.trim() || trimmed,
      );
      // Navigate to the new server's URL for normal signup
      setServerUrl(result.url);
      setServerName(result.name);
      setStep("auth");
      setMode("signup");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create server");
    } finally {
      setLoading(false);
    }
  };

  const valid =
    username.trim().length >= 1 &&
    username.trim().length <= 32 &&
    password.length >= 6;

  const createValid =
    subdomain.trim().length >= 3 &&
    isValidSubdomain(subdomain.trim().toLowerCase());

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        {step === "choose" ? (
          <div style={styles.form}>
            <h2 style={styles.title}>Get Started</h2>
            <p style={styles.subtitle}>Create a new server or join an existing one</p>
            <button
              type="button"
              onClick={() => { setStep("create"); setError(""); }}
              style={styles.button}
            >
              Create a Server
            </button>
            <button
              type="button"
              onClick={() => { setStep("url"); setError(""); }}
              style={styles.outlineButton}
            >
              Join a Server
            </button>
            {!isInitial && (
              <button type="button" onClick={onClose} style={styles.cancelBtn}>
                Cancel
              </button>
            )}
          </div>
        ) : step === "create" ? (
          <form onSubmit={handleCreateServer} style={styles.form}>
            <h2 style={styles.title}>Create a Server</h2>
            <p style={styles.subtitle}>Choose a subdomain for your server</p>
            <div>
              <input
                type="text"
                value={newServerName}
                onChange={(e) => setNewServerName(e.target.value)}
                placeholder="Server name"
                style={styles.input}
              />
            </div>
            <div>
              <div style={styles.subdomainRow}>
                <input
                  type="text"
                  value={subdomain}
                  onChange={(e) => setSubdomain(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                  placeholder="my-team"
                  autoFocus
                  maxLength={63}
                  style={{ ...styles.input, flex: 1 }}
                />
                <span style={styles.subdomainSuffix}>.blab.app</span>
              </div>
            </div>
            {error && <p style={styles.error}>{error}</p>}
            <button type="submit" disabled={!createValid || loading} style={styles.button}>
              {loading ? "Creating..." : "Create Server"}
            </button>
            <button type="button" onClick={() => { setStep("choose"); setError(""); }} style={styles.cancelBtn}>
              Back
            </button>
          </form>
        ) : step === "url" ? (
          <form onSubmit={handleProbe} style={styles.form}>
            <h2 style={styles.title}>Join a Server</h2>
            <p style={styles.subtitle}>Enter the URL of a Blab server</p>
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
            {showHosting ? (
              <button type="button" onClick={() => { setStep("choose"); setError(""); }} style={styles.cancelBtn}>
                Back
              </button>
            ) : !isInitial ? (
              <button type="button" onClick={onClose} style={styles.cancelBtn}>
                Cancel
              </button>
            ) : null}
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
                  <button type="button" onClick={() => { setMode("signup"); setError(""); }} style={styles.link}>
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button type="button" onClick={() => { setMode("login"); setError(""); }} style={styles.link}>
                    Sign in
                  </button>
                </>
              )}
            </p>
            {!hasKnownServer && (
              <button type="button" onClick={() => { setStep(showHosting ? "choose" : "url"); setError(""); }} style={styles.cancelBtn}>
                Back
              </button>
            )}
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
    background: "var(--overlay-auth)",
    backdropFilter: "blur(2px)",
    zIndex: 200,
  },
  modal: {
    ...modalCard,
    background: "var(--surface-1)",
    border: "1px solid var(--border)",
    padding: 28,
    width: "var(--modal-width-md)",
  },
  form: { display: "flex", flexDirection: "column", gap: 14 },
  title: { fontSize: 24, fontWeight: 700, textAlign: "center", color: "var(--text-strong)" },
  subtitle: { color: "var(--text-muted)", textAlign: "center", fontSize: "var(--font-size-md)" },
  input: { width: "100%", background: "var(--surface-0)" },
  remember: { display: "flex", alignItems: "center", gap: "var(--space-2)", fontSize: "var(--font-size-md)", color: "var(--text-muted)", cursor: "pointer" },
  error: { color: "var(--danger)", fontSize: "var(--font-size-sm)", textAlign: "center" },
  button: { ...primaryButton, padding: "11px 20px", fontSize: 15 },
  outlineButton: { ...secondaryButton, padding: "11px 20px", fontSize: 15, textAlign: "center" },
  cancelBtn: { ...secondaryButton, background: "none", border: "none", color: "var(--text-muted)", textAlign: "center" },
  toggle: { textAlign: "center", fontSize: "var(--font-size-sm)", color: "var(--text-muted)" },
  link: { background: "none", color: "var(--accent)", padding: 0, fontSize: "var(--font-size-sm)", textDecoration: "underline", cursor: "pointer", border: "none", borderRadius: 0 },
  subdomainRow: { display: "flex", alignItems: "center", gap: 6 },
  subdomainSuffix: { color: "var(--text-muted)", fontSize: "var(--font-size-md)", whiteSpace: "nowrap" },
};
