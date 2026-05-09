import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import type { Message, Room, User, Conversation } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import {
  DocumentIcon,
  HashtagIcon,
  PhotoIcon,
  PlusCircleIcon,
  UserPlusIcon,
  UsersIcon,
  VideoCameraIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { useServerStore } from "../../stores/serverStore";
import { useUIStore } from "../../stores/uiStore";
import { useRoomMessages } from "../../hooks/useRoomMessages";
import AddMembersModal from "../shared/AddMembersModal";
import MentionAutocomplete from "./MentionAutocomplete";
import Avatar from "../shared/Avatar";
import UserPopover from "../shared/UserPopover";
import MessageItem, { preloadMessageContent } from "./MessageItem";
import DeleteMessageModal from "./DeleteMessageModal";
import RoomHeader from "../shared/RoomHeader";
import { logError } from "../../utils/logger";

preloadMessageContent();

const MAX_PENDING_ATTACHMENTS = 5;

interface Props {
  room: Room;
  api: ScopedApi;
  currentUserId: string;
  dmRecipient?: User;
  onSendMessage?: (user: User) => void;
  onChannelClick?: (roomId: string) => void;
  conversation?: Conversation;
  onMembersUpdated?: (conv: Conversation) => void;
}

export default function TextRoomView({ room, api, currentUserId, dmRecipient, onSendMessage, onChannelClick, conversation, onMembersUpdated }: Props) {
  const [showAddMembers, setShowAddMembers] = useState(false);
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const users = useServerStore((s) => s.users);
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ message: Message; sender?: User } | null>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const messageStackRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const roles = useServerStore((s) => s.roles);
  const emojis = useServerStore((s) => s.emojis);
  const rooms = useServerStore((s) => s.rooms);
  const permissions = useServerStore((s) => s.permissions);
  const isMobile = useUIStore((s) => s.isMobile);
  const membersWide = useUIStore((s) => s.membersWide);
  const lastReadMsgId = useServerStore((s) => s.getLastReadMsgId(room.id));
  const markRead = useServerStore((s) => s.markRead);
  const usersById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users]);
  const {
    messages, setMessages, initialLoading, hasMore, sending, shouldScroll, lastReadRef,
    loadOlder, send, handleToggleReaction,
  } = useRoomMessages({ roomId: room.id, api, lastReadMsgId, onMarkRead: markRead });
  const effectiveDmRecipient =
    dmRecipient ??
    (room.type === "dm" && conversation
      ? conversation.members.find((m) => m.id !== currentUserId) ?? conversation.members[0]
      : undefined);
  const composerFrameStyle = useMemo<React.CSSProperties>(() => {
    if (isMobile) {
      return { left: 0, right: 0 };
    }
    return {
      left: "calc(var(--server-rail-width) + var(--left-sidebar-width))",
      right: membersWide ? "calc(var(--right-sidebar-width) + var(--space-3))" : 0,
    };
  }, [isMobile, membersWide]);

  const addAttachments = useCallback((files: FileList | File[]) => {
    const nextFiles = Array.from(files).filter((file) => file.size > 0);
    if (nextFiles.length === 0) return;
    setAttachments((prev) => [...prev, ...nextFiles].slice(0, MAX_PENDING_ATTACHMENTS));
  }, []);

  const removeAttachment = useCallback((index: number) => {
    setAttachments((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleDeleteMessage = useCallback(async (messageId: string) => {
    try {
      await api.deleteMessage(room.id, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (e) {
      logError("TextRoom.deleteMessage", e);
    }
  }, [room.id, setMessages, api]);

  const handleRequestDelete = useCallback((messageId: string, event: React.MouseEvent) => {
    if (event.shiftKey) {
      handleDeleteMessage(messageId);
      return;
    }
    const message = messages.find((m) => m.id === messageId);
    if (!message) return;
    const sender = users.find((u) => u.id === message.userId);
    setPendingDelete({ message, sender });
  }, [messages, users, handleDeleteMessage]);

  const scrollToBottom = useCallback(() => {
    const el = messagesRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  const scheduleScrollToBottom = useCallback(() => {
    if (!shouldScroll.current) return undefined;
    const frame = window.requestAnimationFrame(scrollToBottom);
    return () => window.cancelAnimationFrame(frame);
  }, [scrollToBottom, shouldScroll]);

  useEffect(() => {
    if (shouldScroll.current) {
      scrollToBottom();
    }
  }, [messages, scrollToBottom, shouldScroll]);

  useEffect(() => {
    const stack = messageStackRef.current;
    if (!stack || typeof ResizeObserver === "undefined") return;

    let cancelScroll: (() => void) | undefined;
    const observer = new ResizeObserver(() => {
      cancelScroll?.();
      cancelScroll = scheduleScrollToBottom();
    });

    observer.observe(stack);
    cancelScroll = scheduleScrollToBottom();

    return () => {
      cancelScroll?.();
      observer.disconnect();
    };
  }, [scheduleScrollToBottom]);

  useEffect(() => scheduleScrollToBottom(), [attachments.length, scheduleScrollToBottom]);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => {
      if (shouldScroll.current) scrollToBottom();
    };
    vv.addEventListener("resize", onResize);
    return () => vv.removeEventListener("resize", onResize);
  }, [scrollToBottom, shouldScroll]);

  useEffect(() => {
    const hasFiles = (event: DragEvent) =>
      Array.from(event.dataTransfer?.types ?? []).includes("Files");

    const handleDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
      setIsDraggingFiles(true);
    };
    const handleDragLeave = (event: DragEvent) => {
      if (event.clientX <= 0 || event.clientY <= 0 || event.clientX >= window.innerWidth || event.clientY >= window.innerHeight) {
        setIsDraggingFiles(false);
      }
    };
    const handleDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setIsDraggingFiles(false);
      if (event.dataTransfer?.files) addAttachments(event.dataTransfer.files);
    };

    window.addEventListener("dragover", handleDragOver);
    window.addEventListener("dragleave", handleDragLeave);
    window.addEventListener("drop", handleDrop);
    return () => {
      window.removeEventListener("dragover", handleDragOver);
      window.removeEventListener("dragleave", handleDragLeave);
      window.removeEventListener("drop", handleDrop);
    };
  }, [addAttachments]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const sent = await send(input, attachments);
    if (sent) {
      setInput("");
      setAttachments([]);
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    shouldScroll.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
  };

  const handleUsernameClick = useCallback((e: React.MouseEvent, user: User) => {
    setPopover({ user, x: e.clientX, y: e.clientY });
  }, []);

  return (
    <div style={styles.container}>
      <RoomHeader showMembersToggle>
        {room.type === "dm" && conversation && conversation.members.length > 2 ? (
          <>
            <UsersIcon style={{ width: 24, height: 24, color: "var(--text-secondary)" }} />
            <h2 style={styles.title}>
              {conversation.members
                .filter((m) => m.id !== currentUserId)
                .map((m) => m.username)
                .join(", ")}
            </h2>
          </>
        ) : effectiveDmRecipient ? (
          <>
            <Avatar user={effectiveDmRecipient} size={24} decorative />
            <h2 style={styles.title}>{effectiveDmRecipient.username}</h2>
          </>
        ) : (
          <>
            <span style={styles.icon}>
              <HashtagIcon style={{ width: 18, height: 18 }} />
            </span>
            <h2 style={styles.title}>{room.name}</h2>
          </>
        )}
        {room.type === "dm" && conversation && (
          <button onClick={() => setShowAddMembers(true)} style={styles.addMembersBtn} aria-label="Add members">
            <UserPlusIcon style={{ width: 20, height: 20 }} />
          </button>
        )}
      </RoomHeader>
      {showAddMembers && conversation && (
        <AddMembersModal
          conversationRoomId={conversation.room.id}
          existingMemberIds={conversation.members.map((m) => m.id)}
          currentUserId={currentUserId}
          api={api}
          onMembersAdded={(updated) => onMembersUpdated?.(updated)}
          onClose={() => setShowAddMembers(false)}
        />
      )}
      <div
        ref={messagesRef}
        style={{
          ...styles.messages,
          paddingBottom: attachments.length > 0 ? "calc(96px + var(--space-6))" : "calc(42px + var(--space-6))",
        }}
        onScroll={handleScroll}
      >
        <div ref={messageStackRef} style={styles.messageStack}>
          <div style={styles.spacer} />
          {hasMore && messages.length > 0 && (
            <button onClick={loadOlder} style={styles.loadMore}>
              Load older messages
            </button>
          )}
          {messages.map((msg, i) => {
            const showSeparator =
              lastReadRef.current &&
              msg.id !== lastReadRef.current &&
              i > 0 &&
              messages[i - 1].id === lastReadRef.current &&
              lastReadRef.current !== messages[messages.length - 1].id;

            return (
              <MessageItem
                key={msg.id}
                msg={msg}
                sender={usersById.get(msg.userId)}
                currentUserId={currentUserId}
                showUnreadSeparator={!!showSeparator}
                users={users}
                roles={roles}
                emojis={emojis}
                rooms={rooms}
                canManageMessages={permissions.manageMessages}
                onToggleReaction={handleToggleReaction}
                onUsernameClick={handleUsernameClick}
                onDeleteMessage={handleRequestDelete}
                onSendMessage={onSendMessage}
                onChannelClick={onChannelClick}
              />
            );
          })}
          {!initialLoading && messages.length === 0 && (
            <div style={styles.emptyState}>
              <p style={styles.emptyText}>No messages yet. Start the conversation.</p>
            </div>
          )}
          {popover && (
            <UserPopover
              user={popover.user}
              x={popover.x}
              y={popover.y}
              onClose={() => setPopover(null)}
              currentUserId={currentUserId}
              onSendMessage={onSendMessage}
            />
          )}
          <div />
        </div>
      </div>
      {pendingDelete && (
        <DeleteMessageModal
          message={pendingDelete.message}
          sender={pendingDelete.sender}
          onConfirm={() => {
            handleDeleteMessage(pendingDelete.message.id);
            setPendingDelete(null);
          }}
          onClose={() => setPendingDelete(null)}
        />
      )}
      <form onSubmit={handleSend} style={{ ...styles.inputBar, ...composerFrameStyle }}>
        {attachments.length > 0 && (
          <div style={styles.pendingAttachments}>
            {attachments.map((file, index) => (
              <PendingAttachmentPreview
                key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                file={file}
                onRemove={() => removeAttachment(index)}
              />
            ))}
          </div>
        )}
        <div style={styles.inputRow}>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            hidden
            onChange={(event) => {
              if (event.currentTarget.files) addAttachments(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
          <MentionAutocomplete
            value={input}
            onChange={setInput}
            onSubmit={() => {
              if (sending) return;
              void handleSend({ preventDefault: () => { } } as React.FormEvent);
            }}
            users={users}
            roles={roles}
            rooms={rooms}
            emojis={emojis}
            placeholder={
              room.type === "dm"
                ? conversation && conversation.members.length > 2
                  ? "Message group"
                  : effectiveDmRecipient
                    ? `Message @${effectiveDmRecipient.username}`
                    : "Message"
                : `Message #${room.name}`
            }
            ariaLabel={
              room.type === "dm"
                ? conversation && conversation.members.length > 2
                  ? "Message group"
                  : effectiveDmRecipient
                    ? `Message ${effectiveDmRecipient.username}`
                    : "Message"
                : `Message ${room.name}`
            }
            disabled={sending}
            sending={sending}
            canSubmit={input.trim().length > 0 || attachments.length > 0}
            leadingControl={
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={(event) => {
                  event.stopPropagation();
                  fileInputRef.current?.click();
                }}
                disabled={sending || attachments.length >= MAX_PENDING_ATTACHMENTS}
                aria-label="Attach file"
                style={{
                  ...styles.attachButton,
                  opacity: sending || attachments.length >= MAX_PENDING_ATTACHMENTS ? 0.6 : 1,
                }}
              >
                <PlusCircleIcon style={{ width: 20, height: 20 }} />
              </button>
            }
          />
        </div>
      </form>
      {isDraggingFiles && (
        <div style={styles.dropOverlay}>
          <div style={styles.dropTarget}>Attach files</div>
        </div>
      )}
    </div>
  );
}

function PendingAttachmentPreview({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const kind = file.type.startsWith("image/")
    ? "image"
    : file.type.startsWith("video/")
      ? "video"
      : "file";

  useEffect(() => {
    if (kind === "file") return;
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, kind]);

  return (
    <div style={styles.pendingAttachment}>
      <div style={styles.pendingThumb}>
        {kind === "image" && objectUrl ? (
          <img src={objectUrl} alt="" style={styles.pendingMedia} />
        ) : kind === "video" && objectUrl ? (
          <video src={objectUrl} style={styles.pendingMedia} muted playsInline />
        ) : kind === "image" ? (
          <PhotoIcon style={styles.pendingIcon} />
        ) : kind === "video" ? (
          <VideoCameraIcon style={styles.pendingIcon} />
        ) : (
          <DocumentIcon style={styles.pendingIcon} />
        )}
      </div>
      <div style={styles.pendingInfo}>
        <span style={styles.pendingName}>{file.name || "attachment"}</span>
        <span style={styles.pendingSize}>{formatPendingFileSize(file.size)}</span>
      </div>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`} style={styles.removeAttachment}>
        <XMarkIcon style={{ width: 16, height: 16 }} />
      </button>
    </div>
  );
}

function formatPendingFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  const precision = value >= 10 || unitIndex === 0 || Number.isInteger(value) ? 0 : 1;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
}

const styles: Record<string, React.CSSProperties> = {
  container: { position: "absolute", inset: 0, display: "grid", gridTemplateRows: "auto minmax(0, 1fr) auto", minHeight: 0, overflow: "hidden", background: "var(--surface-0)" },
  icon: { color: "var(--text-muted)", display: "inline-flex", alignItems: "center", justifyContent: "center" },
  title: { fontSize: "var(--font-size-lg)", fontWeight: 650, color: "var(--text-strong)" },
  addMembersBtn: { marginLeft: "auto", background: "none", border: "none", padding: "var(--space-1)", cursor: "pointer", color: "var(--text-secondary)", display: "flex", alignItems: "center" },
  messages: { flex: 1, minHeight: 0, overflow: "auto", padding: "var(--space-3) var(--space-3) var(--space-1)" },
  messageStack: { minHeight: "100%", display: "flex", flexDirection: "column", gap: "var(--space-3)" },
  spacer: { flex: 1 },
  loadMore: { alignSelf: "center", background: "var(--surface-2)", color: "var(--text-muted)", border: "1px solid var(--border)", padding: "6px 14px", borderRadius: "var(--radius-sm)", cursor: "pointer", fontSize: "var(--font-size-xs)", fontWeight: 600 },
  inputBar: { position: "fixed", bottom: 0, zIndex: 2, flexShrink: 0, padding: "var(--space-1) var(--space-3) var(--space-3)", background: "var(--surface-0)" },
  inputRow: { display: "flex", alignItems: "stretch" },
  attachButton: { width: 42, minHeight: 42, height: "auto", padding: 0, boxSizing: "border-box", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-muted)", background: "transparent", border: "none", borderRadius: "var(--radius-md)", cursor: "pointer" },
  pendingAttachments: { display: "flex", gap: "var(--space-2)", overflowX: "auto", padding: "var(--space-3) 0 var(--space-2) calc(42px + var(--space-2))" },
  pendingAttachment: { position: "relative", display: "flex", alignItems: "center", gap: "var(--space-2)", width: 220, flexShrink: 0, padding: "var(--space-2)", border: "1px solid var(--border)", borderRadius: "var(--radius-sm)", background: "var(--surface-1)" },
  pendingThumb: { width: 44, height: 44, borderRadius: "var(--radius-sm)", overflow: "hidden", background: "var(--surface-2)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  pendingMedia: { width: "100%", height: "100%", objectFit: "cover" },
  pendingIcon: { width: 22, height: 22, color: "var(--text-muted)" },
  pendingInfo: { minWidth: 0, display: "flex", flexDirection: "column" },
  pendingName: { color: "var(--text-normal)", fontSize: "var(--font-size-sm)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  pendingSize: { color: "var(--text-muted)", fontSize: "var(--font-size-xs)" },
  removeAttachment: { position: "absolute", top: -7, right: -7, width: 22, height: 22, padding: 0, boxSizing: "border-box", lineHeight: 0, zIndex: 1, borderRadius: "50%", border: "1px solid var(--border-strong)", background: "var(--surface-overlay)", color: "var(--text-muted)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" },
  dropOverlay: { position: "absolute", inset: 12, zIndex: 20, border: "2px dashed var(--accent)", borderRadius: "var(--radius-lg)", background: "var(--state-selected)", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none" },
  dropTarget: { padding: "var(--space-2) var(--space-4)", borderRadius: "var(--radius-sm)", background: "var(--surface-overlay)", color: "var(--text-strong)", fontSize: "var(--font-size-sm)", fontWeight: 700, boxShadow: "var(--shadow-1)" },
  emptyState: { display: "flex", alignItems: "center", justifyContent: "center" },
  emptyText: { color: "var(--text-muted)", fontSize: "var(--font-size-md)" },
};
