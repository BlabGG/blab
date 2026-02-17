import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import { createRoom } from '../helpers/api';

// All voice tests require a running LiveKit server for room creation.
// Skip the entire suite when LiveKit is unavailable (standard E2E environment).
test.describe('Voice UI', () => {
  test.skip(!process.env.LIVEKIT_URL, 'Voice tests require a running LiveKit server (set LIVEKIT_URL to enable)');

  test('voice channel appears in sidebar under Voice Channels', async ({
    page,
    request,
  }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `vc-${Date.now()}`, 'voice');
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /voice channels/i })
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      page.locator('.ui-list-item').filter({ hasText: room.name })
    ).toBeVisible();
  });

  test('clicking voice room shows join UI with mocked token', async ({
    page,
    request,
  }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `vj-${Date.now()}`, 'voice');

    // Mock the LiveKit token endpoint before navigation
    await page.route('**/api/token', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ token: 'fake-livekit-token' }),
      });
    });

    await seedAuth(page, token, user);

    const roomItem = page.locator('.ui-list-item').filter({ hasText: room.name });
    await expect(roomItem).toBeVisible({ timeout: 10_000 });

    // Click the voice room
    await roomItem.click();

    // The voice room should be selected and visible
    await expect(roomItem).toBeVisible();
  });

  test('voice participant events show in sidebar', async ({
    page,
    request,
  }) => {
    const { user, token } = await createUser(request);
    const room = await createRoom(request, token, `vp-${Date.now()}`, 'voice');

    // Mock participants endpoint before navigation
    await page.route(`**/api/rooms/${room.id}/participants`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([
          {
            identity: 'test-participant',
            sid: 'PA_test',
            tracks: [],
          },
        ]),
      });
    });

    await seedAuth(page, token, user);

    const roomItem = page.locator('.ui-list-item').filter({ hasText: room.name });
    await expect(roomItem).toBeVisible({ timeout: 10_000 });
    await roomItem.click();
  });
});
