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
