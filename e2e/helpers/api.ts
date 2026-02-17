import { type APIRequestContext } from '@playwright/test';
import fs from 'fs';
import path from 'path';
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
  // Room creation requires manage_channels – use admin token
  const admin = await getAdminToken(request);
  const res = await request.post(`${API_BASE}/api/rooms`, {
    headers: { Authorization: `Bearer ${admin.token}` },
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
  // Room deletion requires manage_channels – use admin token
  const admin = await getAdminToken(request);
  await request.delete(`${API_BASE}/api/rooms/${roomId}`, {
    headers: { Authorization: `Bearer ${admin.token}` },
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
  // Updating server settings requires manage_server_settings – use admin token
  const admin = await getAdminToken(request);
  await request.patch(`${API_BASE}/api/server-settings`, {
    headers: { Authorization: `Bearer ${admin.token}` },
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
  isEveryone: boolean;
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

// Admin helper – reads the admin credentials written by global-setup.ts.
// Falls back to login if the file is missing (e.g. running a single test).
const ADMIN_FILE = path.join(__dirname, '..', '.tmp', 'admin.json');

let _adminPromise: Promise<{ token: string; userId: string }> | null = null;

function getAdminToken(request: APIRequestContext): Promise<{ token: string; userId: string }> {
  if (!_adminPromise) {
    _adminPromise = (async () => {
      // Read credentials from global-setup output
      if (fs.existsSync(ADMIN_FILE)) {
        const data = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf-8'));
        return { token: data.token as string, userId: data.userId as string };
      }
      // Fallback: try to login as the admin user
      const res = await request.post(`${API_BASE}/api/auth/login`, {
        data: { username: 'e2e_admin', password: 'adminpass123', rememberMe: true },
      });
      if (!res.ok()) {
        const body = await res.text();
        throw new Error(`Admin login failed (${res.status()}): ${body}`);
      }
      const data = await res.json();
      return { token: data.token as string, userId: data.user.id as string };
    })();
  }
  return _adminPromise;
}

/**
 * Grant Super Admin role to a user.  Uses the cached admin token (which
 * already has manage_roles) to perform the operation.
 */
async function grantSuperAdmin(
  request: APIRequestContext,
  userId: string
): Promise<void> {
  const admin = await getAdminToken(request);
  const roles = await listRoles(request, admin.token);
  const superAdmin = roles.find((r) => r.isSystem && !r.isEveryone);
  if (!superAdmin) throw new Error('Super Admin role not found');
  await addRoleMember(request, admin.token, superAdmin.id, userId);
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
  getAdminToken,
  grantSuperAdmin,
  type Room,
  type Message,
  type Conversation,
  type Role,
};
