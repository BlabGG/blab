import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import { createUser, loginUser, seedAuth } from '../helpers/auth';
import { createRoom, grantSuperAdmin, uploadServerAsset } from '../helpers/api';
import path from 'path';

const VISUAL_USERNAME = 'e2e_visual_user';
const VISUAL_PASSWORD = 'testpass123';
const FIXTURE_DIR = path.resolve(__dirname, '../fixtures');
const WEB_PUBLIC_DIR = path.resolve(__dirname, '../../web/public');

async function ensureVisualUser(request: APIRequestContext) {
  try {
    return await createUser(request, VISUAL_USERNAME, VISUAL_PASSWORD);
  } catch {
    const auth = await loginUser(request, VISUAL_USERNAME, VISUAL_PASSWORD);
    return {
      ...auth,
      username: VISUAL_USERNAME,
      password: VISUAL_PASSWORD,
    };
  }
}

async function serverBasePath(page: Page) {
  await page.waitForURL(/\/servers\/[^/]+/, { timeout: 10_000 });
  const match = new URL(page.url()).pathname.match(/^\/servers\/[^/]+/);
  if (!match) throw new Error('Could not determine server base path');
  return match[0];
}

async function disableAnimations(page: Page) {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        caret-color: transparent !important;
      }
    `,
  });
}

test.describe('UI visual snapshots', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('server root route snapshot', async ({ page, request }) => {
    const { user, token } = await ensureVisualUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);
    await disableAnimations(page);

    const base = await serverBasePath(page);
    await page.goto(base);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('main')).toHaveScreenshot('route-servers-root-main.png');
  });

  test('channel route snapshot', async ({ page, request }) => {
    const { user, token } = await ensureVisualUser(request);
    await grantSuperAdmin(request, user.id);
    const room = await createRoom(request, token, 'visual-main', 'text');
    await seedAuth(page, token, user);
    await disableAnimations(page);

    const base = await serverBasePath(page);
    await page.goto(`${base}/channels/${room.id}`);
    await page.getByText(room.name, { exact: false }).first().waitFor();

    await expect(page.locator('main')).toHaveScreenshot('route-channel-main.png');
  });

  test('server settings route snapshot', async ({ page, request }) => {
    const { user, token } = await ensureVisualUser(request);
    await grantSuperAdmin(request, user.id);
    await uploadServerAsset(request, 'banner', 'landing-server-banner.svg', 'image/svg+xml', FIXTURE_DIR);
    await uploadServerAsset(request, 'icon', 'pwa-512x512.png', 'image/png', WEB_PUBLIC_DIR);
    await seedAuth(page, token, user);
    await disableAnimations(page);

    const base = await serverBasePath(page);
    await page.goto(`${base}/settings`);
    await page.getByText('Server Name').waitFor();

    await expect(page.locator('main')).toHaveScreenshot('route-settings-main.png');
  });

  test('roles settings route snapshot', async ({ page, request }) => {
    const { user, token } = await ensureVisualUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);
    await disableAnimations(page);

    const base = await serverBasePath(page);
    await page.goto(`${base}/settings/roles`);
    await page.getByText('+ Create Role').waitFor();

    await expect(page.locator('main')).toHaveScreenshot('route-settings-roles-main.png');
  });
});
