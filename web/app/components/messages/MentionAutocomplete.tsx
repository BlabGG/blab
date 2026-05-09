import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import type { User, Role, Room, Emoji } from "../../types";
import Avatar from "../shared/Avatar";
import RoleIcon from "../shared/RoleIcon";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { PaperAirplaneIcon } from "@heroicons/react/24/solid";
import { HashtagIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import { getEmojiShortcodeSuggestions, replaceEmojiShortcodeNearCursor } from "../../utils/emojiShortcode";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";

interface MentionSuggestion {
  type: "user" | "role" | "channel" | "emoji";
  id: string;
  label: string;
  color?: string;
  icon?: string;
  user?: User;
  roomType?: "text" | "voice";
  emoji?: string;
  shortcode?: string;
  isCustomEmoji?: boolean;
  imageUrl?: string;
}

interface Props {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  users: User[];
  roles?: Role[];
  rooms?: Room[];
  emojis?: Emoji[];
  placeholder?: string;
  ariaLabel?: string;
  disabled?: boolean;
  sending?: boolean;
  canSubmit?: boolean;
  leadingControl?: React.ReactNode;
}

const CUSTOM_EMOJI_TOKEN_RE = /:([a-z0-9_]{2,32}):/g;
const CUSTOM_EMOJI_TOKEN_EXACT_RE = /^:([a-z0-9_]{2,32}):$/;
const LINE_BREAK_ELEMENT_NAMES = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DIV",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "LI",
  "MAIN",
  "P",
  "PRE",
  "SECTION",
]);

function getImageToken(node: Node): string | null {
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as HTMLElement;
  if (el.tagName !== "IMG") return null;
  return el.dataset.emojiToken ?? null;
}

function nodeTextLength(node: Node): number {
  if (node.nodeType === Node.TEXT_NODE) {
    return (node.textContent ?? "").length;
  }
  if (node.nodeName === "BR") {
    return 1;
  }
  const token = getImageToken(node);
  if (token) {
    return token.length;
  }
  let len = 0;
  for (const child of Array.from(node.childNodes)) {
    len += nodeTextLength(child);
  }
  return len;
}

function getCursorOffset(el: HTMLElement): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return 0;
  const range = sel.getRangeAt(0);
  const { startContainer, startOffset } = range;
  let offset = 0;
  let found = false;

  function walk(node: Node): void {
    if (found) return;

    if (node === startContainer) {
      if (node.nodeType === Node.TEXT_NODE) {
        offset += Math.min(startOffset, (node.textContent ?? "").length);
      } else {
        const children = Array.from(node.childNodes);
        for (let i = 0; i < Math.min(startOffset, children.length); i++) {
          offset += nodeTextLength(children[i]);
        }
      }
      found = true;
      return;
    }

    const token = getImageToken(node);
    if (token) {
      offset += token.length;
      return;
    }

    if (node.nodeType === Node.TEXT_NODE) {
      offset += (node.textContent ?? "").length;
      return;
    }

    if (node.nodeName === "BR") {
      offset += 1;
      return;
    }

    for (const child of Array.from(node.childNodes)) {
      walk(child);
      if (found) return;
    }
  }

  walk(el);
  return offset;
}

