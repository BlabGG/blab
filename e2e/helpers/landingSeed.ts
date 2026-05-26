import type { APIRequestContext, Page } from '@playwright/test';
import path from 'path';
import fs from 'fs';
import { API_BASE, APP_URL } from './auth';
import {
  addRoleMember,
  createCategory,
  createConversation,
  createRole,
  createRoom,
  getAdminToken,
  sendMessage,
  toggleReaction,
  updateServerSettings,
  type Conversation,
  type Role,
  type Room,
} from './api';

type LandingUser = {
  user: { id: string; username: string; avatarUrl: string };
  token: string;
  password: string;
  username: string;
};

export type LandingSeed = {
  users: {
    alice: LandingUser;
    bob: LandingUser;
    john: LandingUser;
    morgan: LandingUser;
    taylor: LandingUser;
  };
  admin: { token: string; userId: string };
  rooms: {
    general: Room;
    announcements: Room;
    gaming: Room;
    voiceLounge: Room;
    gamingVoice: Room;
  };
  roles: {
    moderator: Role;
    vip: Role;
  };
  dm: Conversation;
  serverIconUrl: string;
};

const FIXTURE_DIR = path.resolve(__dirname, '../fixtures');
const MANAGE_PERMISSIONS = {
  manageChannels: true,
  manageServerSettings: true,
  manageRoles: true,
  manageMessages: true,
  manageEmojis: true,
};

async function createNamedUser(
  request: APIRequestContext,
  username: string,
  password = 'testpass123'
): Promise<LandingUser> {
  const res = await request.post(`${API_BASE}/api/auth/signup`, {
    data: { username, password, rememberMe: true },
  });
  if (!res.ok()) {
    const loginRes = await request.post(`${API_BASE}/api/auth/login`, {
      data: { username, password, rememberMe: true },
    });
    if (!loginRes.ok()) throw new Error(`Could not create or login ${username}`);
    const data = await loginRes.json();
    return { ...data, password, username };
  }
  const data = await res.json();
  return { ...data, password, username };
}

async function setNameplate(request: APIRequestContext, token: string, nameplate: string) {
  await request.put(`${API_BASE}/api/users/me/nameplate`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { nameplate },
  });
}

