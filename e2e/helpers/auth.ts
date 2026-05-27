import { expect, type APIRequestContext, type Page } from '@playwright/test';

const API_BASE = `http://localhost:8091`;
const APP_URL = `http://localhost:5179`;

interface User {
  id: string;
  username: string;
  avatarUrl: string;
}

interface AuthResult {
  user: User;
  token: string;
}

let counter = 0;

function uniqueUsername(prefix = 'user'): string {
  const seed = `${Date.now().toString(36)}${(++counter).toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const maxPrefixLen = Math.max(1, 32 - seed.length - 1);
  const safePrefix = prefix.slice(0, maxPrefixLen);
  return `${safePrefix}_${seed}`;
}

async function createUser(
  request: APIRequestContext,
  username?: string,
  password = 'testpass123'
): Promise<AuthResult & { password: string; username: string }> {
  const name = username ?? uniqueUsername();
  const res = await request.post(`${API_BASE}/api/auth/signup`, {
    data: { username: name, password, rememberMe: true },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Signup failed (${res.status()}): ${body}`);
  }
  const data = (await res.json()) as AuthResult;
  return { ...data, password, username: data.user.username };
}

async function loginUser(
  request: APIRequestContext,
  username: string,
  password: string
): Promise<AuthResult> {
  const res = await request.post(`${API_BASE}/api/auth/login`, {
    data: { username, password, rememberMe: true },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`Login failed (${res.status()}): ${body}`);
  }
  return (await res.json()) as AuthResult;
}

/**
 * Seeds auth state into the page's localStorage and navigates to the app.
 * The page will be ready with the sidebar visible after this returns.
 *
 * The app uses Zustand's `persist` middleware which stores state under
 * `blab_servers` in the shape `{ state: { servers, activeServerUrl }, version: 0 }`.
 */
async function seedAuth(
  page: Page,
  token: string,
  user: User,
  options: { name?: string; serverIconUrl?: string } = {}
): Promise<void> {
  const server = {
    url: APP_URL,
    name: options.name ?? 'Blab',
    token,
    username: user.username,
    userId: user.id,
    avatarUrl: user.avatarUrl || '',
    serverIconUrl: options.serverIconUrl || '',
    order: 0,
  };

  // Navigate to establish the correct origin
  await page.goto('/');

  // Set localStorage in the Zustand persist format
  await page.evaluate(
    ({ server }) => {
      localStorage.setItem(
        'blab_servers',
        JSON.stringify({
          state: {
            servers: [server],
            activeServerUrl: server.url,
          },
          version: 0,
        })
      );
    },
    { server }
  );

  // Navigate from the root again so the index loader reads the freshly seeded
  // store. Reloading here can race with the first unauthenticated redirect and
  // leave the test stuck on /add-server.
  await page.goto('/');
}

async function loginViaUI(
  page: Page,
  username: string,
  password: string
): Promise<void> {
  // Step 1: Enter server URL
  await page.getByPlaceholder('https://chat.example.com').fill(APP_URL);
  await page.getByRole('button', { name: 'Connect' }).click();

  // Step 2: Wait for auth form
  await page.getByPlaceholder('Username').waitFor();

  // If we're in signup mode (button says "Create Account"), switch to login.
  // The toggle link "Sign in" is inside a paragraph "Already have an account?"
  const signInToggle = page.locator('p').filter({ hasText: 'Already have an account?' }).locator('button');
  if (await signInToggle.isVisible().catch(() => false)) {
    await signInToggle.click();
  }

  await page.getByPlaceholder('Username').fill(username);
  await page.getByPlaceholder('Password (6+ characters)').fill(password);
  await page.getByRole('button', { name: 'Sign In' }).click();
}

async function signupViaUI(
  page: Page,
  username: string,
  password: string
): Promise<void> {
  // Step 1: Enter server URL
  await page.getByPlaceholder('https://chat.example.com').fill(APP_URL);
  await page.getByRole('button', { name: 'Connect' }).click();

  // Step 2: Wait for auth form
  await page.getByPlaceholder('Username').waitFor();

  // Default mode is login. Explicitly switch to signup mode before submitting.
  const createAccountButton = page.getByRole('button', {
    name: 'Create Account',
  });
  const inSignupMode = await createAccountButton.isVisible().catch(() => false);
  if (!inSignupMode) {
    const signUpToggle = page.getByRole('button', { name: 'Sign up' });
    await expect(signUpToggle).toBeVisible({ timeout: 10_000 });
    await signUpToggle.click();
  }

  await expect(createAccountButton).toBeVisible({ timeout: 10_000 });

  await page.getByPlaceholder('Username').fill(username);
  await page.getByPlaceholder('Password (6+ characters)').fill(password);

  await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().includes('/api/auth/signup') &&
        res.request().method() === 'POST',
      { timeout: 10_000 }
    ),
    createAccountButton.click(),
  ]);
}

export {
  createUser,
  loginUser,
  seedAuth,
  loginViaUI,
  signupViaUI,
  uniqueUsername,
  API_BASE,
  APP_URL,
  type AuthResult,
  type User,
};
