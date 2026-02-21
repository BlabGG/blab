import { useState, useRef } from "react";
import type { Conversation, User } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { useServerStore } from "../../stores/serverStore";
import Avatar from "./Avatar";
import { modalCard, modalOverlay, primaryButton, secondaryButton } from "../../styles/shared";
import { logError } from "../../utils/logger";

interface Props {
  conversationRoomId: string;
  existingMemberIds: string[];
  currentUserId: string;
  api: ScopedApi;
  onMembersAdded: (updated: Conversation) => void;
  onClose: () => void;
}

export default function AddMembersModal({
  conversationRoomId, existingMemberIds, currentUserId, api, onMembersAdded, onClose,
}: Props) {
  const allUsers = useServerStore((s) => s.users);
  const [selected, setSelected] = useState<User[]>([]);
  const [filter, setFilter] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const excludedIds = new Set([currentUserId, ...existingMemberIds, ...selected.map((u) => u.id)]);
  const filtered = allUsers.filter((u) => !excludedIds.has(u.id) && u.username.toLowerCase().startsWith(filter.toLowerCase()));
  const visible = filtered.slice(0, 8);

  const handleSelect = (user: User) => { setSelected((prev) => [...prev, user]); setFilter(""); setHighlightIndex(0); inputRef.current?.focus(); };
  const handleRemove = (userId: string) => { setSelected((prev) => prev.filter((u) => u.id !== userId)); inputRef.current?.focus(); };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (showDropdown && visible.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setHighlightIndex((i) => (i + 1) % visible.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setHighlightIndex((i) => (i - 1 + visible.length) % visible.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); handleSelect(visible[highlightIndex]); return; }
      if (e.key === "Escape") { e.preventDefault(); setShowDropdown(false); return; }
    }
    if (e.key === "Backspace" && filter === "" && selected.length > 0) setSelected((prev) => prev.slice(0, -1));
  };

  const handleSubmit = async () => {
    if (selected.length === 0 || loading) return;
    setLoading(true);
    try {
      const updated = await api.addConversationMembers(conversationRoomId, selected.map((u) => u.id));
      onMembersAdded(updated);
      onClose();
    } catch (e) {
      logError("AddMembers.add", e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => { e.stopPropagation(); setShowDropdown(false); }}>
        <h2 style={styles.title}>Add Members</h2>
        <div style={styles.inputArea} onClick={(e) => e.stopPropagation()}>
          <div style={styles.pillContainer}>
            {selected.map((u) => (
              <span key={u.id} style={styles.pill}>
                {u.username}
                <button style={styles.pillRemove} onClick={() => handleRemove(u.id)}>&times;</button>
              </span>
            ))}
            <input
              ref={inputRef}
              value={filter}
              onChange={(e) => { setFilter(e.target.value); setHighlightIndex(0); setShowDropdown(true); }}
              onFocus={() => setShowDropdown(true)}
              onKeyDown={handleKeyDown}
              placeholder={selected.length === 0 ? "Search users..." : ""}
              style={styles.input}
              autoFocus
            />
          </div>
          {showDropdown && visible.length > 0 && (
            <div style={styles.dropdown} onClick={(e) => e.stopPropagation()}>
              {visible.map((user, i) => (
                <div
                  key={user.id}
                  style={{ ...styles.dropdownItem, background: i === highlightIndex ? "var(--bg-tertiary)" : "transparent" }}
                  onMouseDown={(e) => { e.preventDefault(); handleSelect(user); }}
                  onMouseEnter={() => setHighlightIndex(i)}
                >
                  <Avatar user={user} size={24} />
                  <span style={styles.dropdownUsername}>{user.username}</span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={styles.actions}>
          <button onClick={onClose} style={styles.cancelBtn} disabled={loading}>Cancel</button>
          <button onClick={handleSubmit} style={{ ...styles.addBtn, opacity: selected.length === 0 || loading ? 0.5 : 1 }} disabled={selected.length === 0 || loading}>
            {loading ? "Adding..." : "Add"}
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: { ...modalOverlay, background: "var(--overlay-strong)", zIndex: 300 },
  modal: { ...modalCard, background: "var(--surface-1)", border: "1px solid var(--border)", padding: "var(--space-7)", display: "flex", flexDirection: "column", gap: "var(--space-4)", width: 400 },
  title: { fontSize: "var(--font-size-xl)", fontWeight: 700, color: "var(--text-strong)" },
  inputArea: { position: "relative" },
  pillContainer: { display: "flex", flexWrap: "wrap", gap: "var(--space-1)", padding: "8px 10px", background: "var(--surface-0)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", alignItems: "center", minHeight: 40 },
  pill: { display: "inline-flex", alignItems: "center", gap: "var(--space-1)", padding: "2px 8px", borderRadius: 12, background: "var(--accent)", color: "white", fontSize: "var(--font-size-sm)", fontWeight: 500, whiteSpace: "nowrap" },
  pillRemove: { background: "none", border: "none", color: "white", cursor: "pointer", padding: "0 2px", fontSize: 14, lineHeight: 1 },
  input: { flex: 1, minWidth: 80, background: "transparent", border: "none", color: "inherit", outline: "none", fontSize: "var(--font-size-md)", fontFamily: "inherit", padding: "2px 0" },
  dropdown: { position: "absolute", top: "100%", left: 0, right: 0, background: "var(--surface-1)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", marginTop: "var(--space-1)", padding: "4px 0", maxHeight: 200, overflowY: "auto", zIndex: 50, boxShadow: "var(--shadow-1)" },
  dropdownItem: { display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "8px 12px", cursor: "pointer" },
  dropdownUsername: { fontSize: "var(--font-size-md)", fontWeight: 500 },
  actions: { display: "flex", justifyContent: "flex-end", gap: "var(--space-3)" },
  cancelBtn: { ...secondaryButton, border: "none", background: "transparent", color: "var(--text-secondary)" },
  addBtn: { ...primaryButton, padding: "8px 20px", fontWeight: 600 },
};
