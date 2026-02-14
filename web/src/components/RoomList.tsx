import { useState } from "react";
import { useParticipants, useRoomContext } from "@livekit/components-react";
import type { Room, Participant, Conversation, User } from "../types";
import { useVoice } from "./VoiceContext";
import { useRooms } from "../hooks/useRooms";
import { useUsers } from "../hooks/useUsers";
import { useSpeakingTracker } from "../hooks/useSpeakingTracker";
import { useTrackStatusReporter } from "../hooks/useTrackStatusReporter";
import { useVolumeControl } from "../hooks/useVolumeControl";
import { useRoomDragDrop } from "../hooks/useRoomDragDrop";
import RoomSection from "./RoomSection";
import CreateRoomForm from "./CreateRoomForm";
import VoiceStatusBar from "./VoiceStatusBar";
import ParticipantPopover from "./ParticipantPopover";
import DMItem from "./DMItem";

interface Props {
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings: (room: Room) => void;
  onLeaveVoice: () => void;
  hasUnread: (roomId: string) => boolean;
  getMentionCount: (roomId: string) => number;
  currentUser: User;
  conversations: Conversation[];
}

export default function RoomList({ currentRoomId, onSelectRoom, onOpenSettings, onLeaveVoice, hasUnread, getMentionCount, currentUser, conversations }: Props) {
  const { voiceRoom } = useVoice();
  const lkParticipants = useParticipants();
  const lkRoom = useRoomContext();

  const { rooms, setRooms, textRooms, voiceRooms, voiceParticipants } = useRooms();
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
    setRooms((prev) => [...prev, room]);
    onSelectRoom(room);
  };

  const localIdentity = lkRoom.localParticipant?.identity || undefined;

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
    onOpenSettings,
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
        <RoomSection title="Text Channels" section="text" rooms={textRooms} {...sectionProps} />
        <RoomSection title="Voice Channels" section="voice" rooms={voiceRooms} {...sectionProps} />
        {conversations.length > 0 && (
          <>
            <h3 style={dmStyles.header}>Direct Messages</h3>
            {conversations.map((conv) => (
              <DMItem
                key={conv.room.id}
                conversation={conv}
                currentUserId={currentUser.id}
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
      <CreateRoomForm onRoomCreated={handleRoomCreated} />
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
    padding: "4px 8px",
  },
};

const dmStyles: Record<string, React.CSSProperties> = {
  header: {
    padding: "16px 16px 8px",
    fontSize: 12,
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "var(--text-secondary)",
    marginTop: 8,
  },
};
