import type { Room, TokenResponse, Participant, User, Message, Reaction, RoomUnread, Conversation, ServerSettings, LoginResponse, Role, RolePermissions, Category } from "../types";
import type { ServerApiClient } from "./serverClient";

const API_BASE = "/api";

let _activeClient: ServerApiClient | null = null;

export function _setActiveClient(client: ServerApiClient | null) {
  _activeClient = client;
}

export function _getActiveClient(): ServerApiClient | null {
  return _activeClient;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  if (_activeClient) {
    return _activeClient.request<T>(path, options);
  }
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API error ${res.status}: ${body}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// Auth

export function signup(
  username: string,
  password: string,
  rememberMe: boolean
): Promise<LoginResponse> {
  return request<LoginResponse>("/auth/signup", {
    method: "POST",
    body: JSON.stringify({ username, password, rememberMe }),
  });
}

export function login(
  username: string,
  password: string,
  rememberMe: boolean
): Promise<LoginResponse> {
  return request<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password, rememberMe }),
  });
}

export function tokenExchange(): Promise<{ token: string }> {
  return request<{ token: string }>("/auth/token-exchange", { method: "POST" });
}

export function logout(): Promise<void> {
  return request<void>("/auth/logout", { method: "POST" });
}

export function getMe(): Promise<User> {
  return request<User>("/auth/me");
}

// Users

export function listUsers(): Promise<User[]> {
  return request<User[]>("/users");
}

// Rooms

export function listRooms(): Promise<Room[]> {
  return request<Room[]>("/rooms");
}

export function createRoom(name: string, type: "voice" | "text" = "voice", categoryId?: string): Promise<Room> {
  return request<Room>("/rooms", {
    method: "POST",
    body: JSON.stringify({ name, type, categoryId }),
  });
}

export function getRoom(roomID: string): Promise<Room> {
  return request<Room>(`/rooms/${roomID}`);
}

