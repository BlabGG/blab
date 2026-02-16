import { useState, useEffect, useCallback } from "react";

interface ScreenSource {
  id: string;
  name: string;
  thumbnail: string;
  appIcon: string | null;
}

export default function ScreenSharePicker() {
  const [sources, setSources] = useState<ScreenSource[] | null>(null);

  useEffect(() => {
    const cleanup = window.electronAPI?.onScreenShareSources?.((s: ScreenSource[]) => {
      setSources(s);
    });
    return cleanup;
  }, []);

  const select = useCallback((id: string) => {
    window.electronAPI?.selectScreenShareSource?.(id);
    setSources(null);
  }, []);

  const cancel = useCallback(() => {
    window.electronAPI?.selectScreenShareSource?.(null);
    setSources(null);
  }, []);

  if (!sources) return null;

  const screens = sources.filter((s) => s.id.startsWith("screen:"));
  const windows = sources.filter((s) => s.id.startsWith("window:"));

  return (
    <div style={styles.overlay} onClick={cancel}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.header}>
          <h2 style={styles.title}>Share your screen</h2>
          <button style={styles.closeBtn} onClick={cancel}>
            &times;
          </button>
        </div>

        <div style={styles.content}>
          {screens.length > 0 && (
            <Section label="Entire Screen" sources={screens} onSelect={select} />
          )}
          {windows.length > 0 && (
            <Section label="Application Windows" sources={windows} onSelect={select} />
          )}
        </div>
      </div>
    </div>
  );
}

function Section({
  label,
  sources,
  onSelect,
}: {
  label: string;
  sources: ScreenSource[];
  onSelect: (id: string) => void;
}) {
  return (
    <div style={styles.section}>
      <h3 style={styles.sectionLabel}>{label}</h3>
      <div style={styles.grid}>
        {sources.map((s) => (
          <button key={s.id} style={styles.sourceBtn} onClick={() => onSelect(s.id)}>
            <img src={s.thumbnail} alt={s.name} style={styles.thumbnail} draggable={false} />
            <span style={styles.sourceName}>
              {s.appIcon && (
                <img src={s.appIcon} alt="" style={styles.appIcon} draggable={false} />
              )}
              {s.name}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(4, 6, 14, 0.74)",
    backdropFilter: "blur(2px)",
    WebkitBackdropFilter: "blur(2px)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
  },
  modal: {
    background: "var(--surface-1)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-lg)",
    boxShadow: "var(--shadow-2)",
    width: "90%",
    maxWidth: 720,
    maxHeight: "80vh",
    display: "flex",
    flexDirection: "column",
    overflow: "hidden",
  },
  content: {
    flex: 1,
    minHeight: 0,
    overflowY: "auto" as const,
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "16px 20px",
    borderBottom: "1px solid var(--border)",
  },
  title: {
    fontSize: 16,
    fontWeight: 600,
    color: "var(--text-strong)",
    margin: 0,
  },
  closeBtn: {
    background: "none",
    color: "var(--text-muted)",
    fontSize: 22,
    lineHeight: 1,
    padding: "4px 8px",
    borderRadius: "var(--radius-sm)",
  },
  section: {
    padding: "12px 20px",
  },
  sectionLabel: {
    fontSize: 11,
    textTransform: "uppercase" as const,
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
    fontWeight: 700,
    marginBottom: 10,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
    gap: 10,
    overflowY: "auto" as const,
  },
  sourceBtn: {
    background: "var(--surface-2)",
    border: "2px solid transparent",
    borderRadius: "var(--radius-md)",
    padding: 6,
    cursor: "pointer",
    display: "flex",
    flexDirection: "column" as const,
    alignItems: "stretch",
    transition: "border-color 0.15s ease, background 0.15s ease",
  },
  thumbnail: {
    width: "100%",
    aspectRatio: "3 / 2",
    objectFit: "cover" as const,
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-0)",
  },
  sourceName: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    marginTop: 6,
    fontSize: 12,
    color: "var(--text-normal)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap" as const,
    padding: "0 2px",
  },
  appIcon: {
    width: 16,
    height: 16,
    flexShrink: 0,
  },
};