function setCursorOffset(el: HTMLElement, offset: number) {
  const sel = window.getSelection();
  if (!sel) return;
  let remaining = offset;
  const range = document.createRange();

  function walk(node: Node): boolean {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent ?? "").length;
      if (remaining <= len) {
        range.setStart(node, remaining);
        range.collapse(true);
        return true;
      }
      remaining -= len;
    } else if (node.nodeName === "BR") {
      if (remaining === 0) {
        const parent = node.parentNode!;
        const index = Array.from(parent.childNodes).indexOf(node as ChildNode);
        range.setStart(parent, index + 1);
        range.collapse(true);
        return true;
      }
      remaining -= 1;
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const token = getImageToken(node);
      if (token) {
        const len = token.length;
        const parent = node.parentNode!;
        const index = Array.from(parent.childNodes).indexOf(node as ChildNode);
        if (remaining === 0) {
          range.setStart(parent, index);
          range.collapse(true);
          return true;
        }
        if (remaining <= len) {
          range.setStart(parent, index + 1);
          range.collapse(true);
          return true;
        }
        remaining -= len;
        return false;
      }
      for (const child of Array.from(node.childNodes)) {
        if (walk(child)) return true;
      }
    } else {
      return false;
    }
    return false;
  }

  if (!walk(el)) {
    range.selectNodeContents(el);
    range.collapse(false);
  }
  sel.removeAllRanges();
  sel.addRange(range);
}

function getDOMText(el: HTMLElement): string {
  let text = "";

  function appendNode(node: Node): void {
    const token = getImageToken(node);
    if (token) {
      text += token;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? "";
      return;
    }
    if (node.nodeName === "BR") {
      text += "\n";
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const shouldBreak = LINE_BREAK_ELEMENT_NAMES.has(node.nodeName);
      if (shouldBreak && text && !text.endsWith("\n")) {
        text += "\n";
      }
      for (const child of Array.from(node.childNodes)) {
        appendNode(child);
      }
      if (shouldBreak && !text.endsWith("\n")) {
        text += "\n";
      }
    }
  }

  for (const node of Array.from(el.childNodes)) {
    appendNode(node);
  }

  return text;
}

function hasCustomEmojiToken(text: string, customEmojiByName: Map<string, string>): boolean {
  for (const match of text.matchAll(CUSTOM_EMOJI_TOKEN_RE)) {
    const name = match[1].toLowerCase();
    if (customEmojiByName.has(name)) return true;
  }
  return false;
}

function hasUnrenderedCustomEmojiToken(root: HTMLElement, customEmojiByName: Map<string, string>): boolean {
  function walk(node: Node): boolean {
    if (getImageToken(node)) return false;
    if (node.nodeType === Node.TEXT_NODE) {
      return hasCustomEmojiToken(node.textContent ?? "", customEmojiByName);
    }
    for (const child of Array.from(node.childNodes)) {
      if (walk(child)) return true;
    }
    return false;
  }

  return walk(root);
}

function hasStaleRenderedCustomEmoji(root: HTMLElement, customEmojiByName: Map<string, string>): boolean {
  for (const img of Array.from(root.querySelectorAll<HTMLImageElement>("img[data-emoji-token]"))) {
    const token = img.dataset.emojiToken ?? "";
    const name = token.match(CUSTOM_EMOJI_TOKEN_EXACT_RE)?.[1]?.toLowerCase();
    const imageUrl = name ? customEmojiByName.get(name) : undefined;
    if (!imageUrl) return true;

    const imageAttrs = fixedImageVariantAttrs(imageUrl, 20, [64]);
    if (img.getAttribute("src") !== imageAttrs.src) return true;
    if ((img.getAttribute("srcset") || null) !== (imageAttrs.srcSet ?? null)) return true;
    if ((img.getAttribute("sizes") || null) !== (imageAttrs.sizes ?? null)) return true;
  }

  return false;
}

