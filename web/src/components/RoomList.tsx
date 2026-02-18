import { useState } from "react";
import { useParticipants, useRoomContext } from "@livekit/components-react";
import type { Room, Participant, Category } from "../types";
import { useVoice } from "./VoiceContext";
import { useRooms } from "../hooks/useRooms";
import { useUsers } from "../hooks/useUsers";
import { useSpeakingTracker } from "../hooks/useSpeakingTracker";
import { useTrackStatusReporter } from "../hooks/useTrackStatusReporter";
import { useVolumeControl } from "../hooks/useVolumeControl";
import { useRoomDragDrop } from "../hooks/useRoomDragDrop";
import { useApp } from "../contexts/AppContext";
import RoomSection from "./RoomSection";
import CreateRoomForm from "./CreateRoomForm";
import VoiceStatusBar from "./VoiceStatusBar";
import ParticipantPopover from "./ParticipantPopover";
import DMItem from "./DMItem";

export default function RoomList() {
  const {
    currentRoomId, onSelectRoom, onOpenSettings, onLeaveVoice,
    hasUnread, getMentionCount, user, conversations, permissions,
    categories, onOpenCategorySettings, onOpenCreateCategory,
  } = useApp();

  const { voiceRoom } = useVoice();
  const lkParticipants = useParticipants();
  const lkRoom = useRoomContext();

  const { rooms, setRooms, voiceParticipants } = useRooms();
  const { users, usersByName } = useUsers();
  const { speakingSet } = useSpeakingTracker(lkRoom);
  useTrackStatusReporter(lkRoom, voiceRoom);
  const { volumeMap, handleVolumeChange } = useVolumeControl(lkParticipants, lkRoom);
  const { dropTarget, dragSection, dragIndex, handleDragStart, handleDragOver, handleDrop, handleDragLeave } = useRoomDragDrop(rooms, setRooms);

  const [popover, setPopover] = useState<{ participant: Participant; room: Room; x: number; y: number } | null>(null);

  const handleParticipantClick = (e: React.MouseEvent, participant: Participant, room: Room) => {
    setPopover({ participant, room, x: e.clientX, y: e.clientY });
  };

  const handleRoomCreated = (room: Room) => {
    onSelectRoom(room);
  };

  const localIdentity = lkRoom.localParticipant?.identity || undefined;

  // Non-DM categories sorted by position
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
    onDragOver: handleDragOver,
    onDrop: handleDrop,
    onDragLeave: handleDragLeave,
    onParticipantClick: handleParticipantClick,
    hasUnread,
    getMentionCount,
  };

  return (
    <div style={styles.container}>
      <div style={styles.list}>
        {nonDmCategories.map((cat: Category) => (
          <RoomSection
            key={cat.id}
            title={cat.name}
            section={cat.id}
            rooms={rooms.filter((r) => r.categoryId === cat.id).sort((a, b) => a.position - b.position)}
            onCategorySettings={permissions.manageChannels ? () => onOpenCategorySettings(cat) : undefined}
            {...sectionProps}
          />
        ))}
        {conversations.length > 0 && (
          <>
            <h3 style={dmStyles.header}>Direct Messages</h3>
            {conversations.map((conv) => (
              <DMItem
                key={conv.room.id}
                conversation={conv}
                currentUserId={user.id}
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
      {permissions.manageChannels && (
        <CreateRoomForm
          onRoomCreated={handleRoomCreated}
          categories={nonDmCategories}
        />
      )}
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
  container: {
    display: "flex",
    flexDirection: "column",
    height: "100%",
  },
  list: {
    flex: 1,
    overflow: "auto",
    padding: "6px 8px",
  },
};

const dmStyles: Record<string, React.CSSProperties> = {
  header: {
    padding: "14px 10px 8px",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    color: "var(--text-muted)",
    fontWeight: 700,
    marginTop: 8,
  },
};
