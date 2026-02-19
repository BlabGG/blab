import { useUIStore } from "../../stores/uiStore";

export default function UpdateBanner() {
  const show = useUIStore((s) => s.swNeedsRefresh);
  const apply = useUIStore((s) => s.applySWUpdate);

  if (!show) return null;

  return (
    <div style={styles.banner}>
      <span style={styles.text}>A new version is available.</span>
      <button style={styles.btn} onClick={apply}>
        Refresh
      </button>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  banner: {
    position: "fixed",
    bottom: 24,
    right: 24,
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "10px 16px",
    background: "var(--surface-overlay)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-sm)",
    boxShadow: "var(--shadow-2)",
    zIndex: 300,
  },
  text: { fontSize: 14, color: "var(--text-normal)" },
  btn: {
    background: "var(--accent)",
    color: "white",
    border: "none",
    borderRadius: "var(--radius-sm)",
    padding: "6px 14px",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
};