function appendTextWithCustomEmojis(
  el: HTMLElement,
  text: string,
  customEmojiByName: Map<string, string>,
) {
  let lastIndex = 0;
  for (const match of text.matchAll(CUSTOM_EMOJI_TOKEN_RE)) {
    const full = match[0];
    const name = match[1].toLowerCase();
    const start = match.index ?? 0;
    const end = start + full.length;
    const imageUrl = customEmojiByName.get(name);
    if (!imageUrl) continue;

    if (start > lastIndex) {
      el.appendChild(document.createTextNode(text.slice(lastIndex, start)));
    }

    const img = document.createElement("img");
    const imageAttrs = fixedImageVariantAttrs(imageUrl, 20, [64]);
    img.src = imageAttrs.src;
    if (imageAttrs.srcSet) img.srcset = imageAttrs.srcSet;
    if (imageAttrs.sizes) img.sizes = imageAttrs.sizes;
    img.alt = full;
    img.title = full;
    img.dataset.emojiToken = full;
    img.decoding = "async";
    img.style.display = "inline-block";
    img.style.width = "20px";
    img.style.height = "20px";
    img.style.objectFit = "contain";
    img.style.verticalAlign = "text-bottom";
    img.style.margin = "0 1px";
    img.contentEditable = "false";
    el.appendChild(img);

    lastIndex = end;
  }

  if (lastIndex < text.length) {
    el.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function setDOMContent(el: HTMLElement, text: string, customEmojiByName: Map<string, string>) {
  el.innerHTML = "";
  if (!text) return;
  const parts = text.split("\n");
  for (let i = 0; i < parts.length; i++) {
    if (i > 0) el.appendChild(document.createElement("br"));
    if (!parts[i]) continue;
    appendTextWithCustomEmojis(el, parts[i], customEmojiByName);
  }
}

export default function MentionAutocomplete({
  value,
  onChange,
  onSubmit,
  users,
  roles = [],
  rooms = [],
  emojis = [],
  placeholder,
  ariaLabel,
  disabled,
  sending,
  canSubmit,
  leadingControl,
}: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionStart, setMentionStart] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [sendBtnHovered, setSendBtnHovered] = useState(false);
  const [mentionType, setMentionType] = useState<"user" | "channel" | "emoji">("user");
  const justInsertedRef = useRef(false);
  const customEmojiByName = useMemo(
    () => new Map(emojis.map((emoji) => [emoji.name.toLowerCase(), emoji.imageUrl])),
    [emojis],
  );
  const customEmojiNames = useMemo(
    () => new Set(emojis.map((emoji) => emoji.name.toLowerCase())),
    [emojis],
  );
  const submitEnabled = canSubmit ?? !!value.trim();

  const suggestions: MentionSuggestion[] = useMemo(() => {
    const q = mentionQuery.toLowerCase();
    if (mentionType === "emoji") {
      const custom = emojis
        .filter((emoji) => emoji.name.toLowerCase().startsWith(q))
        .map((emoji) => ({
          type: "emoji" as const,
          id: `custom-${emoji.id}`,
          label: `:${emoji.name}:`,
          shortcode: emoji.name,
          isCustomEmoji: true,
          imageUrl: emoji.imageUrl,
        }));

      const customNames = new Set(custom.map((item) => item.shortcode ?? ""));
      const unicode = getEmojiShortcodeSuggestions(q, 40)
        .filter((item) => !customNames.has(item.shortcode))
        .map((item) => ({
          type: "emoji" as const,
          id: `unicode-${item.shortcode}`,
          label: `:${item.shortcode}:`,
          shortcode: item.shortcode,
          emoji: item.emoji,
          isCustomEmoji: false,
        }));

      return [...custom, ...unicode];
    }

    if (mentionType === "channel") {
      return rooms
        .filter((r) => r.type !== "dm" && r.name.toLowerCase().startsWith(q))
        .map((r) => ({ type: "channel" as const, id: r.id, label: r.name, roomType: r.type as "text" | "voice" }));
    }
    const userItems: MentionSuggestion[] = users
      .filter((u) => u.username.toLowerCase().startsWith(q))
      .map((u) => {
        const display = getUserDisplayRole(u);
        return { type: "user", id: u.id, label: u.username, color: display.color, icon: display.icon, user: u };
      });
    const roleItems: MentionSuggestion[] = roles
      .filter((r) => r.mentionable && r.name.toLowerCase().startsWith(q))
      .map((r) => ({ type: "role", id: r.id, label: r.name, color: r.color || undefined, icon: r.icon || undefined }));
    return [...userItems, ...roleItems];
  }, [users, roles, rooms, emojis, mentionQuery, mentionType]);

  const checkForMention = useCallback(() => {
    if (justInsertedRef.current) {
      justInsertedRef.current = false;
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    const cursorPos = getCursorOffset(el);
    const textBefore = value.slice(0, cursorPos);
    // Check for #channel first, then @mention
    const channelMatch = textBefore.match(/(?:^|\s)#([\w-]*)$/);
    if (channelMatch) {
      const query = channelMatch[1];
      const hashIndex = textBefore.lastIndexOf("#" + query);
      setMentionQuery(query);
      setMentionStart(hashIndex);
      setMentionType("channel");
      setShowDropdown(true);
      setSelectedIndex(0);
      return;
    }
    const emojiMatch = textBefore.match(/(?:^|\s):([a-z0-9_+-]*)$/);
    if (emojiMatch) {
      const query = emojiMatch[1];
      const colonIndex = textBefore.lastIndexOf(":" + query);
      setMentionQuery(query);
      setMentionStart(colonIndex);
      setMentionType("emoji");
      setShowDropdown(true);
      setSelectedIndex(0);
      return;
    }
    const match = textBefore.match(/(?:^|\s)@(\w*)$/);
    if (match) {
      const query = match[1];
      const atIndex = textBefore.lastIndexOf("@" + query);
      setMentionQuery(query);
      setMentionStart(atIndex);
      setMentionType("user");
      setShowDropdown(true);
      setSelectedIndex(0);
    } else {
      setShowDropdown(false);
    }
  }, [value]);

  useEffect(() => {
    checkForMention();
  }, [value, checkForMention]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const domText = getDOMText(el).replace(/\n$/, "");
    if (
      domText !== value ||
      hasUnrenderedCustomEmojiToken(el, customEmojiByName) ||
      hasStaleRenderedCustomEmoji(el, customEmojiByName)
    ) {
      const hadFocus = document.activeElement === el;
      setDOMContent(el, value, customEmojiByName);
      if (hadFocus) {
        setCursorOffset(el, value.length);
      }
    }
  }, [customEmojiByName, value]);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxHeight =
      (window.visualViewport?.height ?? window.innerHeight) * 0.3;
    if (el.scrollHeight > maxHeight) {
      el.style.height = maxHeight + "px";
      el.style.overflowY = "auto";
    } else {
      el.style.height = el.scrollHeight + "px";
      el.style.overflowY = "hidden";
    }
  }, [value]);

  const syncFromDOM = useCallback(() => {
    const el = editorRef.current;
    if (!el || composingRef.current) return;
    let text = getDOMText(el).replace(/\n$/, "");
    let cursor = getCursorOffset(el);
    let shouldRewriteDOM = false;

    const replacement = replaceEmojiShortcodeNearCursor(text, cursor, customEmojiNames);
    if (replacement.replaced) {
      text = replacement.text;
      cursor = replacement.cursor;
      shouldRewriteDOM = true;
    }

    if (text.length > 2000) {
      text = text.slice(0, 2000);
      cursor = Math.min(cursor, 2000);
      shouldRewriteDOM = true;
    }

    if (
      hasUnrenderedCustomEmojiToken(el, customEmojiByName) ||
      hasStaleRenderedCustomEmoji(el, customEmojiByName)
    ) {
      shouldRewriteDOM = true;
    }

    if (shouldRewriteDOM) {
      setDOMContent(el, text, customEmojiByName);
      setCursorOffset(el, cursor);
    }

    if (!text && el.innerHTML !== "") {
      el.innerHTML = "";
    }
    onChange(text);
  }, [customEmojiByName, customEmojiNames, onChange]);

  const insertMention = (suggestion: MentionSuggestion) => {
    if (mentionStart < 0) return;
    const before = value.slice(0, mentionStart);
    const el = editorRef.current;
    const cursorPos = el ? getCursorOffset(el) : value.length;
    const after = value.slice(cursorPos);
    let inserted = "";
    if (suggestion.type === "channel") {
      inserted = `#${suggestion.label}`;
    } else if (suggestion.type === "emoji") {
      inserted = suggestion.isCustomEmoji
        ? `:${suggestion.shortcode}:`
        : (suggestion.emoji ?? "");
    } else {
      inserted = `@${suggestion.label}`;
    }
    const newValue = before + inserted + " " + after;
    justInsertedRef.current = true;
    onChange(newValue);
    setShowDropdown(false);
    const newCursorPos = before.length + inserted.length + 1;
    requestAnimationFrame(() => {
      const el = editorRef.current;
      if (!el) return;
      setDOMContent(el, newValue, customEmojiByName);
      setCursorOffset(el, newCursorPos);
      el.focus();
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (showDropdown && suggestions.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setSelectedIndex((i) => (i + 1) % suggestions.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setSelectedIndex((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
      if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); insertMention(suggestions[selectedIndex]); return; }
      if (e.key === "Escape") { e.preventDefault(); setShowDropdown(false); return; }
    }

    // Treat rendered custom emojis as atomic tokens for backspace deletion.
    if (e.key === "Backspace" && !e.altKey && !e.ctrlKey && !e.metaKey) {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (el && sel && sel.isCollapsed) {
        const cursorPos = getCursorOffset(el);
        if (cursorPos > 0) {
          const textBefore = value.slice(0, cursorPos);
          const tokenMatch = textBefore.match(/:([a-z0-9_]{2,32}):$/);
          if (tokenMatch && customEmojiByName.has(tokenMatch[1].toLowerCase())) {
            e.preventDefault();
            const tokenLength = tokenMatch[0].length;
            const tokenStart = cursorPos - tokenLength;
            const nextValue = value.slice(0, tokenStart) + value.slice(cursorPos);
            onChange(nextValue);
            requestAnimationFrame(() => {
              const editor = editorRef.current;
              if (!editor) return;
              setDOMContent(editor, nextValue, customEmojiByName);
              setCursorOffset(editor, tokenStart);
            });
            return;
          }
        }
      }
    }

    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSubmit(); }
    if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); document.execCommand("insertLineBreak"); }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    const el = editorRef.current;
    const cursorPos = el ? getCursorOffset(el) : value.length;
    const nextValue = value.slice(0, cursorPos) + text + value.slice(cursorPos);
    const nextCursor = cursorPos + text.length;

    onChange(nextValue);
    requestAnimationFrame(() => {
      const editor = editorRef.current;
      if (!editor) return;
      setDOMContent(editor, nextValue, customEmojiByName);
      setCursorOffset(editor, nextCursor);
    });
  };

  return (
    <div style={styles.outer}>
      {showDropdown && suggestions.length > 0 && (
        <div style={styles.dropdown}>
          {suggestions.slice(0, 8).map((s, i) => (
            <div
              key={`${s.type}-${s.id}`}
              style={{
                ...styles.dropdownItem,
                background: i === selectedIndex ? "var(--bg-tertiary)" : "transparent",
              }}
              onMouseDown={(e) => { e.preventDefault(); insertMention(s); }}
              onMouseEnter={() => setSelectedIndex(i)}
            >
              {s.type === "channel" ? (
                <span style={styles.channelIcon}>
                  {s.roomType === "voice"
                    ? <SpeakerWaveIcon style={{ width: 18, height: 18 }} />
                    : <HashtagIcon style={{ width: 18, height: 18 }} />}
                </span>
              ) : s.type === "emoji" ? (
                s.isCustomEmoji ? (
                  <img
                    {...fixedImageVariantAttrs(s.imageUrl ?? "", 24, [64])}
                    alt={s.label}
                    style={styles.customEmojiIcon}
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <span style={styles.emojiIcon}>{s.emoji}</span>
                )
              ) : s.user ? (
                <Avatar user={s.user} size={24} decorative />
              ) : (
                <span style={{ ...styles.roleDot, background: s.color || "var(--text-muted)" }} />
              )}
              <span style={{ ...styles.dropdownUsername, ...(s.color ? { color: s.color } : {}) }}>
                {s.icon && (
                  <RoleIcon
                    icon={s.icon}
                    emojis={emojis}
                    size={14}
                    style={styles.leadingRoleIcon}
                  />
                )}
                {s.type === "role" ? `@${s.label}` : s.label}
              </span>
            </div>
          ))}
        </div>
      )}
      <div
        style={{
          ...styles.inputContainer,
          borderColor: focused ? "var(--accent)" : "transparent",
          boxShadow: focused ? "0 0 0 3px var(--focus-ring)" : "var(--control-inset-shadow)",
        }}
        onClick={() => editorRef.current?.focus()}
      >
        {leadingControl}
        <div
          className="no-inner-focus-ring"
          ref={editorRef}
          contentEditable={!disabled}
          role="textbox"
          aria-label={ariaLabel ?? placeholder ?? "Message"}
          aria-multiline="true"
          data-placeholder={placeholder}
          onInput={syncFromDOM}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onCompositionStart={() => { composingRef.current = true; }}
          onCompositionEnd={() => { composingRef.current = false; syncFromDOM(); }}
          style={styles.editor}
        />
        <button
          type="submit"
          disabled={!submitEnabled || sending}
          aria-label="Send message"
          style={{
            ...styles.sendBtn,
            filter: sendBtnHovered && submitEnabled ? "brightness(0.8)" : "none",
            opacity: !submitEnabled || sending ? 0.7 : 1,
            transition: "filter 0.15s ease, opacity 0.15s ease",
          }}
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setSendBtnHovered(true)}
          onMouseLeave={() => setSendBtnHovered(false)}
        >
          <PaperAirplaneIcon style={{ width: 18, height: 18 }} />
        </button>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  outer: { position: "relative", flex: 1, minWidth: 0 },
  inputContainer: { display: "flex", alignItems: "center", background: "var(--surface-1)", border: "1px solid transparent", borderRadius: "var(--radius-md)", padding: "0 4px 0 0", cursor: "text", boxShadow: "var(--control-inset-shadow)", transition: "border-color 0.18s ease, box-shadow 0.18s ease" },
  editor: { flex: 1, minWidth: 0, padding: "11px 14px", fontSize: 15, overflowY: "hidden", lineHeight: 1.45, boxSizing: "border-box", background: "transparent", border: "none", color: "inherit", outline: "none", fontFamily: "inherit", whiteSpace: "pre-wrap", wordBreak: "break-word", WebkitUserModify: "read-write-plaintext-only" } as React.CSSProperties,
  sendBtn: { background: "var(--accent)", color: "white", padding: "8px", fontWeight: 600, fontSize: 14, flexShrink: 0, borderRadius: "var(--radius-sm)", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" },
  dropdown: { position: "absolute", bottom: "100%", left: 0, right: 0, background: "var(--surface-overlay)", border: "1px solid var(--border-strong)", borderRadius: "var(--radius-md)", marginBottom: 4, padding: "4px 0", maxHeight: 240, overflowY: "auto", zIndex: 50, boxShadow: "var(--shadow-2)" },
  dropdownItem: { display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", cursor: "pointer", color: "var(--text-normal)" },
  dropdownUsername: { display: "inline-flex", alignItems: "center", fontSize: 14, fontWeight: 550 },
  leadingRoleIcon: { marginRight: 4 },
  roleDot: { width: 24, height: 24, borderRadius: "50%", flexShrink: 0 },
  channelIcon: { width: 24, height: 24, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", flexShrink: 0 },
  emojiIcon: { width: 24, height: 24, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "var(--font-size-lg)", flexShrink: 0 },
  customEmojiIcon: { width: 24, height: 24, objectFit: "contain", flexShrink: 0 },
};
