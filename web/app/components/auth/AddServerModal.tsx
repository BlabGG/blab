import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { SavedServer } from "../../types";
import { ServerApiClient } from "../../services/api/client";
import { useMultiServerStore } from "../../stores/multiServerStore";
import { encodeServerUrl } from "../../utils/serverUrl";
import { modalCard, primaryButton, secondaryButton } from "../../styles/shared";

const HOSTING_API_URL = import.meta.env.VITE_HOSTING_API_URL as string | undefined;
const HOSTING_ENABLED_ENV = import.meta.env.VITE_HOSTING_ENABLED as string | undefined;
const HOSTING_BASE_DOMAIN = (import.meta.env.VITE_HOSTING_BASE_DOMAIN as string | undefined) || "blab.gg";
const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined;
const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const reservedSubdomains = new Set([
  "www",
  "api",
  "admin",
  "mail",
  "ftp",
  "smtp",
  "pop",
  "imap",
  "app",
  "dashboard",
  "status",
  "help",
  "support",
  "billing",
  "docs",
  "blog",
]);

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

function slugifySubdomain(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-\s]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function parseCreateError(error: unknown): string {
  if (!(error instanceof Error)) return "Failed to create server";
  const match = error.message.match(/API error \d+:\s*(.*)$/s);
  const body = match?.[1]?.trim();
  if (!body) return error.message;

  try {
    const payload = JSON.parse(body) as { error?: string };
    if (typeof payload.error === "string" && payload.error.length > 0) {
      return payload.error;
    }
  } catch {
    // Show raw body if it is not JSON.
  }

  return body;
}

