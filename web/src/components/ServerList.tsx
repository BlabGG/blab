import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useMultiServer } from "../contexts/MultiServerContext";
import { isElectron } from "../platform";

interface Props {
  onAddServer: () => void;
  mobileInSidebar?: boolean;
  onServerSelected?: () => void;
}

export default function ServerList({ onAddServer, mobileInSidebar = false, onServerSelected }: Props) {
  const { servers, activeServerUrl, switchServer, removeServer, serverUnreads } = useMultiServer();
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

  const desktopRailWidth = isElectron && !mobileInSidebar ? 78 : styles.container.width;
  const containerStyle = mobileInSidebar ? styles.mobileContainer : {
    ...styles.container,
    width: desktopRailWidth,
    paddingTop: isElectron ? "24px" : "env(safe-area-inset-top)",
  };
  
  return (
    <div style={containerStyle}>
      {servers.map((server, index) => {
        const isActive = server.url === activeServerUrl;
        const hasUnread = serverUnreads[server.url] && !isActive;
        const wrapperStyle = mobileInSidebar
          ? styles.mobileIconWrapper
          : {
              ...styles.iconWrapper,
              marginTop: isElectron && index === 0 ? 8 : 0,
            };
        return (
          <div key={server.url} style={wrapperStyle}>
            {isActive && <div style={mobileInSidebar ? styles.mobileActivePill : styles.activePill} />}
            {hasUnread && !isActive && <div style={mobileInSidebar ? styles.mobileUnreadDot : styles.unreadDot} />}
            <button
              onClick={() => {
                switchServer(server.url);
                onServerSelected?.();
              }}
              onContextMenu={(e) => handleContextMenu(e, server.url)}
              style={{
                ...styles.serverIcon,
                background: isActive ? "var(--accent)" : "var(--surface-2)",
                borderColor: isActive ? "transparent" : "var(--border)",
                borderRadius: isActive ? 14 : 18,
              }}
              aria-label={`Switch to server ${server.name}`}
              title={server.name}
            >
              {server.name.charAt(0).toUpperCase()}
            </button>
          </div>
        );
      })}
      <div style={mobileInSidebar ? styles.mobileSeparator : styles.separator} />
      <button className="ui-icon-btn" onClick={onAddServer} style={styles.addBtn} title="Add a server" aria-label="Add server">
        <PlusIcon style={{ width: 18, height: 18 }} />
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
  container: {
    width: 60,
    background: "var(--bg-tertiary)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    paddingTop: "env(safe-area-inset-top)",
    paddingBottom: 12,
    gap: 8,
    flexShrink: 0,
    overflowY: "auto",
    paddingLeft: 0,
    paddingRight: 0,
  },
  iconWrapper: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: 48,
    paddingTop: 4,
  },
  activePill: {
    position: "absolute",
    left: -8,
    width: 4,
    height: 32,
    borderRadius: "0 4px 4px 0",
    background: "var(--accent)",
  },
  unreadDot: {
    position: "absolute",
    left: -8,
    width: 4,
    height: 8,
    borderRadius: "0 4px 4px 0",
    background: "var(--text-normal)",
  },
  serverIcon: {
    width: 40,
    height: 40,
    border: "1px solid var(--border)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 16,
    fontWeight: 700,
    color: "white",
    cursor: "pointer",
    transition: "border-radius 0.15s ease, background 0.15s ease, border-color 0.15s ease, transform 0.15s ease",
    flexShrink: 0,
  },
  separator: {
    width: 32,
    height: 2,
    background: "var(--border)",
    borderRadius: 1,
  },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 18,
    border: "1px solid var(--border)",
    background: "var(--surface-1)",
    color: "var(--accent)",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "border-radius 0.15s ease, background 0.15s ease, border-color 0.15s ease",
  },
  contextBackdrop: {
    position: "fixed",
    inset: 0,
    zIndex: 999,
  },
  contextMenu: {
    position: "fixed",
    zIndex: 1000,
    background: "var(--bg-primary)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    overflow: "hidden",
    minWidth: 160,
  },
  contextMenuItem: {
    width: "100%",
    padding: "10px 14px",
    fontSize: 14,
    color: "var(--danger)",
    background: "transparent",
    border: "none",
    cursor: "pointer",
    textAlign: "left",
  },
  mobileContainer: {
    width: "100%",
    background: "var(--bg-tertiary)",
    display: "flex",
    flexDirection: "row",
    alignItems: "center",
    padding: "8px 10px",
    gap: 8,
    flexShrink: 0,
    overflowX: "auto",
    overflowY: "hidden",
    borderBottom: "1px solid var(--border)",
  },
  mobileIconWrapper: {
    position: "relative",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  mobileActivePill: {
    position: "absolute",
    top: -8,
    left: "50%",
    transform: "translateX(-50%)",
    width: 20,
    height: 3,
    borderRadius: 2,
    background: "var(--accent)",
  },
  mobileUnreadDot: {
    position: "absolute",
    top: -2,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: "var(--text-primary)",
  },
  mobileSeparator: {
    width: 2,
    height: 32,
    background: "var(--border)",
    borderRadius: 1,
    marginLeft: 2,
    marginRight: 2,
  },
};
