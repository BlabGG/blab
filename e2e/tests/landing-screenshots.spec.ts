import { test } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { seedAuth, APP_URL, API_BASE } from '../helpers/auth';
import { createRoom, sendMessage, getAdminToken, createCategory, createRole, addRoleMember, toggleReaction, createConversation, updateServerSettings } from '../helpers/api';
import path from 'path';
import fs from 'fs';

// Clean helper to create a user with an exact name
async function createNamedUser(request: APIRequestContext, username: string, password = 'testpass123') {
  const res = await request.post(`${API_BASE}/api/auth/signup`, {
    data: { username, password, rememberMe: true },
  });
  if (!res.ok()) {
    // If it exists, just login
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

const SNAPSHOT_OPTS = { animations: 'disabled' as const };
const THEMES = ['light', 'dark'] as const;
type ScreenshotTheme = (typeof THEMES)[number];
const SERVER_ID = Buffer.from(APP_URL).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const OUT_DIR = process.env.LANDING_SCREENSHOT_OUT_DIR
  ?? path.resolve(__dirname, '../../../blab-hosting/web/public/screenshots');
const FIXTURE_DIR = path.resolve(__dirname, '../fixtures');
const DESKTOP_VIEWPORT = { width: 1200, height: 800 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };

function screenshotPath(theme: ScreenshotTheme, filename: string) {
  return path.join(OUT_DIR, theme, filename);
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

test.describe('Landing Page Screenshots', () => {
  test.use({ viewport: { width: 1200, height: 800 } });
  test.skip(!process.env.LIVEKIT_URL, 'Landing screenshots require LiveKit for voice channel setup');

  test('generate screenshots', async ({ page, request }) => {
    test.setTimeout(120000); // Give it enough time
    
    // 1. Create realistic users
    const alice = await createNamedUser(request, 'Sarah');
    const bob = await createNamedUser(request, 'Alex');
    const john = await createNamedUser(request, 'Jordan');
    const morgan = await createNamedUser(request, 'Morgan');
    const taylor = await createNamedUser(request, 'Taylor');

    // Add nameplates
    await setNameplate(request, alice.token, 'minecraft');
    await setNameplate(request, bob.token, 'rdr2');
    await setNameplate(request, john.token, 'hl2');
    await setNameplate(request, morgan.token, 'doom');

    // Admin token to create categories and roles
    const admin = await getAdminToken(request);
    
    // Create categories
    const catComm = await createCategory(request, 'Community');
    const catVoice = await createCategory(request, 'Voice Lounges');
    
    // Create roles
    const modRole = await createRole(request, admin.token, { name: 'Moderator', color: '#e74c3c', icon: '🛡️', displaySeparately: true, mentionable: true });
    const vipRole = await createRole(request, admin.token, { name: 'VIP', color: '#f1c40f', icon: '⭐', displaySeparately: true, mentionable: true });
    
    await addRoleMember(request, admin.token, modRole.id, bob.user.id);
    await addRoleMember(request, admin.token, vipRole.id, alice.user.id);
    await addRoleMember(request, admin.token, vipRole.id, john.user.id);

    // Create realistic channels
    const gen = await createRoom(request, admin.token, 'general', 'text', catComm.id);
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

    // Send messages
    await sendMessage(request, admin.token, announcements.id, 'Welcome to the new community server! Please check out #general to say hi.');
    
    const first = await sendMessage(request, alice.token, gen.id, 'Hey everyone! Blab Arcade is live with roles, DMs, and custom :spark: emotes.');
    await sendMessage(request, john.token, gen.id, 'Agreed! The nameplates feature is super cool, and the banner makes this feel like home.');
    await sendMessage(request, bob.token, gen.id, '@VIP welcome aboard! I pinned the setup notes in #announcements.');
    await sendMessage(request, taylor.token, gen.id, 'Anyone up for some gaming later?');
    await sendMessage(request, morgan.token, gen.id, 'I might be around tonight! Check the #gaming channel later.');
    await sendMessageWithAttachment(request, alice.token, gen.id, 'I dropped the raid plan here so nobody has to hunt through old threads.');
    await toggleReaction(request, bob.token, gen.id, first.id, '🔥');
    await toggleReaction(request, john.token, gen.id, first.id, ':spark:');
    await sendMessage(request, alice.token, dm.room.id, 'Private party queue here. Alex, Jordan, you in?');
    await sendMessage(request, bob.token, dm.room.id, 'Yep. Moving loadout notes out of the main channel.');
    
    // Mock participants for voice channel
    await page.route(`**/api/rooms/${voiceLounge.id}/participants`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          { identity: alice.user.username, sid: 'PA_1', tracks: [] },
          { identity: john.user.username, sid: 'PA_2', tracks: [] }
        ]),
      });
    });

    // Rename e2e_admin to System to hide it in the UI before screenshots
    const { execSync } = require('child_process');
    execSync(
      `sqlite3 "${path.resolve(__dirname, '../.tmp/test.db')}" "` +
        `UPDATE users SET username='System' WHERE username='e2e_admin' ` +
        `AND NOT EXISTS (SELECT 1 FROM users WHERE username='System');"`
    );

    for (const theme of THEMES) {
      fs.mkdirSync(path.join(OUT_DIR, theme), { recursive: true });
      await page.emulateMedia({ colorScheme: theme });
      await page.setViewportSize(DESKTOP_VIEWPORT);

      // 1. login.png
      await page.goto('/');
      await page.evaluate(() => localStorage.removeItem('blab_servers')); // ensure logged out
      await page.reload();
      await page.waitForTimeout(2000);
      // Fill in some realistic details before taking screenshot
      await page.getByPlaceholder('https://chat.example.com').fill(APP_URL);
      await page.getByRole('button', { name: 'Connect' }).click();
      await page.getByPlaceholder('Username').waitFor();
      await page.getByPlaceholder('Username').fill('Sarah');
      await page.getByPlaceholder('Password (6+ characters)').fill('password123');
      await page.screenshot({ path: screenshotPath(theme, 'login.png'), ...SNAPSHOT_OPTS });

      // 2. messaging.png
      await seedAuth(page, alice.token, alice.user, {
        name: 'Blab Arcade',
        serverIconUrl: settingsWithIcon.serverIconUrl,
      });
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/channels/${gen.id}`);
      await page.getByText('I might be around tonight!').waitFor();
      await page.getByText('Direct Messages').waitFor();
      await page.waitForTimeout(2000); // Let avatars/nameplates load
      await page.screenshot({ path: screenshotPath(theme, 'messaging.png'), ...SNAPSHOT_OPTS });

      // 3. voice-channel.png
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/channels/${voiceLounge.id}`);
      const main = page.getByRole('main');
      await main.getByRole('button', { name: 'Leave voice channel' }).waitFor();
      await main.getByRole('button', { name: 'Turn camera on' }).click();
      await main.getByRole('button', { name: 'Turn camera off' }).waitFor();
      await main.getByRole('button', { name: 'Share screen' }).click();
      await main.getByRole('button', { name: 'Stop screen sharing' }).waitFor();
      await page.getByText('Video').waitFor();
      await page.waitForTimeout(1000); // wait for voice tracks to settle
      await page.screenshot({ path: screenshotPath(theme, 'voice-channel.png'), ...SNAPSHOT_OPTS });

      // 4. server-branding.png
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/settings`);
      await page.getByRole('heading', { name: 'Server Settings' }).waitFor();
      await page.getByAltText('Server banner preview').waitFor();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: screenshotPath(theme, 'server-branding.png'), ...SNAPSHOT_OPTS });

      // 5. roles.png
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/settings/roles`);
      await page.getByRole('heading', { name: 'Roles' }).waitFor();
      await page.getByRole('button', { name: 'Moderator' }).first().click();
      await page.getByLabel('Role name').waitFor();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: screenshotPath(theme, 'roles.png'), ...SNAPSHOT_OPTS });

      // 6. mobile-chat.png
      await page.setViewportSize(MOBILE_VIEWPORT);
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/channels/${gen.id}`);
      await page.waitForTimeout(2000); // Wait for mobile view to render correctly
      await page.screenshot({ path: screenshotPath(theme, 'mobile-chat.png'), ...SNAPSHOT_OPTS });
    }

  });
});
