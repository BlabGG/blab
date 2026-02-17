import type { CSSProperties } from "react";

export const hamburgerBtn: CSSProperties = {
  background: "none",
  border: "none",
  color: "var(--text-secondary)",
  padding: 4,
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
  gap: 8,
  height: "var(--panel-header-height)",
  padding: "0 24px",
  flexShrink: 0,
  borderBottom: "1px solid var(--border)",
};

export const backdrop: CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(0, 0, 0, 0.5)",
  zIndex: 100,
  transition: "opacity 0.25s ease",
};
