export interface Room {
  id: string;
  name: string;
  type: "voice" | "text" | "dm";
  position: number;
  audioQuality?: string;
  createdAt: string;
}

export interface TokenResponse {
  token: string;
  wsUrl: string;
}

export interface Participant {
  identity: string;
  sid: string;
  isMuted?: boolean;
  isCameraOn?: boolean;
  isScreenSharing?: boolean;
}

export interface User {
  id: string;
  username: string;
  createdAt: string;
  lastSeenAt?: string;
  avatarUrl?: string;
}

export interface Reaction {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface Message {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  content: string;
  createdAt: string;
  mentions?: string[];
  reactions?: Reaction[];
}

export interface AuthResponse {
  id: string;
  username: string;
  createdAt: string;
}

export interface RoomUnread {
  roomId: string;
  lastReadMsgId: string;
  latestMsgId: string;
}

export interface Conversation {
  room: Room;
  members: User[];
}

export interface ServerSettings {
  serverName: string;
  systemChannelId: string;
}

export interface LoginResponse {
  user: User;
  token: string;
}

export interface SavedServer {
  url: string;
  name: string;
  token: string;
  username: string;
  userId: string;
  avatarUrl?: string;
  order: number;
}

// WebSocket event payload types

export interface NewMessageEvent {
  roomId: string;
  msgId: string;
  userId?: string;
  preview?: string;
  mentions?: string[];
}

export interface ReactionUpdateEvent {
  messageId: string;
  reactions: Reaction[] | null;
}

export interface RoomCreatedEvent extends Room {}

export interface RoomUpdatedEvent extends Room {}

export interface RoomDeletedEvent {
  roomId: string;
}

export interface RoomsReorderedEvent {
  roomIds: string[];
}

export interface VoiceParticipantJoinedEvent {
  roomId: string;
  identity: string;
}

export interface VoiceParticipantLeftEvent {
  roomId: string;
  identity: string;
}

export interface VoiceTrackStatusChangedEvent {
  roomId: string;
  identity: string;
  isMuted: boolean;
  isCameraOn: boolean;
  isScreenSharing: boolean;
}

export interface ServerSettingsUpdatedEvent extends ServerSettings {}

export interface ConversationCreatedEvent {
  room: Conversation["room"];
  members: Conversation["members"];
}

export interface ConversationMembersAddedEvent {
  room: Conversation["room"];
  members: Conversation["members"];
}

export interface ServerEventMap {
  new_message: NewMessageEvent;
  reaction_update: ReactionUpdateEvent;
  room_created: RoomCreatedEvent;
  room_updated: RoomUpdatedEvent;
  room_deleted: RoomDeletedEvent;
  rooms_reordered: RoomsReorderedEvent;
  voice_participant_joined: VoiceParticipantJoinedEvent;
  voice_participant_left: VoiceParticipantLeftEvent;
  voice_track_status_changed: VoiceTrackStatusChangedEvent;
  server_settings_updated: ServerSettingsUpdatedEvent;
  conversation_created: ConversationCreatedEvent;
  conversation_members_added: ConversationMembersAddedEvent;
}
