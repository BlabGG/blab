import { test, expect } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { seedAuth, loginViaUI, APP_URL, API_BASE } from '../helpers/auth';
import { createRoom, sendMessage, getAdminToken, grantSuperAdmin, listCategories, createCategory, updateCategory, createRole, addRoleMember } from '../helpers/api';
import path from 'path';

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
    const modRole = await createRole(request, admin.token, { name: 'Moderator', color: '#e74c3c', displaySeparately: true });
    const vipRole = await createRole(request, admin.token, { name: 'VIP', color: '#f1c40f', displaySeparately: true });
    
    await addRoleMember(request, admin.token, modRole.id, bob.user.id);
    await addRoleMember(request, admin.token, vipRole.id, alice.user.id);
    await addRoleMember(request, admin.token, vipRole.id, john.user.id);

    // Create realistic channels
    const gen = await createRoom(request, admin.token, 'general', 'text', catComm.id);
    const announcements = await createRoom(request, admin.token, 'announcements', 'text', catComm.id);
    const gaming = await createRoom(request, admin.token, 'gaming', 'text', catComm.id);
    const voiceLounge = await createRoom(request, admin.token, 'General Voice', 'voice', catVoice.id);
    const gamingVoice = await createRoom(request, admin.token, 'Gaming Voice', 'voice', catVoice.id);

    // Send messages
    await sendMessage(request, admin.token, announcements.id, 'Welcome to the new community server! Please check out #general to say hi.');
    
    await sendMessage(request, alice.token, gen.id, 'Hey everyone! This new chat app is amazing.');
    await sendMessage(request, john.token, gen.id, 'Agreed! The nameplates feature is super cool.');
    await sendMessage(request, bob.token, gen.id, 'Welcome aboard! Let me know if you need any help setting things up.');
    await sendMessage(request, taylor.token, gen.id, 'Anyone up for some gaming later?');
    await sendMessage(request, morgan.token, gen.id, 'I might be around tonight! Check the #gaming channel later.');
    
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
    execSync(`sqlite3 "${path.resolve(__dirname, '../.tmp/test.db')}" "UPDATE users SET username='System' WHERE username='e2e_admin';"`);

    const outDir = '/Users/dan/Development/babble/public/screenshots';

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
    
    // take screenshot
    await page.screenshot({ path: path.join(outDir, 'login.png') });

    // 2. messaging.png
    await seedAuth(page, alice.token, alice.user);
    
    // Wait for everything to load, go to general
    await page.goto(`${APP_URL}/servers/${Buffer.from(APP_URL).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}/channels/${gen.id}`);
    
    // Wait for messages and sidebar
    await page.getByText('I might be around tonight!').waitFor();
    await page.waitForTimeout(2000); // Let avatars/nameplates load
    
    await page.screenshot({ path: path.join(outDir, 'messaging.png') });

    // 3. voice-channel.png
    await page.goto(`${APP_URL}/servers/${Buffer.from(APP_URL).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}/channels/${voiceLounge.id}`);
    await page.waitForTimeout(2000); // wait for voice room
    
    await page.screenshot({ path: path.join(outDir, 'voice-channel.png') });

    // 4. mobile-chat.png
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${APP_URL}/servers/${Buffer.from(APP_URL).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}/channels/${gen.id}`);
    await page.waitForTimeout(2000); // Wait for mobile view to render correctly
    
    await page.screenshot({ path: path.join(outDir, 'mobile-chat.png') });

  });
});
