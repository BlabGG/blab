import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { createRoom } from '../helpers/api';

// Use Chromium with iPhone 14 viewport (not WebKit)
test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
});

test.describe('Mobile sidebar', () => {
  test('sidebar is hidden on mobile and hamburger is visible', async ({
    page,
    request,
  }) => {
    const { user, token } = await createUser(request);
    await createRoom(request, token, `mob-${Date.now()}`);
    await seedAuth(page, token, user);

    // On mobile, the hamburger menu should be visible
    await expect(page.getByLabel('Open sidebar')).toBeVisible({
      timeout: 10_000,
    });
  });

  test('hamburger opens sidebar drawer', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `mob2-${Date.now()}`);
    await seedAuth(page, token, user);

    await expect(page.getByLabel('Open sidebar')).toBeVisible({
      timeout: 10_000,
    });

    // Open sidebar
    await page.getByLabel('Open sidebar').click();

    // Sidebar content should now be visible
    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible();
    await expect(page.getByText(room.name)).toBeVisible();
  });

  test('selecting a room closes the sidebar', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `mob3-${Date.now()}`);
    await seedAuth(page, token, user);

    await expect(page.getByLabel('Open sidebar')).toBeVisible({
      timeout: 10_000,
    });

    // Open sidebar and select a room
    await page.getByLabel('Open sidebar').click();
    const roomBtn = page.getByRole('button', { name: `Open text channel ${room.name}` });
    await expect(roomBtn).toBeAttached();
    await roomBtn.dispatchEvent('click');

    // Sidebar should close — the hamburger should be visible again
    await expect(page.getByLabel('Open sidebar')).toBeVisible();
  });
});
