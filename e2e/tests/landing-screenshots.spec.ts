import { test } from '@playwright/test';
import { seedAuth, APP_URL } from '../helpers/auth';
import { mockLandingVoiceParticipants, seedLandingServer } from '../helpers/landingSeed';
import path from 'path';
import fs from 'fs';

const SNAPSHOT_OPTS = { animations: 'disabled' as const };
const THEMES = ['light', 'dark'] as const;
type ScreenshotTheme = (typeof THEMES)[number];
const SERVER_ID = Buffer.from(APP_URL).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const OUT_DIR = process.env.LANDING_SCREENSHOT_OUT_DIR
  ?? path.resolve(__dirname, '../../../blab-hosting/web/public/screenshots');
const DESKTOP_VIEWPORT = { width: 1200, height: 800 };
const MOBILE_VIEWPORT = { width: 390, height: 844 };

function screenshotPath(theme: ScreenshotTheme, filename: string) {
  return path.join(OUT_DIR, theme, filename);
}

test.describe('Landing Page Screenshots', () => {
  test.use({ viewport: { width: 1200, height: 800 } });
  test.skip(!process.env.LIVEKIT_URL, 'Landing screenshots require LiveKit for voice channel setup');

  test('generate screenshots', async ({ page, request }) => {
    test.setTimeout(120000); // Give it enough time
    const seed = await seedLandingServer(request);
    await mockLandingVoiceParticipants(page, seed);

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
      await seedAuth(page, seed.users.alice.token, seed.users.alice.user, {
        name: 'Blab Arcade',
        serverIconUrl: seed.serverIconUrl,
      });
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/channels/${seed.rooms.general.id}`);
      await page.getByText('I might be around tonight!').waitFor();
      await page.getByText('Direct Messages').waitFor();
      await page.waitForTimeout(2000); // Let avatars/nameplates load
      await page.screenshot({ path: screenshotPath(theme, 'messaging.png'), ...SNAPSHOT_OPTS });

      // 3. voice-channel.png
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/channels/${seed.rooms.voiceLounge.id}`);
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
      await page.goto(`${APP_URL}/servers/${SERVER_ID}/channels/${seed.rooms.general.id}`);
      await page.waitForTimeout(2000); // Wait for mobile view to render correctly
      await page.screenshot({ path: screenshotPath(theme, 'mobile-chat.png'), ...SNAPSHOT_OPTS });
    }

  });
});
