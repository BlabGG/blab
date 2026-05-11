import { type APIRequestContext } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { API_BASE } from './auth';

interface Room {
  id: string;
  name: string;
  type: string;
  position: number;
  categoryId?: string;
}

interface Category {
  id: string;
  name: string;
  position: number;
  isSystem: boolean;
  createdAt: string;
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
  type: 'text' | 'voice' = 'text',
  categoryId?: string
): Promise<Room> {
  // Room creation requires manage_channels – use admin token
  const admin = await getAdminToken(request);
  // Default to the built-in text/voice category so rooms appear in the sidebar
  const defaultCategory = categoryId ?? (type === 'voice' ? 'cat_voice' : 'cat_text');
  const res = await request.post(`${API_BASE}/api/rooms`, {
    headers: { Authorization: `Bearer ${admin.token}` },
    data: { name, type, categoryId: defaultCategory },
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
  // Retry up to 5 times to handle transient SQLite locking
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await request.post(`${API_BASE}/api/conversations`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { memberIds },
    });
    if (res.ok()) {
      return (await res.json()) as Conversation;
    }
    if (res.status() === 500 && attempt < 4) {
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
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

async function uploadServerAsset(
  request: APIRequestContext,
  type: 'icon' | 'banner',
  filename: string,
  mimeType: string,
  directory: string
): Promise<void> {
  const admin = await getAdminToken(request);
  const filePath = path.join(directory, filename);
  const res = await request.post(`${API_BASE}/api/server-settings/${type}`, {
    headers: { Authorization: `Bearer ${admin.token}` },
    multipart: {
      [type]: {
        name: filename,
        mimeType,
        buffer: fs.readFileSync(filePath),
      },
    },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Upload server ${type} failed (${res.status()}): ${body}`);
  }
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
    manageEmojis: boolean;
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

// Categories

async function listCategories(
  request: APIRequestContext,
  token: string
): Promise<Category[]> {
  const res = await request.get(`${API_BASE}/api/categories`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return (await res.json()) as Category[];
}

async function createCategory(
  request: APIRequestContext,
  name: string
): Promise<Category> {
  const admin = await getAdminToken(request);
  const res = await request.post(`${API_BASE}/api/categories`, {
    headers: { Authorization: `Bearer ${admin.token}` },
    data: { name },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Create category failed (${res.status()}): ${body}`);
  }
  return (await res.json()) as Category;
}

async function updateCategory(
  request: APIRequestContext,
  categoryId: string,
  data: { name: string }
): Promise<Category> {
  const admin = await getAdminToken(request);
  const res = await request.patch(`${API_BASE}/api/categories/${categoryId}`, {
    headers: { Authorization: `Bearer ${admin.token}` },
    data,
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Update category failed (${res.status()}): ${body}`);
  }
  return (await res.json()) as Category;
}

async function deleteCategory(
  request: APIRequestContext,
  categoryId: string
): Promise<void> {
  const admin = await getAdminToken(request);
  const res = await request.delete(`${API_BASE}/api/categories/${categoryId}`, {
    headers: { Authorization: `Bearer ${admin.token}` },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Delete category failed (${res.status()}): ${body}`);
  }
}

async function reorderCategories(
  request: APIRequestContext,
  ids: string[]
): Promise<void> {
  const admin = await getAdminToken(request);
  const res = await request.put(`${API_BASE}/api/categories/order`, {
    headers: { Authorization: `Bearer ${admin.token}` },
    data: { categoryIDs: ids },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Reorder categories failed (${res.status()}): ${body}`);
  }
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
  uploadServerAsset,
  listRoles,
  createRole,
  updateRole,
  deleteRole,
  addRoleMember,
  removeRoleMember,
  listRoleMembers,
  getAdminToken,
  grantSuperAdmin,
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  reorderCategories,
  type Room,
  type Message,
  type Conversation,
  type Role,
  type Category,
};