export default function AddServerModal({ onClose, isInitial, initialServerUrl, returnPath }: Props) {
  const addServer = useMultiServerStore((s) => s.addServer);
  const navigate = useNavigate();
  const hasKnownServer = !!initialServerUrl;
  const showHosting =
    HOSTING_ENABLED_ENV === "true" ||
    (HOSTING_ENABLED_ENV !== "false" && !!HOSTING_API_URL);
  const requiresTurnstile = !!TURNSTILE_SITE_KEY;
  const [step, setStep] = useState<"choose" | "url" | "create" | "auth">(
    hasKnownServer ? "auth" : showHosting ? "choose" : "url",
  );
  const [serverUrl, setServerUrl] = useState(initialServerUrl ?? "");
  const [serverName, setServerName] = useState(initialServerUrl ? getDefaultServerName(initialServerUrl) : "");
  const [serverIconUrl, setServerIconUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);

  // Create server state
  const [createEmail, setCreateEmail] = useState("");
  const [subdomain, setSubdomain] = useState("");
  const [newServerName, setNewServerName] = useState("");
  const [createAdminUsername, setCreateAdminUsername] = useState("");
  const [createAdminPassword, setCreateAdminPassword] = useState("");
  const [subdomainEdited, setSubdomainEdited] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstileElementRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetRef = useRef<string | number | null>(null);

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
          setServerIconUrl(info.serverIconUrl ?? "");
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

  useEffect(() => {
    if (step !== "create" || !requiresTurnstile) {
      return;
    }

    const renderTurnstile = () => {
      const api = (window as typeof window & { turnstile?: any }).turnstile;
      if (!api || !turnstileElementRef.current) {
        return;
      }

      if (turnstileWidgetRef.current != null) {
        api.reset(turnstileWidgetRef.current);
        return;
      }

      turnstileWidgetRef.current = api.render(turnstileElementRef.current, {
        sitekey: TURNSTILE_SITE_KEY!,
        callback: (token: string) => setTurnstileToken(token),
        "expired-callback": () => setTurnstileToken(""),
        "error-callback": () => setTurnstileToken(""),
      });
    };

    const existing = document.querySelector<HTMLScriptElement>(
      "script[data-turnstile-script='true']",
    );
    if ((window as typeof window & { turnstile?: any }).turnstile) {
      renderTurnstile();
      return;
    }

    if (existing) {
      existing.addEventListener("load", renderTurnstile, { once: true });
      return () => {
        existing.removeEventListener("load", renderTurnstile);
      };
    }

    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    script.defer = true;
    script.dataset.turnstileScript = "true";
    script.addEventListener("load", renderTurnstile, { once: true });
    document.head.append(script);

    return () => {
      script.removeEventListener("load", renderTurnstile);
    };
  }, [requiresTurnstile, step]);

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
      setServerIconUrl(info.serverIconUrl ?? "");
      setStep("auth");
      setMode("login");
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
        serverIconUrl,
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

    if (!HOSTING_API_URL) {
      setError("Hosting is unavailable right now.");
      return;
    }

    const normalizedEmail = createEmail.trim().toLowerCase();
    const normalizedName = newServerName.trim();
    const trimmed = subdomain.trim().toLowerCase();
    const normalizedAdminUsername = createAdminUsername.trim();

    if (!isValidEmail(normalizedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (normalizedName.length < 1 || normalizedName.length > 255) {
      setError("Server name must be between 1 and 255 characters.");
      return;
    }
    if (!isValidSubdomain(trimmed)) {
      setError("Subdomain must be 3-63 characters, lowercase letters, numbers, and hyphens only. No leading or trailing hyphens.");
      return;
    }
    if (reservedSubdomains.has(trimmed)) {
      setError("That subdomain is reserved.");
      return;
    }
    if (normalizedAdminUsername.length < 1 || normalizedAdminUsername.length > 32) {
      setError("Admin username must be between 1 and 32 characters.");
      return;
    }
    if (createAdminPassword.length < 6) {
      setError("Admin password must be at least 6 characters.");
      return;
    }
    if (requiresTurnstile && !turnstileToken) {
      setError("Please complete the verification challenge.");
      return;
    }

    setLoading(true);
    try {
      const result = await ServerApiClient.createHostedServer(
        HOSTING_API_URL,
        {
          email: normalizedEmail,
          name: normalizedName,
          subdomain: trimmed,
          adminUsername: normalizedAdminUsername,
          adminPassword: createAdminPassword,
          turnstileToken: requiresTurnstile ? turnstileToken : undefined,
        },
      );

      setServerUrl(result.url);
      setServerName(result.name);
      setUsername(normalizedAdminUsername);
      setPassword(createAdminPassword);
      setRememberMe(true);
      setStep("auth");
      setMode("login");
      setTurnstileToken("");
    } catch (err) {
      setError(parseCreateError(err));
    } finally {
      setLoading(false);
    }
  };

  const valid =
    username.trim().length >= 1 &&
    username.trim().length <= 32 &&
    password.length >= 6;

  const createValid =
    isValidEmail(createEmail.trim().toLowerCase()) &&
    newServerName.trim().length > 0 &&
    newServerName.trim().length <= 255 &&
    subdomain.trim().length >= 3 &&
    isValidSubdomain(subdomain.trim().toLowerCase()) &&
    !reservedSubdomains.has(subdomain.trim().toLowerCase()) &&
    createAdminUsername.trim().length >= 1 &&
    createAdminUsername.trim().length <= 32 &&
    createAdminPassword.length >= 6 &&
    (!requiresTurnstile || turnstileToken.length > 0);

  const handleUseAnotherServer = () => {
    setServerUrl("");
    setServerName("");
    setUsername("");
    setPassword("");
    setMode("login");
    setError("");
    setStep(showHosting ? "choose" : "url");
    navigate("/add-server", { replace: true });
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        {step === "choose" ? (
          <div style={styles.form}>
            <h1 style={styles.title}>Get Started</h1>
            <p style={styles.subtitle}>Join an existing server or create a hosted one.</p>
            <button
              type="button"
              onClick={() => {
                setStep("url");
                setError("");
              }}
              style={styles.button}
            >
              Join Existing Server
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("create");
                setError("");
              }}
              style={styles.outlineButton}
            >
              Create with Blab Hosting
            </button>
            {!isInitial && (
              <button type="button" onClick={onClose} style={styles.cancelBtn}>
                Cancel
              </button>
            )}
          </div>
        ) : step === "create" ? (
          <form onSubmit={handleCreateServer} style={styles.form}>
            <h1 style={styles.title}>Create with Blab Hosting</h1>
            <p style={styles.subtitle}>Set up your server and super admin account.</p>
            <div>
              <input
                type="email"
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                placeholder="Email"
                autoComplete="email"
                aria-label="Email"
                style={styles.input}
              />
            </div>
            <div>
              <input
                type="text"
                value={newServerName}
                onChange={(e) => {
                  const value = e.target.value;
                  setNewServerName(value);
                  if (!subdomainEdited) {
                    setSubdomain(slugifySubdomain(value));
                  }
                }}
                placeholder="Server name"
                aria-label="Server name"
                style={styles.input}
              />
            </div>
            <div>
              <div style={styles.subdomainRow}>
                <input
                  type="text"
                  value={subdomain}
                  onChange={(e) => {
                    setSubdomainEdited(true);
                    setSubdomain(slugifySubdomain(e.target.value));
                  }}
                  placeholder="my-team"
                  autoComplete="off"
                  maxLength={63}
                  aria-label="Server subdomain"
                  style={{ ...styles.input, flex: 1 }}
                />
                <span style={styles.subdomainSuffix}>.{HOSTING_BASE_DOMAIN}</span>
              </div>
            </div>
            <div>
              <input
                type="text"
                value={createAdminUsername}
                onChange={(e) => setCreateAdminUsername(e.target.value)}
                placeholder="Initial super admin username"
                autoComplete="username"
                maxLength={32}
                aria-label="Initial super admin username"
                style={styles.input}
              />
            </div>
            <div>
              <input
                type="password"
                value={createAdminPassword}
                onChange={(e) => setCreateAdminPassword(e.target.value)}
                placeholder="Initial super admin password"
                autoComplete="new-password"
                aria-label="Initial super admin password"
                style={styles.input}
              />
            </div>
            {requiresTurnstile ? <div ref={turnstileElementRef} style={styles.turnstile} /> : null}
            {error && <p style={styles.error}>{error}</p>}
            <button type="submit" disabled={!createValid || loading} style={styles.button}>
              {loading ? "Creating..." : "Create Server"}
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("choose");
                setError("");
                setTurnstileToken("");
              }}
              style={styles.cancelBtn}
            >
              Back
            </button>
          </form>
        ) : step === "url" ? (
          <form onSubmit={handleProbe} style={styles.form}>
            <h1 style={styles.title}>Join a Server</h1>
            <p style={styles.subtitle}>Enter the URL of a Blab server</p>
            <input
              type="text"
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://chat.example.com"
              autoFocus
              aria-label="Server URL"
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
            <h1 style={styles.title}>{serverName}</h1>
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
              aria-label="Username"
              style={styles.input}
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (6+ characters)"
              aria-label="Password"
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
            {hasKnownServer ? (
              <button type="button" onClick={handleUseAnotherServer} style={styles.cancelBtn}>
                Use another server
              </button>
            ) : (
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
  turnstile: { display: "flex", justifyContent: "center", minHeight: 65 },
};
