import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { createRoom, sendMessage, toggleReaction } from '../helpers/api';

test.describe('Send message', () => {
  test('sends a message and it appears in the list', async ({
    page,
    request,
  }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `msg-${Date.now()}`);
    await seedAuth(page, token, user);

    // Click the room in sidebar using the list item
    await page.locator('.ui-list-item').filter({ hasText: room.name }).click();

    // Type and send a message
    const editor = page.locator('[contenteditable="true"][role="textbox"]');
    await editor.waitFor();
    await editor.fill('Hello from E2E test!');
    await page.keyboard.press('Enter');

    // Message should appear in the list
    await expect(page.getByText('Hello from E2E test!').first()).toBeVisible();

    // Message should show correct username
    await expect(page.getByText(user.username).first()).toBeVisible();
  });

  test('input clears after sending', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `clear-${Date.now()}`);
    await seedAuth(page, token, user);

    await page.locator('.ui-list-item').filter({ hasText: room.name }).click();

    const editor = page.locator('[contenteditable="true"][role="textbox"]');
    await editor.waitFor();
    await editor.fill('Message to send');
    await page.keyboard.press('Enter');

    // Wait for message to appear, then check editor is empty
    await expect(page.getByText('Message to send').first()).toBeVisible();
    await expect(editor).toHaveText('');
  });
});

test.describe('Reactions', () => {
  test.skip('adds and removes emoji reaction', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `react-${Date.now()}`);
    await seedAuth(page, token, user);

    await page.locator('.ui-list-item').filter({ hasText: room.name }).click();

    // Wait for room to fully load (editor visible = WebSocket connected)
    await page.locator('[contenteditable="true"][role="textbox"]').waitFor();

    // Send a message via API and add a known reaction
    const msg = await sendMessage(request, token, room.id, 'React to this message');
    await expect(page.getByText('React to this message')).toBeVisible({ timeout: 10_000 });

    // Add reaction via API with a known emoji
    await toggleReaction(request, token, room.id, msg.id, '👍');

    // The reaction badge should appear in the UI
    const reactionChip = page.locator('button').filter({ hasText: '👍' });
    await expect(reactionChip).toBeVisible();

    // Click the reaction badge to toggle it off
    await reactionChip.click();

    // The reaction should disappear
    await expect(reactionChip).not.toBeVisible();
  });
});

test.describe('Mentions', () => {
  test('shows autocomplete when typing @', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    // Create a second user so there's someone to mention
    const { user: user2 } = await createUser(request);
    const room = await createRoom(request, token, `mention-${Date.now()}`);
    await seedAuth(page, token, user);

    await page.locator('.ui-list-item').filter({ hasText: room.name }).click();

    const editor = page.locator('[contenteditable="true"][role="textbox"]');
    await editor.waitFor();
    await editor.click();
    await page.keyboard.type(`@${user2.username.slice(0, 3)}`);

    // Autocomplete dropdown should appear with the user
    await expect(page.getByText(user2.username).first()).toBeVisible();
  });
});

test.describe('History', () => {
  test('loads older messages', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `hist-${Date.now()}`);

    // Send enough messages to trigger pagination (default is 50)
    for (let i = 0; i < 55; i++) {
      await sendMessage(request, token, room.id, `Message number ${i}`);
    }

    await seedAuth(page, token, user);

    await page.locator('.ui-list-item').filter({ hasText: room.name }).click();

    // Wait for messages to load before checking for pagination link
    await expect(page.getByText('Message number 54')).toBeVisible({ timeout: 10_000 });

    // Should see the "Load older messages" link
    const loadMore = page.getByText('Load older messages');
    await expect(loadMore).toBeVisible({ timeout: 10_000 });

    // Click it
    await loadMore.click();

    // Earlier messages should now be visible
    await expect(page.getByText('Message number 0')).toBeVisible();
  });
});
