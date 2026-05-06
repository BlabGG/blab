import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import type { Permissions } from "../../stores/serverStore";
import { responsiveImageVariantAttrs } from "../../utils/imageVariants";

interface Props {
  serverName: string;
  serverBannerUrl?: string;
  permissions: Permissions;
  onServerSettings: () => void;
  onEmojisSettings: () => void;
  onRolesSettings: () => void;
  onCreateCategory: () => void;
  onCreateChannel: () => void;
}

export default function ServerMenu({
  serverName,
  serverBannerUrl,
  permissions,
  onServerSettings,
  onEmojisSettings,
  onRolesSettings,
  onCreateCategory,
  onCreateChannel,
}: Props) {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const bannerImageAttrs = serverBannerUrl
    ? responsiveImageVariantAttrs(serverBannerUrl, [320, 640, 960, 1280], "260px", 640)
    : null;

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setShow(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div
      style={{
        ...styles.brand,
        ...(serverBannerUrl ? styles.brandWithBanner : {}),
      }}
      ref={ref}
    >
      {serverBannerUrl && (
        <>
          <img
            {...bannerImageAttrs!}
            alt=""
            style={styles.bannerImage}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
          <div style={styles.bannerShade} />
        </>
      )}
      <button
        className="ui-list-item"
        onClick={() => setShow((v) => !v)}
        aria-expanded={show}
        aria-haspopup="menu"
        style={{
          ...styles.brandBtn,
          ...(serverBannerUrl ? styles.brandBtnWithBanner : {}),
        }}
      >
        <h1 style={{ ...styles.logo, ...(serverBannerUrl ? styles.logoOnBanner : {}) }}>{serverName}</h1>
        <ChevronDownIcon style={{
          width: 16, height: 16, color: serverBannerUrl ? "white" : "var(--text-secondary)",
          filter: serverBannerUrl ? "drop-shadow(0 1px 5px rgba(0, 0, 0, 0.65))" : undefined,
          transition: "transform var(--motion-fast) var(--ease-standard)",
          transform: show ? "rotate(180deg)" : "rotate(0deg)",
        }} />
      </button>
      {show && (
        <div style={styles.menu} role="menu">
          {permissions.manageServerSettings && (
            <button className="ui-list-item" role="menuitem" onClick={() => { setShow(false); onServerSettings(); }} style={styles.menuItem}>
              Server Settings
            </button>
          )}
          {permissions.manageRoles && (
            <button className="ui-list-item" role="menuitem" onClick={() => { setShow(false); onRolesSettings(); }} style={styles.menuItem}>
              Roles
            </button>
          )}
          {permissions.manageEmojis && (
            <button className="ui-list-item" role="menuitem" onClick={() => { setShow(false); onEmojisSettings(); }} style={styles.menuItem}>
              Emojis
            </button>
          )}
          {permissions.manageChannels && (
            <button className="ui-list-item" role="menuitem" onClick={() => { setShow(false); onCreateCategory(); }} style={styles.menuItem}>
              Create Category
            </button>
          )}
          {permissions.manageChannels && (
            <button className="ui-list-item" role="menuitem" onClick={() => { setShow(false); onCreateChannel(); }} style={styles.menuItem}>
              Create Channel
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  brand: { height: "var(--panel-header-height)", padding: 0, position: "relative", display: "flex", alignItems: "center", overflow: "visible" },
  brandWithBanner: { height: 146, alignItems: "stretch", borderBottom: "none", overflow: "visible" },
  bannerImage: { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" },
  bannerShade: { position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(8, 13, 31, 0.16), rgba(8, 13, 31, 0.58))" },
  brandBtn: { display: "flex", alignItems: "center", justifyContent: "space-between", background: "transparent", border: "none", minHeight: "var(--panel-header-height)", padding: "0 var(--space-4)", borderRadius: "var(--radius-lg) var(--radius-lg) 0 0", cursor: "pointer", width: "100%", position: "relative", zIndex: 1 },
  brandBtnWithBanner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "var(--panel-header-height)",
    minHeight: "var(--panel-header-height)",
    alignItems: "center",
    padding: "0 var(--space-4)",
  },
  logo: { fontSize: "var(--font-size-lg)", fontWeight: 650, color: "var(--text-strong)", margin: 0, lineHeight: "var(--line-height-tight)" },
  logoOnBanner: { color: "white", textShadow: "0 1px 8px rgba(0, 0, 0, 0.6)" },
  menu: { position: "absolute", top: "calc(100% + var(--space-1))", left: "var(--space-2)", right: "var(--space-2)", background: "var(--surface-overlay)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-sm)", overflow: "hidden", zIndex: 10, boxShadow: "var(--shadow-2)" },
  menuItem: { width: "100%", padding: "10px var(--space-3)", fontSize: "var(--font-size-md)", color: "var(--text-normal)", background: "transparent", border: "none", cursor: "pointer", textAlign: "left" },
};
