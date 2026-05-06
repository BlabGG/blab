import { useState } from "react";
import { Cog6ToothIcon } from "@heroicons/react/24/outline";
import type { Participant as LKParticipant } from "livekit-client";
import type { Room, Participant, User } from "../../types";
import RoomItem from "./RoomItem";
import VoiceChannelParticipants from "../voice/VoiceChannelParticipants";

interface Props {
  title: string;
  section: string;
  rooms: Room[];
  currentRoomId: string | null;
  voiceRoom: Room | null;
  voiceParticipants: Map<string, Participant[]>;
  lkParticipants: LKParticipant[];
  localIdentity: string | undefined;
  speakingSet: Set<string>;
  usersByName: Map<string, User>;
  dropTarget: { section: string; index: number } | null;
  dragSection: React.RefObject<string | null>;
  dragIndex: React.RefObject<number>;
  onSelectRoom: (room: Room) => void;
  onOpenSettings?: (room: Room) => void;
  onCategorySettings?: () => void;
  onDragStart: (section: string, index: number, roomId: string) => void;
  onDragEnd: () => void;
  onDragOver: (e: React.DragEvent, section: string, index: number) => void;
  onDrop: (e: React.DragEvent, section: string, index: number) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onCategoryDragStart?: (categoryId: string) => void;
  onCategoryDragEnd?: () => void;
  onParticipantClick: (e: React.MouseEvent, participant: Participant, room: Room) => void;
  hasUnread: (roomId: string) => boolean;
  getMentionCount: (roomId: string) => number;
  categoryDraggable?: boolean;
}

function liveKitParticipantSnapshot(participant: LKParticipant): Participant | null {
  const identity = participant.identity.trim();
  if (!identity) return null;
  return { identity, sid: participant.sid || identity };
}

function mergeVoiceParticipants(
  storedParticipants: Participant[],
  liveKitParticipants: Participant[],
): Participant[] {
  const byIdentity = new Map<string, Participant>();

  for (const participant of storedParticipants) {
    const identity = participant.identity.trim();
    if (!identity) continue;
    byIdentity.set(identity, { ...participant, identity });
  }

  for (const participant of liveKitParticipants) {
    const existing = byIdentity.get(participant.identity);
    byIdentity.set(participant.identity, { ...existing, ...participant });
  }

  return Array.from(byIdentity.values());
}

export default function VoiceAwareRoomSection({
  title,
  section,
  rooms,
  currentRoomId,
  voiceRoom,
  voiceParticipants,
  lkParticipants,
  localIdentity,
  speakingSet,
  usersByName,
  dropTarget,
  dragSection,
  dragIndex,
  onSelectRoom,
  onOpenSettings,
  onCategorySettings,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop,
  onDragLeave,
  onCategoryDragStart,
  onCategoryDragEnd,
  onParticipantClick,
  hasUnread,
  getMentionCount,
  categoryDraggable,
}: Props) {
  const [headerHovered, setHeaderHovered] = useState(false);

  return (
    <>
      <div
        style={{ ...styles.headerRow, cursor: categoryDraggable ? "grab" : "default" }}
        data-category-id={section}
        draggable={categoryDraggable}
        onDragStart={() => onCategoryDragStart?.(section)}
        onDragEnd={() => onCategoryDragEnd?.()}
        onMouseEnter={() => setHeaderHovered(true)}
        onMouseLeave={() => setHeaderHovered(false)}
      >
        <h2 style={styles.header}>{title}</h2>
        {onCategorySettings && headerHovered && (
          <button
            onClick={onCategorySettings}
            style={styles.gearBtn}
            aria-label={`${title} settings`}
          >
            <Cog6ToothIcon style={{ width: 16, height: 16 }} />
          </button>
        )}
      </div>
      <div onDragLeave={onDragLeave}>
        {rooms.map((room, index) => {
          const isSameSectionDrag = dragSection.current === section;
          const showBefore =
            dropTarget?.section === section &&
            dropTarget.index === index &&
            (!isSameSectionDrag ||
              (dragIndex.current !== index && dragIndex.current !== index - 1));
          const showAfter =
            index === rooms.length - 1 &&
            dropTarget?.section === section &&
            dropTarget.index === rooms.length &&
            (!isSameSectionDrag || dragIndex.current !== rooms.length - 1);

          const isVoiceRoom = room.type === "voice";

          const storedParticipants = (voiceParticipants.get(room.id) ?? []).filter((p) => {
            const identity = p.identity.trim();
            if (!identity) return false;
            return !voiceRoom || identity !== localIdentity;
          });
          const liveKitParticipants = lkParticipants
            .map(liveKitParticipantSnapshot)
            .filter((p): p is Participant => p !== null);
          const participants: Participant[] = isVoiceRoom
            ? (voiceRoom?.id === room.id
              ? mergeVoiceParticipants(voiceParticipants.get(room.id) ?? [], liveKitParticipants)
              : storedParticipants)
            : [];

          return (
            <div key={room.id} style={{ position: "relative" }}>
              {showBefore && <div style={styles.indicator} />}
              <RoomItem
                room={room}
                isActive={room.id === currentRoomId}
                hasUnread={room.type === "text" && hasUnread(room.id)}
                mentionCount={room.type === "text" ? getMentionCount(room.id) : undefined}
                onClick={() => onSelectRoom(room)}
                onSettings={onOpenSettings ? () => onOpenSettings(room) : undefined}
                onDragStart={() => onDragStart(section, index, room.id)}
                onDragEnd={onDragEnd}
                onDragOver={(e) => onDragOver(e, section, index)}
                onDrop={(e) => onDrop(e, section, index)}
              />
              {isVoiceRoom && (
                <VoiceChannelParticipants
                  participants={participants}
                  room={room}
                  isConnectedRoom={voiceRoom?.id === room.id}
                  localIdentity={localIdentity}
                  speakingSet={speakingSet}
                  usersByName={usersByName}
                  lkParticipants={lkParticipants}
                  onParticipantClick={onParticipantClick}
                />
              )}
              {showAfter && <div style={styles.indicatorBottom} />}
            </div>
          );
        })}
      </div>
      {rooms.length === 0 && (
        <div style={styles.emptyDropZone}>
          {dropTarget?.section === section && dropTarget.index === 0 && <div style={styles.indicator} />}
          <p
            style={styles.empty}
            onDragOver={(e) => onDragOver(e, section, 0)}
            onDrop={(e) => onDrop(e, section, 0)}
          >
            No channels
          </p>
        </div>
      )}
    </>
  );
}

const styles: Record<string, React.CSSProperties> = {
  headerRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    paddingRight: "var(--space-2)",
  },
  header: {
    padding: "14px 10px var(--space-2)",
    fontSize: "var(--font-size-xs)",
    textTransform: "uppercase",
    letterSpacing: "0.06em",
    color: "var(--text-muted)",
    fontWeight: 700,
    flex: 1,
  },
  gearBtn: {
    background: "transparent",
    border: "none",
    color: "var(--text-muted)",
    cursor: "pointer",
    padding: "var(--space-1)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: "var(--radius-sm)",
    flexShrink: 0,
  },
  empty: {
    padding: "var(--space-3) var(--space-2)",
    color: "var(--text-subtle)",
    fontSize: "var(--font-size-sm)",
  },
  emptyDropZone: {
    position: "relative",
  },
  indicator: {
    position: "absolute",
    top: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "var(--accent)",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 1,
  },
  indicatorBottom: {
    position: "absolute",
    bottom: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "var(--accent)",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 1,
  },
};