async function uploadServerAsset(
  request: APIRequestContext,
  token: string,
  type: 'icon' | 'banner',
  filename: string,
  mimeType = 'image/svg+xml',
  directory = FIXTURE_DIR
) {
  const filePath = path.join(directory, filename);
  const res = await request.post(`${API_BASE}/api/server-settings/${type}`, {
    headers: { Authorization: `Bearer ${token}` },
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
  return res.json();
}

async function uploadEmoji(request: APIRequestContext, token: string, name: string) {
  const filePath = path.resolve(__dirname, '../../web/public/favicon.png');
  const res = await request.post(`${API_BASE}/api/emojis`, {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      name,
      emoji: {
        name: `${name}.png`,
        mimeType: 'image/png',
        buffer: fs.readFileSync(filePath),
      },
    },
  });
  if (!res.ok() && res.status() !== 409) {
    const body = await res.text();
    throw new Error(`Upload emoji failed (${res.status()}): ${body}`);
  }
}

async function sendMessageWithAttachment(
  request: APIRequestContext,
  token: string,
  roomId: string,
  content: string
) {
  const res = await request.post(`${API_BASE}/api/rooms/${roomId}/messages`, {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      content,
      attachments: {
        name: 'raid-plan.md',
        mimeType: 'text/markdown',
        buffer: Buffer.from([
          '# Friday raid plan',
          '',
          '- Warmup in General Voice',
          '- Split DPS into two squads',
          '- Drop clips and callouts here',
        ].join('\n')),
      },
    },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Send attachment failed (${res.status()}): ${body}`);
  }
  return res.json();
}

export async function seedLandingServer(request: APIRequestContext): Promise<LandingSeed> {
  const alice = await createNamedUser(request, 'Sarah');
  const bob = await createNamedUser(request, 'Alex');
  const john = await createNamedUser(request, 'Jordan');
  const morgan = await createNamedUser(request, 'Morgan');
  const taylor = await createNamedUser(request, 'Taylor');

  await setNameplate(request, alice.token, 'pixel-meadow');
  await setNameplate(request, bob.token, 'frontier-sunset');
  await setNameplate(request, john.token, 'industrial-hazard');
  await setNameplate(request, morgan.token, 'volcanic-rift');

  const admin = await getAdminToken(request);
  const catComm = await createCategory(request, 'Community');
  const catVoice = await createCategory(request, 'Voice Lounges');

  const modRole = await createRole(request, admin.token, {
    name: 'Moderator',
    color: '#e74c3c',
    icon: '🛡️',
    displaySeparately: true,
    mentionable: true,
    permissions: MANAGE_PERMISSIONS,
  });
  const vipRole = await createRole(request, admin.token, {
    name: 'VIP',
    color: '#f1c40f',
    icon: '⭐',
    displaySeparately: true,
    mentionable: true,
    permissions: MANAGE_PERMISSIONS,
  });

  await addRoleMember(request, admin.token, modRole.id, bob.user.id);
  await addRoleMember(request, admin.token, vipRole.id, alice.user.id);
  await addRoleMember(request, admin.token, vipRole.id, john.user.id);

  const general = await createRoom(request, admin.token, 'general', 'text', catComm.id);
  const announcements = await createRoom(request, admin.token, 'announcements', 'text', catComm.id);
  const gaming = await createRoom(request, admin.token, 'gaming', 'text', catComm.id);
  const voiceLounge = await createRoom(request, admin.token, 'General Voice', 'voice', catVoice.id);
  const gamingVoice = await createRoom(request, admin.token, 'Gaming Voice', 'voice', catVoice.id);

  await updateServerSettings(request, admin.token, {
    serverName: 'Blab Arcade',
    systemChannelId: announcements.id,
  });
  await uploadServerAsset(request, admin.token, 'banner', 'landing-server-banner.svg');
  const settingsWithIcon = await uploadServerAsset(
    request,
    admin.token,
    'icon',
    'pwa-512x512.png',
    'image/png',
    path.resolve(__dirname, '../../web/public')
  );
  await uploadEmoji(request, admin.token, 'spark');
  const dm = await createConversation(request, alice.token, [alice.user.id, bob.user.id, john.user.id]);

  await sendMessage(request, admin.token, announcements.id, 'Welcome to the new community server! Please check out #general to say hi.');
  const first = await sendMessage(request, alice.token, general.id, 'Hey everyone! Blab Arcade is live with roles, DMs, and custom :spark: emotes.');
  await sendMessage(request, john.token, general.id, 'Agreed! The nameplates feature is super cool, and the banner makes this feel like home.');
  await sendMessage(request, bob.token, general.id, '@VIP welcome aboard! I pinned the setup notes in #announcements.');
  await sendMessage(request, taylor.token, general.id, 'Anyone up for some gaming later?');
  await sendMessage(request, morgan.token, general.id, 'I might be around tonight! Check the #gaming channel later.');
  await sendMessageWithAttachment(request, alice.token, general.id, 'I dropped the raid plan here so nobody has to hunt through old threads.');
  await toggleReaction(request, bob.token, general.id, first.id, '🔥');
  await toggleReaction(request, john.token, general.id, first.id, ':spark:');
  await sendMessage(request, alice.token, dm.room.id, 'Private party queue here. Alex, Jordan, you in?');
  await sendMessage(request, bob.token, dm.room.id, 'Yep. Moving loadout notes out of the main channel.');

  return {
    users: { alice, bob, john, morgan, taylor },
    admin,
    rooms: { general, announcements, gaming, voiceLounge, gamingVoice },
    roles: { moderator: modRole, vip: vipRole },
    dm,
    serverIconUrl: settingsWithIcon.serverIconUrl,
  };
}

export async function mockLandingVoiceParticipants(page: Page, seed: LandingSeed) {
  await page.route(`**/api/rooms/${seed.rooms.voiceLounge.id}/participants`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { identity: seed.users.alice.user.username, sid: 'PA_1', tracks: [] },
        { identity: seed.users.john.user.username, sid: 'PA_2', tracks: [] },
      ]),
    });
  });
}

export function iosServerUrl() {
  return API_BASE.replace('localhost', '127.0.0.1');
}
