import { type APIRequestContext } from '@playwright/test';
import { API_BASE } from './auth';

interface Room {
  id: string;
  name: string;
  type: string;
  position: number;
}

interface Message {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  content: string;
  createdAt: string;
}

interface Conversation {
  room: Room;
  members: Array<{ id: string; username: string }>;
}

async function createRoom(
  request: APIRequestContext,
  token: string,
  name: string,
  type: 'text' | 'voice' = 'text'
): Promise<Room> {
  const res = await request.post(`${API_BASE}/api/rooms`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { name, type },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Create room failed (${res.status()}): ${body}`);
  }
  return (await res.json()) as Room;
}

async function listRooms(
  request: APIRequestContext,
  token: string
): Promise<Room[]> {
  const res = await request.get(`${API_BASE}/api/rooms`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as Room[];
}

async function deleteRoom(
  request: APIRequestContext,
  token: string,
  roomId: string
): Promise<void> {
  await request.delete(`${API_BASE}/api/rooms/${roomId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

async function sendMessage(
  request: APIRequestContext,
  token: string,
  roomId: string,
  content: string
): Promise<Message> {
  const res = await request.post(`${API_BASE}/api/rooms/${roomId}/messages`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { content },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Send message failed (${res.status()}): ${body}`);
  }
  return (await res.json()) as Message;
}

async function getMessages(
  request: APIRequestContext,
  token: string,
  roomId: string
): Promise<Message[]> {
  const res = await request.get(`${API_BASE}/api/rooms/${roomId}/messages`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as Message[];
}

async function toggleReaction(
  request: APIRequestContext,
  token: string,
  roomId: string,
  messageId: string,
  emoji: string
): Promise<void> {
  await request.put(
    `${API_BASE}/api/rooms/${roomId}/messages/${messageId}/reactions`,
    {
      headers: { Authorization: `Bearer ${token}` },
      data: { emoji },
    }
  );
}

async function createConversation(
  request: APIRequestContext,
  token: string,
  memberIds: string[]
): Promise<Conversation> {
  // Retry up to 3 times to handle transient SQLite locking
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await request.post(`${API_BASE}/api/conversations`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { memberIds },
    });
    if (res.ok()) {
      return (await res.json()) as Conversation;
    }
    if (res.status() === 500 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 200));
      continue;
    }
    const body = await res.text();
    throw new Error(`Create conversation failed (${res.status()}): ${body}`);
  }
  throw new Error('Create conversation: unreachable');
}

async function addConversationMembers(
  request: APIRequestContext,
  token: string,
  roomId: string,
  memberIds: string[]
): Promise<void> {
  await request.post(`${API_BASE}/api/conversations/${roomId}/members`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { memberIds },
  });
}

async function updateServerSettings(
  request: APIRequestContext,
  token: string,
  settings: Record<string, string>
): Promise<void> {
  await request.patch(`${API_BASE}/api/server-settings`, {
    headers: { Authorization: `Bearer ${token}` },
    data: settings,
  });
}

// Roles

interface Role {
  id: string;
  name: string;
  color: string;
  icon: string;
  position: number;
  displaySeparately: boolean;
  mentionable: boolean;
  isSystem: boolean;
  permissions: {
    manageChannels: boolean;
    manageServerSettings: boolean;
    manageRoles: boolean;
    manageMessages: boolean;
  };
  createdAt: string;
}

async function listRoles(
  request: APIRequestContext,
  token: string
): Promise<Role[]> {
  const res = await request.get(`${API_BASE}/api/roles`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as Role[];
}

async function createRole(
  request: APIRequestContext,
  token: string,
  data: {
    name: string;
    color?: string;
    icon?: string;
    position?: number;
    displaySeparately?: boolean;
    mentionable?: boolean;
    permissions?: Partial<Role['permissions']>;
  }
): Promise<Role> {
  const res = await request.post(`${API_BASE}/api/roles`, {
    headers: { Authorization: `Bearer ${token}` },
    data,
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Create role failed (${res.status()}): ${body}`);
  }
  return (await res.json()) as Role;
}

async function updateRole(
  request: APIRequestContext,
  token: string,
  roleId: string,
  data: Partial<Omit<Role, 'id' | 'createdAt' | 'isSystem'>>
): Promise<Role> {
  const res = await request.patch(`${API_BASE}/api/roles/${roleId}`, {
    headers: { Authorization: `Bearer ${token}` },
    data,
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Update role failed (${res.status()}): ${body}`);
  }
  return (await res.json()) as Role;
}

async function deleteRole(
  request: APIRequestContext,
  token: string,
  roleId: string
): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/roles/${roleId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Delete role failed (${res.status()}): ${body}`);
  }
}

async function addRoleMember(
  request: APIRequestContext,
  token: string,
  roleId: string,
  userId: string
): Promise<void> {
  const res = await request.post(`${API_BASE}/api/roles/${roleId}/members`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { userId },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Add role member failed (${res.status()}): ${body}`);
  }
}

async function removeRoleMember(
  request: APIRequestContext,
  token: string,
  roleId: string,
  userId: string
): Promise<void> {
  const res = await request.delete(`${API_BASE}/api/roles/${roleId}/members/${userId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Remove role member failed (${res.status()}): ${body}`);
  }
}

async function listRoleMembers(
  request: APIRequestContext,
  token: string,
  roleId: string
): Promise<string[]> {
  const res = await request.get(`${API_BASE}/api/roles/${roleId}/members`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as string[];
}

export {
  createRoom,
  listRooms,
  deleteRoom,
  sendMessage,
  getMessages,
  toggleReaction,
  createConversation,
  addConversationMembers,
  updateServerSettings,
  listRoles,
  createRole,
  updateRole,
  deleteRole,
  addRoleMember,
  removeRoleMember,
  listRoleMembers,
  type Room,
  type Message,
  type Conversation,
  type Role,
};
