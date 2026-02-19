import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { createRoom, createConversation } from '../helpers/api';

test.describe('Routing', () => {
  test('clicking a room updates the URL', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `nav-${Date.now()}`);
    await seedAuth(page, token, user);

    await page.locator('.ui-list-item').filter({ hasText: room.name }).click();

    await expect(page).toHaveURL(new RegExp(`/channels/${room.id}`));
  });

  test('clicking a DM updates the URL', async ({ page, request }) => {
    const { user: userA, token } = await createUser(request);
    const { user: userB } = await createUser(request);
    await createConversation(request, token, [userA.id, userB.id]);
    await seedAuth(page, token, userA);

    // Click the DM in the sidebar using the aria-label
    const dmButton = page.getByRole('button', { name: new RegExp(`Open direct message with.*${userB.username}`, 'i') });
    await expect(dmButton).toBeVisible({ timeout: 10_000 });
    await dmButton.click();

    await expect(page).toHaveURL(new RegExp(`/dms/`), { timeout: 10_000 });
  });

  test('page reload restores correct room', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `reload-${Date.now()}`);
    await seedAuth(page, token, user);

    const roomItem = page.locator('.ui-list-item').filter({ hasText: room.name });
    await expect(roomItem).toBeVisible();
    await roomItem.click();
    await expect(page).toHaveURL(new RegExp(`/channels/${room.id}`));

    await page.reload();

    // Should still be on the same room after reload
    await expect(page).toHaveURL(new RegExp(`/channels/${room.id}`));
    await expect(
      page.locator('.ui-list-item').filter({ hasText: room.name })
    ).toBeVisible({ timeout: 10_000 });
  });

  // Skipped: the app auto-selects the first text room on load when rooms
  // exist in the shared test database, so the empty placeholder is never shown.
  test.skip('no room selected shows placeholder', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // When no room is selected, should show placeholder
    await expect(
      page.getByText('Select a channel to get started')
    ).toBeVisible();
  });
});
