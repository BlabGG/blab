import { useState } from "react";
import { useParticipants, useRoomContext } from "@livekit/components-react";
import type { Participant, Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { useVoiceStore } from "../../stores/voiceStore";
import { useServerStore } from "../../stores/serverStore";
import { useSpeakingTracker } from "../../hooks/useSpeakingTracker";
import { useTrackStatusReporter } from "../../hooks/useTrackStatusReporter";
import { useVolumeControl } from "../../hooks/useVolumeControl";
import { useRoomDragDrop } from "../../hooks/useRoomDragDrop";
import { useCategoryDragDrop } from "../../hooks/useCategoryDragDrop";
import RoomSection from "./RoomSection";
import VoiceStatusBar from "../voice/VoiceStatusBar";
import ParticipantPopover from "../voice/ParticipantPopover";
import DMItem from "./DMItem";
import type { Room } from "../../types";

interface Props {
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings?: (room: Room) => void;
  onLeaveVoice: () => void;
  onOpenCategorySettings: (cat: Category) => void;
  api: ScopedApi;
}

export default function RoomList({ currentRoomId, onSelectRoom, onOpenSettings, onLeaveVoice, onOpenCategorySettings, api }: Props) {
  const rooms = useServerStore((s) => s.rooms);
  const setRooms = useServerStore((s) => s.setRooms);
  const setCategories = useServerStore((s) => s.setCategories);
  const voiceParticipants = useServerStore((s) => s.voiceParticipants);
  const user = useServerStore((s) => s.user);
  const conversations = useServerStore((s) => s.conversations);
  const permissions = useServerStore((s) => s.permissions);
  const categories = useServerStore((s) => s.categories);
  const users = useServerStore((s) => s.users);
  const hasUnread = useServerStore((s) => s.hasUnread);
  const getMentionCount = useServerStore((s) => s.getMentionCount);

  const voiceRoom = useVoiceStore((s) => s.voiceRoom);
  const lkParticipants = useParticipants();
  const lkRoom = useRoomContext();

  const usersByName = new Map(users.map((u) => [u.username, u]));
  const { speakingSet } = useSpeakingTracker(lkRoom);
  useTrackStatusReporter(lkRoom, voiceRoom, api);
  const { volumeMap, handleVolumeChange } = useVolumeControl(lkParticipants, lkRoom, api);
  const { dropTarget, dragSection, dragIndex, handleDragStart, handleDragEnd, handleDragOver, handleDrop, handleDragLeave } = useRoomDragDrop(rooms, setRooms, api);
  const {
    dropTargetIndex: categoryDropTarget,
    handleDragStart: handleCategoryDragStart,
    handleDragOver: handleCategoryDragOver,
    handleDrop: handleCategoryDrop,
    handleDragEnd: handleCategoryDragEnd,
    handleDragLeave: handleCategoryDragLeave,
  } = useCategoryDragDrop(categories, setCategories, api, (category) => !category.isSystem || category.id !== "cat_dm");

  const [popover, setPopover] = useState<{ participant: Participant; room: Room; x: number; y: number } | null>(null);

  const handleParticipantClick = (e: React.MouseEvent, participant: Participant, room: Room) => {
    setPopover({ participant, room, x: e.clientX, y: e.clientY });
  };

  const localIdentity = lkRoom.localParticipant?.identity || undefined;

  const nonDmCategories = [...categories]
    .filter((c) => !c.isSystem || c.id !== "cat_dm")
    .sort((a, b) => a.position - b.position);

  const sectionProps = {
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
    onOpenSettings: permissions.manageChannels ? onOpenSettings : undefined,
    onDragStart: handleDragStart,
    onDragEnd: handleDragEnd,
    onDragOver: handleDragOver,
    onDrop: handleDrop,
    onDragLeave: handleDragLeave,
    onParticipantClick: handleParticipantClick,
    hasUnread,
    getMentionCount,
  };

  return (
    <div style={styles.container} onDragLeave={permissions.manageChannels ? handleCategoryDragLeave : undefined}>
      <div style={styles.list}>
        {nonDmCategories.map((cat: Category, index: number) => (
          <div
            key={cat.id}
            style={styles.categorySectionWrap}
            onDragOver={permissions.manageChannels ? (e) => handleCategoryDragOver(e, index) : undefined}
            onDrop={permissions.manageChannels ? (e) => handleCategoryDrop(e, index) : undefined}
          >
            {permissions.manageChannels && categoryDropTarget === index && <div style={styles.categoryIndicator} />}
            <RoomSection
              title={cat.name}
              section={cat.id}
              rooms={rooms.filter((r) => r.categoryId === cat.id).sort((a, b) => a.position - b.position)}
              onCategorySettings={permissions.manageChannels ? () => onOpenCategorySettings(cat) : undefined}
              onCategoryDragStart={permissions.manageChannels ? handleCategoryDragStart : undefined}
              onCategoryDragEnd={permissions.manageChannels ? handleCategoryDragEnd : undefined}
              categoryDraggable={permissions.manageChannels}
              {...sectionProps}
            />
            {permissions.manageChannels && index === nonDmCategories.length - 1 && categoryDropTarget === nonDmCategories.length && (
              <div style={styles.categoryIndicatorBottom} />
            )}
          </div>
        ))}
        {conversations.length > 0 && (
          <>
            <h3 style={dmStyles.header}>Direct Messages</h3>
            {conversations.map((conv) => (
              <DMItem
                key={conv.room.id}
                conversation={conv}
                currentUserId={user!.id}
                isActive={conv.room.id === currentRoomId}
                hasUnread={hasUnread(conv.room.id)}
                mentionCount={getMentionCount(conv.room.id)}
                onClick={() => onSelectRoom(conv.room)}
              />
            ))}
          </>
        )}
      </div>
      <VoiceStatusBar onLeave={onLeaveVoice} />
      {popover && (
        <ParticipantPopover
          participant={popover.participant}
          room={popover.room}
          x={popover.x}
          y={popover.y}
          users={users}
          volume={volumeMap.get(popover.participant.identity) ?? 100}
          onVolumeChange={handleVolumeChange}
          onClose={() => setPopover(null)}
        />
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: "flex", flexDirection: "column", height: "100%" },
  list: { flex: 1, overflow: "auto", padding: "6px var(--space-2)" },
  categorySectionWrap: { position: "relative" },
  categoryIndicator: {
    position: "absolute",
    top: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "var(--accent)",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 2,
  },
  categoryIndicatorBottom: {
    position: "absolute",
    bottom: -1,
    left: 4,
    right: 4,
    height: 2,
    background: "var(--accent)",
    borderRadius: 1,
    pointerEvents: "none",
    zIndex: 2,
  },
};

const dmStyles: Record<string, React.CSSProperties> = {
  header: { padding: "14px 10px var(--space-2)", fontSize: "var(--font-size-xs)", textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)", fontWeight: 700, marginTop: "var(--space-2)" },
};
