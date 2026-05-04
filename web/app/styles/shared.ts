import type { CSSProperties } from "react";

export const transitionFast = "all var(--motion-fast) var(--ease-standard)";
export const transitionNormal = "all var(--motion-normal) var(--ease-standard)";

export const hamburgerBtn: CSSProperties = {
  background: "none",
  border: "none",
  color: "var(--text-secondary)",
  padding: "var(--space-1)",
  display: "flex",
  cursor: "pointer",
};

export const membersBtn: CSSProperties = {
  marginLeft: "auto",
  background: "none",
  border: "none",
  color: "var(--text-secondary)",
  cursor: "pointer",
  padding: 0,
  display: "flex",
  alignItems: "center",
};

export const roomHeader: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "var(--space-2)",
  height: "var(--panel-header-height)",
  marginTop: "var(--space-3)",
  padding: "0 var(--space-6)",
  flexShrink: 0,
  background: "var(--surface-0)",
};

export const backdrop: CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "var(--overlay-backdrop)",
  zIndex: 100,
  transition: "opacity var(--motion-slow) var(--ease-standard)",
};

export const panelBackButton: CSSProperties = {
  background: "var(--surface-2)",
  color: "var(--text-normal)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-sm)",
  width: 32,
  height: 32,
  padding: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
  cursor: "pointer",
};

export const panelTitle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  fontSize: "var(--font-size-lg)",
  fontWeight: 650,
  color: "var(--text-strong)",
  lineHeight: "var(--line-height-tight)",
};

export const settingsContent: CSSProperties = {
  padding: "var(--space-6)",
  maxWidth: 640,
};

export const settingsForm: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "var(--space-3)",
};

export const fieldLabel: CSSProperties = {
  display: "block",
  fontSize: "var(--font-size-sm)",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  color: "var(--text-muted)",
};

export const primaryButton: CSSProperties = {
  background: "var(--accent)",
  color: "white",
  border: "1px solid transparent",
  borderRadius: "var(--radius-sm)",
  padding: "9px var(--space-5)",
  fontSize: "var(--font-size-md)",
  fontWeight: 650,
  cursor: "pointer",
};

export const secondaryButton: CSSProperties = {
  background: "var(--surface-2)",
  color: "var(--text-muted)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-sm)",
  padding: "8px var(--space-4)",
  fontSize: "var(--font-size-md)",
  fontWeight: 600,
  cursor: "pointer",
};

export const dangerButton: CSSProperties = {
  background: "var(--danger)",
  color: "white",
  border: "1px solid transparent",
  borderRadius: "var(--radius-sm)",
  padding: "9px var(--space-4)",
  fontSize: "var(--font-size-md)",
  fontWeight: 650,
  cursor: "pointer",
};

export const modalOverlay: CSSProperties = {
  position: "fixed",
  inset: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "var(--overlay-backdrop)",
  zIndex: 300,
};

export const modalCard: CSSProperties = {
  background: "var(--surface-overlay)",
  border: "1px solid var(--border-strong)",
  borderRadius: "var(--radius-md)",
  boxShadow: "var(--shadow-2)",
  padding: "var(--space-6)",
  width: "var(--modal-width-md)",
  maxWidth: "calc(100vw - 32px)",
};
