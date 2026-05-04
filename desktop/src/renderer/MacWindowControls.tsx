import type { CSSProperties } from "react";

type WindowControlStyle = CSSProperties & {
  WebkitAppRegion?: "drag" | "no-drag";
};

const controls = [
  { action: "close", label: "Close", color: "#ff5f57", border: "#e0443e" },
  { action: "minimize", label: "Minimize", color: "#ffbd2e", border: "#dea123" },
  { action: "maximize", label: "Enter full screen", color: "#28c840", border: "#1fa333" },
] as const;

export default function MacWindowControls() {
  if (window.electronAPI?.platform !== "darwin") return null;

  return (
    <div style={styles.container} aria-label="Window controls">
      {controls.map((control) => (
        <button
          key={control.action}
          onClick={() => window.electronAPI?.windowControl?.(control.action)}
          style={{
            ...styles.button,
            background: control.color,
            borderColor: control.border,
          }}
          aria-label={control.label}
          title={control.label}
        />
      ))}
    </div>
  );
}

const styles: Record<string, WindowControlStyle> = {
  container: {
    position: "fixed",
    top: 13,
    left: 20,
    zIndex: 10000,
    display: "flex",
    alignItems: "center",
    gap: 9,
    WebkitAppRegion: "no-drag",
  },
  button: {
    width: 10,
    height: 10,
    padding: 0,
    borderRadius: "50%",
    border: "0.5px solid",
    boxShadow: "0 0 0 0.5px rgba(0, 0, 0, 0.22)",
  },
};
