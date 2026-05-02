import { test, expect } from '@playwright/test';
import {
  createUser,
  seedAuth,
  signupViaUI,
  loginViaUI,
  uniqueUsername,
  APP_URL,
} from '../helpers/auth';
import { createRoom } from '../helpers/api';

function encodeServerUrl(url: string): string {
  return Buffer.from(url)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

test.describe('Signup', () => {
  test('creates account and lands in main app', async ({ page }) => {
    const username = uniqueUsername('signup');
    const password = 'testpass123';

    await page.goto('/');
    await signupViaUI(page, username, password);

    // Should land in app shell after successful signup
    await expect(page).toHaveURL(/\/servers\/[^/]+(?:\/channels\/[^/]+)?$/, {
      timeout: 10_000,
    });
    await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible({
      timeout: 10_000,
    });
  });

  test('shows error for duplicate username', async ({ page, request }) => {
    const { username, password } = await createUser(request);

    await page.goto('/');
    await signupViaUI(page, username, password);

    // Frontend transforms error to "Username already taken"
    await expect(page.getByText('Username already taken')).toBeVisible({
      timeout: 10_000,
    });
  });

  test('disables button for short password', async ({ page }) => {
    await page.goto('/');
    await page.getByPlaceholder('https://chat.example.com').fill(APP_URL);
    await page.getByRole('button', { name: 'Connect' }).click();
    await page.getByPlaceholder('Username').waitFor();

    // Switch to signup mode
    const signUpToggle = page.locator('button', { hasText: 'Sign up' });
    if (await signUpToggle.isVisible().catch(() => false)) {
      await signUpToggle.click();
    }

    await page.getByPlaceholder('Username').fill(uniqueUsername('short'));
    await page.getByPlaceholder('Password (6+ characters)').fill('12345');

    // Button should be disabled when password < 6 chars
    await expect(
      page.getByRole('button', { name: 'Create Account' })
    ).toBeDisabled();

    // Now fill valid password — button should become enabled
    await page.getByPlaceholder('Password (6+ characters)').fill('123456');
    await expect(
      page.getByRole('button', { name: 'Create Account' })
    ).toBeEnabled();
  });
});

test.describe('Login', () => {
  test('logs in with valid credentials', async ({ page, request }) => {
    const { username, password } = await createUser(request);

    await page.goto('/');
    await loginViaUI(page, username, password);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });
  });

  test('shows error for wrong password', async ({ page, request }) => {
    const { username } = await createUser(request);

    await page.goto('/');
    await loginViaUI(page, username, 'wrongpassword');

    await expect(page.getByText('Invalid username or password')).toBeVisible({
      timeout: 10_000,
    });
  });

  test('deep link while logged out skips add-server and returns after login', async ({ page, request }) => {
    const { username, password } = await createUser(request);
    const room = await createRoom(request, '', `deeplink-${Date.now()}`);
    const serverId = encodeServerUrl(APP_URL);

    await page.goto(`/servers/${serverId}/channels/${room.id}`);

    await expect(page.getByPlaceholder('https://chat.example.com')).toHaveCount(0);
    await expect(page.getByPlaceholder('Username')).toBeVisible({ timeout: 10_000 });

    await page.getByPlaceholder('Username').fill(username);
    await page.getByPlaceholder('Password (6+ characters)').fill(password);
    await page.getByRole('button', { name: 'Sign In' }).click();

    await expect(page).toHaveURL(new RegExp(`/servers/${serverId}/channels/${room.id}$`), {
      timeout: 10_000,
    });
  });

  test('forced server login can return to add-server flow', async ({ page }) => {
    const serverId = encodeServerUrl(APP_URL);

    await page.goto(`/servers/${serverId}`);

    await expect(page.getByPlaceholder('https://chat.example.com')).toHaveCount(0);
    await expect(page.getByPlaceholder('Username')).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Use another server' }).click();

    await expect(page).toHaveURL(/\/add-server$/);
    await expect(page.getByPlaceholder('https://chat.example.com')).toBeVisible();
  });

  test('unreachable saved server returns to initial add-server flow instead of route error', async ({ page }) => {
    const serverUrl = 'http://127.0.0.1:1';

    await page.goto('/add-server');
    await page.evaluate((serverUrl) => {
      localStorage.setItem(
        'blab_servers',
        JSON.stringify({
          state: {
            servers: [{
              url: serverUrl,
              name: 'Offline',
              token: 'stale-token',
              username: 'offline',
              userId: 'offline-user',
              avatarUrl: '',
              order: 0,
            }],
            activeServerUrl: serverUrl,
          },
          version: 0,
        })
      );
    }, serverUrl);

    await page.goto('/');

    await expect(page.getByText('Unexpected Application Error!')).toHaveCount(0);
    await expect(page).toHaveURL(/\/add-server$/);
    await expect(page.getByPlaceholder('https://chat.example.com')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByPlaceholder('Username')).toHaveCount(0);
  });
});

test.describe('Logout', () => {
  test('returns to AddServerModal after logout', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Click the Logout button at the bottom of the sidebar
    await page.getByRole('button', { name: 'Logout' }).click();

    // After logout, the server entry is removed. If it's the only server,
    // the AddServerModal should appear.
    await expect(
      page.getByPlaceholder('https://chat.example.com')
    ).toBeVisible({ timeout: 10_000 });
  });
});

test.describe('Session', () => {
  test('page reload preserves session', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    await page.reload();

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });
  });
});
