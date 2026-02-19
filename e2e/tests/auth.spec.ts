import { test, expect } from '@playwright/test';
import {
  createUser,
  seedAuth,
  signupViaUI,
  loginViaUI,
  uniqueUsername,
  APP_URL,
} from '../helpers/auth';

test.describe('Signup', () => {
  test('creates account and lands in main app', async ({ page }) => {
    const username = uniqueUsername('signup');
    const password = 'testpass123';

    await page.goto('/');
    await signupViaUI(page, username, password);

    // Should land in main app — sidebar heading visible
    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });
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
