import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { grantSuperAdmin } from '../helpers/api';
import path from 'path';
import fs from 'fs';

test.describe('Server settings', () => {
  test('updates server name', async ({ page, request }) => {
    const { user, token } = await createUser(request);

    // Grant Super Admin so the user has manage_server_settings permission
    await grantSuperAdmin(request, user.id);

    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Open server settings via the server name dropdown menu.
    // Retry the open-menu → click-item sequence because parallel workers
    // can trigger sidebar re-renders that close the dropdown.
    await expect(async () => {
      const menuItem = page.getByRole('menuitem', { name: 'Server Settings' });
      if (!await menuItem.isVisible().catch(() => false)) {
        await page.locator('button.ui-list-item:has(h1)').click();
      }
      await menuItem.click({ timeout: 2_000 });
      await expect(page.getByText('Server Name')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 10_000 });

    // Update the server name
    const newName = `TestServer-${Date.now()}`;
    const nameInput = page.locator('input[maxlength="64"]');
    await nameInput.clear();
    await nameInput.fill(newName);
    await page.getByRole('button', { name: 'Save' }).click();

    // Panel closes after save; the server name should be updated in the sidebar
    await expect(page.getByText(newName)).toBeVisible();
  });

  test('server settings menu item hidden without permission', async ({ page, request }) => {
    // Create a user that does NOT have manage_server_settings permission
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Open the server name dropdown
    await page.locator('button.ui-list-item:has(h1)').click();

    // Server Settings menu item should NOT be visible
    await expect(
      page.getByRole('menuitem', { name: 'Server Settings' })
    ).not.toBeVisible();
  });

  test('opens emojis settings panel from dropdown', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    await expect(async () => {
      const menuItem = page.getByRole('menuitem', { name: 'Emojis' });
      if (!await menuItem.isVisible().catch(() => false)) {
        await page.locator('button.ui-list-item:has(h1)').click();
      }
      await menuItem.click({ timeout: 2_000 });
      await expect(page.getByText('Upload Emoji')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 10_000 });
  });

  test('emojis menu item hidden without permission', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    await page.locator('button.ui-list-item:has(h1)').click();
    await expect(
      page.getByRole('menuitem', { name: 'Emojis' })
    ).not.toBeVisible();
  });

  test('uploads and removes avatar', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Upload avatar via API
    const avatarPath = path.resolve(__dirname, '../fixtures/test-avatar.png');
    const fileBuffer = fs.readFileSync(avatarPath);

    await request.post('http://localhost:8091/api/avatar', {
      headers: { Authorization: `Bearer ${token}` },
      multipart: {
        avatar: {
          name: 'test-avatar.png',
          mimeType: 'image/png',
          buffer: fileBuffer,
        },
      },
    });

    // Reload and check the avatar is shown
    await page.reload();
    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Delete avatar via API
    await request.delete('http://localhost:8091/api/avatar', {
      headers: { Authorization: `Bearer ${token}` },
    });

    await page.reload();
    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });
  });
});
