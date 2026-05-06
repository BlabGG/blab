import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { createRoom, deleteRoom, sendMessage, toggleReaction, grantSuperAdmin } from '../helpers/api';

test.describe('Two-user messaging', () => {
  test('User A sends message, User B sees it without reload', async ({
    browser,
    request,
  }) => {
    const { user: userA, token: tokenA } = await createUser(request);
    const { user: userB, token: tokenB } = await createUser(request);
    const room = await createRoom(request, tokenA, `rt-${Date.now()}`);

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    await seedAuth(pageA, tokenA, userA);
    await seedAuth(pageB, tokenB, userB);

    // Both users navigate to the room
    await pageA.locator('.ui-list-item').filter({ hasText: room.name }).click();
    await pageB.locator('.ui-list-item').filter({ hasText: room.name }).click();

    await expect(pageA).toHaveURL(new RegExp(`/channels/${room.id}$`), {
      timeout: 10_000,
    });
    await expect(pageB).toHaveURL(new RegExp(`/channels/${room.id}$`), {
      timeout: 10_000,
    });

    // Wait for editors to be ready
    await pageA.locator('[contenteditable="true"][role="textbox"]').waitFor();
    await pageB.locator('[contenteditable="true"][role="textbox"]').waitFor();

    // User A sends a message
    const editorA = pageA.locator('[contenteditable="true"][role="textbox"]');
    await editorA.fill('Hello from User A!');
    await pageA.keyboard.press('Enter');

    // User B should see the message appear in real-time
    await expect(pageB.getByText('Hello from User A!').first()).toBeVisible({
      timeout: 10_000,
    });

    await contextA.close();
    await contextB.close();
  });

  test('User A reacts, User B sees it', async ({ browser, request }) => {
    const { user: userA, token: tokenA } = await createUser(request);
    const { user: userB, token: tokenB } = await createUser(request);
    const room = await createRoom(request, tokenA, `rtr-${Date.now()}`);

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    await seedAuth(pageA, tokenA, userA);
    await seedAuth(pageB, tokenB, userB);

    await pageA.locator('.ui-list-item').filter({ hasText: room.name }).click();
    await pageB.locator('.ui-list-item').filter({ hasText: room.name }).click();

    await expect(pageA).toHaveURL(new RegExp(`/channels/${room.id}$`), {
      timeout: 10_000,
    });
    await expect(pageB).toHaveURL(new RegExp(`/channels/${room.id}$`), {
      timeout: 10_000,
    });

    // Wait for both room views to be fully loaded before sending via API
    await pageA.locator('[contenteditable="true"][role="textbox"]').waitFor();
    await pageB.locator('[contenteditable="true"][role="textbox"]').waitFor();

    // Send a message via API and wait for both to see it
    const msg = await sendMessage(request, tokenA, room.id, 'React to me!');
    await expect(pageA.getByText('React to me!')).toBeVisible({ timeout: 10_000 });
    await expect(pageB.getByText('React to me!')).toBeVisible({
      timeout: 10_000,
    });

    // User A adds a reaction via API with a known emoji
    await toggleReaction(request, tokenA, room.id, msg.id, '👍');

    // User A should see the reaction badge
    await expect(
      pageA.locator('button').filter({ hasText: '👍' })
    ).toBeVisible();

    // User B should see the reaction badge appear in real-time
    await expect(
      pageB.locator('button').filter({ hasText: '👍' })
    ).toBeVisible({ timeout: 10_000 });

    await contextA.close();
    await contextB.close();
  });
});

test.describe('Room events', () => {
  test('User A creates room, User B sees it in sidebar', async ({
    browser,
    request,
  }) => {
    const { user: userA, token: tokenA } = await createUser(request);
    const { user: userB, token: tokenB } = await createUser(request);
    await grantSuperAdmin(request, userA.id);

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    await seedAuth(pageA, tokenA, userA);
    await seedAuth(pageB, tokenB, userB);

    // Wait for both sidebars to load
    await expect(
      pageA.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      pageB.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // User A creates a room via the UI
    const roomName = `realtime-${Date.now()}`;
    await pageA.locator('button.ui-list-item:has(h1)').click();
    await pageA.getByRole('menuitem', { name: 'Create Channel' }).click();
    await pageA.getByPlaceholder('new-channel').fill(roomName);
    await pageA.getByRole('button', { name: 'Create Channel' }).click();

    // User B should see it appear
    await expect(pageB.getByText(roomName)).toBeVisible({ timeout: 10_000 });

    await contextA.close();
    await contextB.close();
  });

  test('Room deleted via API disappears from sidebar', async ({
    browser,
    request,
  }) => {
    const { user: userA, token: tokenA } = await createUser(request);
    const { user: userB, token: tokenB } = await createUser(request);
    const room = await createRoom(request, tokenA, `del-rt-${Date.now()}`);

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    await seedAuth(pageA, tokenA, userA);
    await seedAuth(pageB, tokenB, userB);

    // Both should see the room
    await expect(pageA.getByText(room.name)).toBeVisible({ timeout: 10_000 });
    await expect(pageB.getByText(room.name)).toBeVisible({ timeout: 10_000 });

    // Delete the room via API
    await deleteRoom(request, tokenA, room.id);

    // Both users should see the room disappear
    await expect(pageA.getByText(room.name)).not.toBeVisible({
      timeout: 10_000,
    });
    await expect(pageB.getByText(room.name)).not.toBeVisible({
      timeout: 10_000,
    });

    await contextA.close();
    await contextB.close();
  });
});
