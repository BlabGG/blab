import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { createConversation } from '../helpers/api';

test.describe('Create DM', () => {
  test('DM appears in sidebar and messages can be sent', async ({
    page,
    request,
  }) => {
    const { user: userA, token: tokenA } = await createUser(request);
    const { user: userB } = await createUser(request);

    // Create DM via API
    const conversation = await createConversation(request, tokenA, [userA.id, userB.id]);

    await seedAuth(page, tokenA, userA);

    // DM should appear in sidebar under Direct Messages
    await expect(
      page.getByRole('heading', { name: /direct messages/i })
    ).toBeVisible({ timeout: 10_000 });

    // Click the DM in the sidebar (use the specific DM button)
    const dmButton = page.getByRole('button', { name: new RegExp(`Open direct message with.*${userB.username}`, 'i') });
    await expect(dmButton).toBeVisible();

    const serverPath = new URL(page.url()).pathname.match(/\/servers\/[^/]+/)![0];
    await page.goto(`${serverPath}/dms/${conversation.room.id}`);

    await expect(page.getByRole('heading', { name: userB.username, exact: true })).toBeVisible();
    await expect(page.locator('[contenteditable="true"][role="textbox"]')).toHaveAttribute('data-placeholder', `Message @${userB.username}`);

    // Send a message
    const editor = page.locator('[contenteditable="true"][role="textbox"]');
    await editor.waitFor();
    await editor.fill('Hey there!');
    await page.keyboard.press('Enter');

    await expect(page.getByText('Hey there!').first()).toBeVisible();
  });
});

test.describe('Group DM', () => {
  test('creates a group DM and shows all members', async ({
    page,
    request,
  }) => {
    const { user: userA, token: tokenA } = await createUser(request);
    const { user: userB } = await createUser(request);
    const { user: userC } = await createUser(request);

    // Create group DM via API
    await createConversation(request, tokenA, [
      userA.id,
      userB.id,
      userC.id,
    ]);

    await seedAuth(page, tokenA, userA);

    await expect(
      page.getByRole('heading', { name: /direct messages/i })
    ).toBeVisible({ timeout: 10_000 });

    // Group DM should show in the sidebar (group DMs have aria-label "Open direct message group")
    const dmButton = page.getByRole('button', { name: 'Open direct message group' });
    await expect(dmButton).toBeVisible();
  });

  test('adds a member to existing DM', async ({ page, request }) => {
    const { user: userA, token: tokenA } = await createUser(request);
    const { user: userB } = await createUser(request);
    const { user: userC } = await createUser(request);

    // Create 1:1 DM first
    await createConversation(request, tokenA, [userA.id, userB.id]);

    await seedAuth(page, tokenA, userA);

    // Navigate to the DM using the sidebar button
    const dmButton = page.getByRole('button', { name: new RegExp(`Open direct message with.*${userB.username}`, 'i') });
    await dmButton.click();

    // Click add members button
    const addMembersBtn = page.getByLabel('Add members');
    await addMembersBtn.waitFor({ timeout: 10_000 });
    await addMembersBtn.click();

    // Search for user C and select via keyboard (dropdown items use onMouseDown which can be intercepted)
    const searchInput = page.getByPlaceholder('Search users...');
    await searchInput.fill(userC.username);
    // Wait for the dropdown to show the user
    await expect(page.getByText(userC.username).last()).toBeVisible();
    // Press Enter to select, then Escape to close the dropdown (it reopens on focus)
    // Note: after selection, the placeholder changes so we use page.keyboard instead
    await searchInput.press('Enter');
    await page.keyboard.press('Escape');

    // Click Add button (exact match to avoid matching "Add server" or "Add members")
    await page.getByRole('button', { name: 'Add', exact: true }).click();

    // The DM should now show user C's name somewhere
    await expect(
      page.getByText(userC.username, { exact: false }).first()
    ).toBeVisible({ timeout: 10_000 });
  });
});
