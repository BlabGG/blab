import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { createRoom, deleteRoom, grantSuperAdmin } from '../helpers/api';

test.describe('Create room', () => {
  test('creates a text channel via UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    const roomName = `text-${Date.now()}`;
    // Open server menu and click Create Channel
    await page.locator('button.ui-list-item:has(h1)').click();
    await page.getByRole('menuitem', { name: 'Create Channel' }).click();
    // The text channel type button should be active by default
    await page.getByPlaceholder('new-channel').fill(roomName);
    await page.getByRole('button', { name: 'Create Channel' }).click();

    // Room should appear in sidebar
    await expect(
      page.locator('.ui-list-item').filter({ hasText: roomName })
    ).toBeVisible();
  });

  // Skipped: creating voice channels requires a running LiveKit server
  test.skip('creates a voice channel via UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    const roomName = `voice-${Date.now()}`;
    // Open server menu and click Create Channel
    await page.locator('button.ui-list-item:has(h1)').click();
    await page.getByRole('menuitem', { name: 'Create Channel' }).click();
    // Click voice channel type button
    await page.getByText('Voice').click();
    await page.getByPlaceholder('new-channel').fill(roomName);
    await page.getByRole('button', { name: 'Create Channel' }).click();

    // Room should appear under Voice Channels
    await expect(
      page.locator('.ui-list-item').filter({ hasText: roomName })
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: /voice channels/i })
    ).toBeVisible();
  });
});

test.describe('Edit room', () => {
  test('renames a room via settings', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    const room = await createRoom(request, token, `edit-${Date.now()}`);
    await seedAuth(page, token, user);

    const roomItem = page.locator('.ui-list-item').filter({ hasText: room.name });
    await expect(roomItem).toBeVisible({ timeout: 10_000 });

    // Open room settings via the cog icon
    await roomItem.hover();
    await page.getByLabel(`Channel settings for ${room.name}`).click();

    // RoomSettings is a full page view with "Channel Name" label
    await expect(page.getByText('Channel Name')).toBeVisible();

    // Update the name
    const newName = `renamed-${Date.now()}`;
    const nameInput = page.getByRole('main').getByRole('textbox');
    await nameInput.clear();
    await nameInput.fill(newName);
    await page.getByRole('button', { name: 'Save' }).click();

    // Sidebar should show updated name (visible alongside or after settings closes)
    await expect(
      page.locator('.ui-list-item').filter({ hasText: newName })
    ).toBeVisible();
  });
});

test.describe('Delete room', () => {
  test('deleting room via API removes it from sidebar', async ({
    page,
    request,
  }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `delete-${Date.now()}`);
    await seedAuth(page, token, user);

    const roomItem = page.locator('.ui-list-item').filter({ hasText: room.name });
    await expect(roomItem).toBeVisible({ timeout: 10_000 });

    // Delete via API (no UI delete button exists)
    await deleteRoom(request, token, room.id);

    // Room should disappear from sidebar via real-time event
    await expect(roomItem).not.toBeVisible({ timeout: 15_000 });
  });
});
