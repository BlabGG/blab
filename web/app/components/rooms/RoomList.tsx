import { lazy, Suspense } from "react";
import type { Category } from "../../types";
import type { ScopedApi } from "../../services/api/client";
import { useVoiceStore } from "../../stores/voiceStore";
import { useServerStore } from "../../stores/serverStore";
import { useVoiceSessionActive } from "../voice/VoiceSessionContext";
import { useRoomDragDrop } from "../../hooks/useRoomDragDrop";
import { useCategoryDragDrop } from "../../hooks/useCategoryDragDrop";
import RoomSection from "./RoomSection";
import DMItem from "./DMItem";
import type { Room } from "../../types";

const VoiceAwareRoomList = lazy(() => import("./VoiceAwareRoomList"));

export interface RoomListProps {
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings?: (room: Room) => void;
  onLeaveVoice: () => void | Promise<void>;
  onOpenCategorySettings: (cat: Category) => void;
  api: ScopedApi;
}

export default function RoomList(props: RoomListProps) {
  const voiceToken = useVoiceStore((s) => s.token);
  const voiceWsUrl = useVoiceStore((s) => s.wsUrl);
  const isVoiceSessionActive = useVoiceSessionActive();

  if (voiceToken && voiceWsUrl && isVoiceSessionActive) {
    return (
      <Suspense fallback={<StaticRoomList {...props} />}>
        <VoiceAwareRoomList {...props} />
      </Suspense>
    );
  }

  return <StaticRoomList {...props} />;
}

function StaticRoomList({
  currentRoomId,
  onSelectRoom,
  onOpenSettings,
  onOpenCategorySettings,
  api,
}: RoomListProps) {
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

  const usersByName = new Map(users.map((storeUser) => [storeUser.username, storeUser]));
  const { dropTarget, dragSection, dragIndex, handleDragStart, handleDragEnd, handleDragOver, handleDrop, handleDragLeave } = useRoomDragDrop(rooms, setRooms, api);
  const {
    dropTargetIndex: categoryDropTarget,
    handleDragStart: handleCategoryDragStart,
    handleDragOver: handleCategoryDragOver,
    handleDrop: handleCategoryDrop,
    handleDragEnd: handleCategoryDragEnd,
    handleDragLeave: handleCategoryDragLeave,
  } = useCategoryDragDrop(categories, setCategories, api, (category) => !category.isSystem);

  const nonDmCategories = [...categories]
    .filter((category) => !category.isSystem)
    .sort((a, b) => a.position - b.position);

  const sectionProps = {
    currentRoomId,
    voiceParticipants,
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
    hasUnread,
    getMentionCount,
  };

  return (
    <div style={styles.container} onDragLeave={permissions.manageChannels ? handleCategoryDragLeave : undefined}>
      <div style={styles.list}>
        {nonDmCategories.map((category: Category, index: number) => (
          <div
            key={category.id}
            style={styles.categorySectionWrap}
            onDragOver={permissions.manageChannels ? (e) => handleCategoryDragOver(e, index) : undefined}
            onDrop={permissions.manageChannels ? (e) => handleCategoryDrop(e, index) : undefined}
          >
            {permissions.manageChannels && categoryDropTarget === index && <div style={styles.categoryIndicator} />}
            <RoomSection
              title={category.name}
              section={category.id}
              rooms={rooms.filter((room) => room.categoryId === category.id).sort((a, b) => a.position - b.position)}
              onCategorySettings={permissions.manageChannels ? () => onOpenCategorySettings(category) : undefined}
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
            <h2 style={dmStyles.header}>Direct Messages</h2>
            {conversations.map((conversation) => (
              <DMItem
                key={conversation.room.id}
                conversation={conversation}
                currentUserId={user!.id}
                isActive={conversation.room.id === currentRoomId}
                hasUnread={hasUnread(conversation.room.id)}
                mentionCount={getMentionCount(conversation.room.id)}
                onClick={() => onSelectRoom(conversation.room)}
              />
            ))}
          </>
        )}
      </div>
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
