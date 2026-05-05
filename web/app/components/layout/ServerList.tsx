import { useState } from "react";
import { useNavigate } from "react-router";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useMultiServerStore } from "../../stores/multiServerStore";
import { encodeServerUrl } from "../../utils/serverUrl";
import { electronPlatform, isElectron } from "../../platform";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";

interface Props {
  onAddServer: () => void;
  mobileInSidebar?: boolean;
  onServerSelected?: () => void;
}

export default function ServerList({ onAddServer, mobileInSidebar = false, onServerSelected }: Props) {
  const navigate = useNavigate();
  const servers = useMultiServerStore((s) => s.servers);
  const activeServerUrl = useMultiServerStore((s) => s.activeServerUrl);
  const removeServer = useMultiServerStore((s) => s.removeServer);
  const serverUnreads = useMultiServerStore((s) => s.serverUnreads);
  const [contextMenu, setContextMenu] = useState<{ url: string; x: number; y: number } | null>(null);

  const handleContextMenu = (e: React.MouseEvent, url: string) => {
    e.preventDefault();
    setContextMenu({ url, x: e.clientX, y: e.clientY });
  };

  const handleRemove = () => {
    if (contextMenu) {
      removeServer(contextMenu.url);
      setContextMenu(null);
    }
  };

  const useDesktopRail = isElectron && !mobileInSidebar;
  const usesNativeTitleInset = isElectron && electronPlatform === "darwin" && !mobileInSidebar;
  const desktopRailWidth = useDesktopRail
    ? "calc(78px + var(--macos-sidebar-leading-gap))"
    : styles.container.width;
  const containerStyle = mobileInSidebar ? styles.mobileContainer : {
    ...styles.container,
    width: desktopRailWidth,
    paddingTop: usesNativeTitleInset ? "24px" : "var(--space-3)",
  };

  return (
    <div style={containerStyle}>
      {servers.map((server, index) => {
        const isActive = server.url === activeServerUrl;
        const hasUnread = serverUnreads[server.url] && !isActive;
        const iconUrl = server.serverIconUrl
          ? server.serverIconUrl.startsWith("/")
            ? `${server.url}${server.serverIconUrl}`
            : server.serverIconUrl
          : "";
        const iconImageAttrs = iconUrl ? fixedImageVariantAttrs(iconUrl, 40, [64, 128, 256]) : null;
        const wrapperStyle = mobileInSidebar
          ? styles.mobileIconWrapper
          : {
              ...styles.iconWrapper,
              marginTop: usesNativeTitleInset && index === 0 ? 8 : 0,
            };
        return (
          <div key={server.url} style={wrapperStyle}>
            {hasUnread && !isActive && <div style={mobileInSidebar ? styles.mobileUnreadDot : styles.unreadDot} />}
            <button
              onClick={() => {
                navigate(`/servers/${encodeServerUrl(server.url)}`);
                onServerSelected?.();
              }}
              onContextMenu={(e) => handleContextMenu(e, server.url)}
              style={{
                ...styles.serverIcon,
                background: iconUrl ? "var(--surface-2)" : isActive ? "var(--accent)" : "var(--surface-2)",
                borderColor: isActive ? "transparent" : "var(--border)",
                color: isActive ? "white" : "var(--text-normal)",
                boxShadow: isActive
                  ? "var(--server-icon-shadow), 0 0 0 3px var(--focus-ring)"
                  : "var(--server-icon-shadow)",
              }}
              aria-label={`Switch to server ${server.name}`}
              title={server.name}
            >
              {iconUrl ? (
                <img {...iconImageAttrs!} alt="" style={styles.serverIconImage} decoding="async" />
              ) : (
                server.name.charAt(0).toUpperCase()
              )}
            </button>
          </div>
        );
      })}
      <div style={mobileInSidebar ? styles.mobileSeparator : styles.separator} />
      <button onClick={onAddServer} style={styles.addBtn} title="Add a server" aria-label="Add server">
        <PlusIcon style={{ width: 24, height: 24 }} strokeWidth={3} />
      </button>
      {contextMenu && (
        <>
          <div style={styles.contextBackdrop} onClick={() => setContextMenu(null)} />
          <div style={{ ...styles.contextMenu, top: contextMenu.y, left: contextMenu.x }}>
            <button onClick={handleRemove} style={styles.contextMenuItem}>
              Remove Server
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { width: "var(--server-rail-width)", background: "var(--surface-0)", display: "flex", flexDirection: "column", alignItems: "center", paddingTop: "env(safe-area-inset-top)", paddingBottom: "var(--space-3)", gap: "var(--space-2)", flexShrink: 0, overflowY: "auto", paddingLeft: 0, paddingRight: 0 },
  iconWrapper: { position: "relative", display: "flex", alignItems: "center", justifyContent: "center", width: 48, paddingTop: 4 },
  unreadDot: { position: "absolute", left: -8, width: 4, height: 8, borderRadius: "0 4px 4px 0", background: "var(--text-normal)" },
  serverIcon: { width: 40, height: 40, border: "1px solid transparent", borderRadius: "var(--radius-lg)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "var(--font-size-md)", fontWeight: 700, color: "var(--text-normal)", cursor: "pointer", boxShadow: "var(--server-icon-shadow)", transition: "background var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard), box-shadow var(--motion-fast) var(--ease-standard), color var(--motion-fast) var(--ease-standard), transform var(--motion-fast) var(--ease-standard)", flexShrink: 0, overflow: "hidden", padding: 0 },
  serverIconImage: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
  separator: { width: 30, height: 1, background: "var(--divider-subtle)", borderRadius: 1 },
  addBtn: { width: 46, height: 46, borderRadius: 20, border: "1px solid transparent", background: "var(--surface-1)", color: "var(--accent)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "var(--server-icon-shadow)", transition: "border-radius var(--motion-fast) var(--ease-standard), background var(--motion-fast) var(--ease-standard), border-color var(--motion-fast) var(--ease-standard)" },
  contextBackdrop: { position: "fixed", inset: 0, zIndex: 999 },
  contextMenu: { position: "fixed", zIndex: 1000, background: "var(--bg-primary)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", overflow: "hidden", minWidth: 160 },
  contextMenuItem: { width: "100%", padding: "10px 14px", fontSize: "var(--font-size-md)", color: "var(--danger)", background: "transparent", border: "none", cursor: "pointer", textAlign: "left" },
  mobileContainer: { width: "100%", background: "var(--surface-0)", display: "flex", flexDirection: "row", alignItems: "center", padding: "var(--space-2) 10px", gap: "var(--space-2)", flexShrink: 0, overflowX: "auto", overflowY: "hidden" },
  mobileIconWrapper: { position: "relative", display: "flex", alignItems: "center", justifyContent: "center" },
  mobileUnreadDot: { position: "absolute", top: -2, right: -2, width: 8, height: 8, borderRadius: "50%", background: "var(--text-primary)" },
  mobileSeparator: { width: 1, height: 32, background: "var(--divider-subtle)", borderRadius: 1, marginLeft: 2, marginRight: 2 },
};
