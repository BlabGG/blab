export interface Category {
  id: string;
  name: string;
  position: number;
  isSystem: boolean;
  createdAt: string;
}

export interface Room {
  id: string;
  name: string;
  type: "voice" | "text" | "dm";
  position: number;
  audioQuality?: string;
  categoryId?: string;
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
  isDeafened?: boolean;
}

export interface RolePermissions {
  manageChannels: boolean;
  manageServerSettings: boolean;
  manageRoles: boolean;
  manageMessages: boolean;
  manageEmojis: boolean;
}

export interface Role {
  id: string;
  name: string;
  color: string;
  icon: string;
  position: number;
  displaySeparately: boolean;
  mentionable: boolean;
  isSystem: boolean;
  isEveryone: boolean;
  permissions: RolePermissions;
  createdAt: string;
}

export interface UserRole {
  id: string;
  name: string;
  color: string;
  icon: string;
  position: number;
}

export interface User {
  id: string;
  username: string;
  createdAt: string;
  lastSeenAt?: string;
  avatarUrl?: string;
  nameplate?: string;
  roles?: UserRole[];
}

export interface Reaction {
  emoji: string;
  count: number;
  userIds: string[];
}

export interface MessageAttachment {
  id: string;
  messageId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  kind: "image" | "video" | "file";
  url: string;
  createdAt: string;
}

export interface Emoji {
  id: string;
  name: string;
  imageUrl: string;
  createdAt: string;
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
  attachments?: MessageAttachment[];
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
  serverBannerUrl?: string;
  serverIconUrl?: string;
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
  serverIconUrl?: string;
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

export type RoomCreatedEvent = Room;

export type RoomUpdatedEvent = Room;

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
  isDeafened: boolean;
}

export type ServerSettingsUpdatedEvent = ServerSettings;

export type RoleCreatedEvent = Role;
export type RoleUpdatedEvent = Role;

export interface RoleDeletedEvent {
  roleId: string;
}

export interface RolesReorderedEvent {
  roleIds: string[];
}

export interface RoleMemberAddedEvent {
  roleId: string;
  userId: string;
}

export interface RoleMemberRemovedEvent {
  roleId: string;
  userId: string;
}

export interface MessageDeletedEvent {
  roomId: string;
  messageId: string;
}

export type CategoryCreatedEvent = Category;
export type CategoryUpdatedEvent = Category;

export interface CategoryDeletedEvent {
  categoryId: string;
}

export interface CategoriesReorderedEvent {
  categoryIds: string[];
}

export interface ConversationCreatedEvent {
  room: Conversation["room"];
  members: Conversation["members"];
}

export interface ConversationMembersAddedEvent {
  room: Conversation["room"];
  members: Conversation["members"];
}

export type EmojiCreatedEvent = Emoji;

export interface EmojiDeletedEvent {
  emojiId: string;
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
  role_created: RoleCreatedEvent;
  role_updated: RoleUpdatedEvent;
  role_deleted: RoleDeletedEvent;
  roles_reordered: RolesReorderedEvent;
  role_member_added: RoleMemberAddedEvent;
  role_member_removed: RoleMemberRemovedEvent;
  message_deleted: MessageDeletedEvent;
  category_created: CategoryCreatedEvent;
  category_updated: CategoryUpdatedEvent;
  category_deleted: CategoryDeletedEvent;
  categories_reordered: CategoriesReorderedEvent;
  emoji_created: EmojiCreatedEvent;
  emoji_deleted: EmojiDeletedEvent;
  user_updated: User;
}