export function updateRoom(roomID: string, data: { name: string; audioQuality?: string; categoryId?: string }): Promise<Room> {
  return request<Room>(`/rooms/${roomID}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function deleteRoom(roomID: string): Promise<void> {
  return request<void>(`/rooms/${roomID}`, { method: "DELETE" });
}

export function reorderRooms(roomIDs: string[]): Promise<void> {
  return request<void>("/rooms/order", {
    method: "PUT",
    body: JSON.stringify({ roomIDs }),
  });
}

export function listParticipants(roomID: string): Promise<Participant[]> {
  return request<Participant[]>(`/rooms/${roomID}/participants`);
}

export function listMessages(roomID: string, before?: string): Promise<Message[]> {
  const params = before ? `?before=${before}` : "";
  return request<Message[]>(`/rooms/${roomID}/messages${params}`);
}

export function sendMessage(roomID: string, content: string): Promise<Message> {
  return request<Message>(`/rooms/${roomID}/messages`, {
    method: "POST",
    body: JSON.stringify({ content }),
  });
}

export function toggleReaction(roomID: string, messageID: string, emoji: string): Promise<{ added: boolean; reactions: Reaction[] }> {
  return request(`/rooms/${roomID}/messages/${messageID}/reactions`, {
    method: "PUT",
    body: JSON.stringify({ emoji }),
  });
}

export function connectRoomWS(roomID: string): WebSocket {
  if (_activeClient) {
    return _activeClient.connectRoomWS(roomID);
  }
  const proto = location.protocol === "https:" ? "wss:" : "ws:";
  return new WebSocket(`${proto}//${location.host}/api/rooms/${roomID}/ws`);
}

export function getToken(roomName: string): Promise<TokenResponse> {
  return request<TokenResponse>("/token", {
    method: "POST",
    body: JSON.stringify({ roomName }),
  });
}

// Avatar

export async function uploadAvatar(file: File): Promise<User> {
  if (_activeClient) {
    return _activeClient.uploadAvatar(file);
  }
  const form = new FormData();
  form.append("avatar", file);
  const res = await fetch(`${API_BASE}/avatar`, {
    method: "POST",
    credentials: "include",
    body: form,
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`API error ${res.status}: ${body}`);
  }
  return res.json();
}

export function deleteAvatar(): Promise<User> {
  return request<User>("/avatar", { method: "DELETE" });
}

// Volume Prefs

export interface VolumePref { targetUsername: string; volume: number }

export function listVolumePrefs(): Promise<VolumePref[]> {
  return request<VolumePref[]>("/volume-prefs");
}

export function setVolumePref(targetUsername: string, volume: number): Promise<void> {
  return request<void>("/volume-prefs", {
    method: "PUT",
    body: JSON.stringify({ targetUsername, volume }),
  });
}

// Read Positions

export function listReadPositions(): Promise<RoomUnread[]> {
  return request<RoomUnread[]>("/read-positions");
}

export function markRoomRead(roomID: string, lastReadMsgId: string): Promise<void> {
  return request<void>(`/rooms/${roomID}/read-position`, {
    method: "PUT",
    body: JSON.stringify({ lastReadMsgId }),
  });
}

// Mention Counts

export function listMentionCounts(): Promise<Record<string, number>> {
  return request<Record<string, number>>("/mention-counts");
}

// Link Previews

export interface LinkPreviewData {
  title: string;
  description: string;
  image: string;
}

const linkPreviewCache = new Map<string, Promise<LinkPreviewData>>();

export function fetchLinkPreview(url: string): Promise<LinkPreviewData> {
  const cached = linkPreviewCache.get(url);
  if (cached) return cached;

  const promise = request<LinkPreviewData>(
    `/link-preview?url=${encodeURIComponent(url)}`
  ).catch((err) => {
    linkPreviewCache.delete(url);
    throw err;
  });

  linkPreviewCache.set(url, promise);
  return promise;
}

// Conversations

export function listConversations(): Promise<Conversation[]> {
  return request<Conversation[]>("/conversations");
}

export function findOrCreateConversation(memberIds: string[]): Promise<Conversation & { created: boolean }> {
  return request<Conversation & { created: boolean }>("/conversations", {
    method: "POST",
    body: JSON.stringify({ memberIds }),
  });
}

export function addConversationMembers(roomId: string, userIds: string[]): Promise<Conversation> {
  return request<Conversation>(`/conversations/${roomId}/members`, {
    method: "POST",
    body: JSON.stringify({ userIds }),
  });
}

// Server Settings

export function getServerSettings(): Promise<ServerSettings> {
  return request<ServerSettings>("/server-settings");
}

export function updateServerSettings(data: ServerSettings): Promise<ServerSettings> {
  return request<ServerSettings>("/server-settings", {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

// Push Notifications

export function getVAPIDKey(): Promise<{ key: string }> {
  return request<{ key: string }>("/push/vapid-key");
}

export function subscribePush(subscription: PushSubscriptionJSON): Promise<void> {
  return request<void>("/push/subscribe", {
    method: "POST",
    body: JSON.stringify(subscription),
  });
}

export function unsubscribePush(endpoint: string): Promise<void> {
  return request<void>("/push/subscribe", {
    method: "DELETE",
    body: JSON.stringify({ endpoint }),
  });
}

// Roles

export function listRoles(): Promise<Role[]> {
  return request<Role[]>("/roles");
}

export function createRole(data: {
  name: string;
  color?: string;
  icon?: string;
  position?: number;
  displaySeparately?: boolean;
  mentionable?: boolean;
  permissions?: Partial<RolePermissions>;
}): Promise<Role> {
  return request<Role>("/roles", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export function getRole(roleID: string): Promise<Role> {
  return request<Role>(`/roles/${roleID}`);
}

export function updateRole(roleID: string, data: Partial<{
  name: string;
  color: string;
  icon: string;
  position: number;
  displaySeparately: boolean;
  mentionable: boolean;
  permissions: RolePermissions;
}>): Promise<Role> {
  return request<Role>(`/roles/${roleID}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function deleteRole(roleID: string): Promise<void> {
  return request<void>(`/roles/${roleID}`, { method: "DELETE" });
}

export function reorderRoles(roleIds: string[]): Promise<void> {
  return request<void>("/roles/order", {
    method: "PUT",
    body: JSON.stringify({ roleIds }),
  });
}

export function listRoleMembers(roleID: string): Promise<string[]> {
  return request<string[]>(`/roles/${roleID}/members`);
}

export function addRoleMember(roleID: string, userId: string): Promise<void> {
  return request<void>(`/roles/${roleID}/members`, {
    method: "POST",
    body: JSON.stringify({ userId }),
  });
}

export function removeRoleMember(roleID: string, userId: string): Promise<void> {
  return request<void>(`/roles/${roleID}/members/${userId}`, { method: "DELETE" });
}

// Message Delete

export function deleteMessage(roomID: string, messageID: string): Promise<void> {
  return request<void>(`/rooms/${roomID}/messages/${messageID}`, { method: "DELETE" });
}

// Voice Status

export function voiceJoin(roomID: string): Promise<void> {
  return request<void>(`/rooms/${roomID}/voice-join`, { method: "POST" });
}

export function voiceLeave(roomID: string): Promise<void> {
  return request<void>(`/rooms/${roomID}/voice-leave`, { method: "POST" });
}

export function reportTrackStatus(roomID: string, data: { identity: string; isMuted: boolean; isCameraOn: boolean; isScreenSharing: boolean }): Promise<void> {
  return request<void>(`/rooms/${roomID}/voice-track-status`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

// Categories

export function listCategories(): Promise<Category[]> {
  return request<Category[]>("/categories");
}

export function createCategory(name: string): Promise<Category> {
  return request<Category>("/categories", {
    method: "POST",
    body: JSON.stringify({ name }),
  });
}

export function updateCategory(id: string, data: { name: string }): Promise<Category> {
  return request<Category>(`/categories/${id}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function deleteCategory(id: string): Promise<void> {
  return request<void>(`/categories/${id}`, { method: "DELETE" });
}

export function reorderCategories(ids: string[]): Promise<void> {
  return request<void>("/categories/order", {
    method: "PUT",
    body: JSON.stringify({ categoryIDs: ids }),
  });
}
