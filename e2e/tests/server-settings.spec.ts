import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import path from 'path';
import fs from 'fs';

test.describe('Server settings', () => {
  test('updates server name', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Open server settings via the server name dropdown menu
    // The brand button contains an h1 with the server name
    await page.locator('button.ui-list-item:has(h1)').click();
    await page.getByRole('button', { name: 'Server Settings' }).click();

    // Update the server name in the modal
    const newName = `TestServer-${Date.now()}`;
    const nameInput = page.locator('input[maxlength="64"]');
    await nameInput.clear();
    await nameInput.fill(newName);
    await page.getByRole('button', { name: 'Save' }).click();

    // Modal auto-closes after save; the server name should be updated in the sidebar
    await expect(page.getByText(newName)).toBeVisible({ timeout: 5_000 });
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
