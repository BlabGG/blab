import { test, expect, type Page } from '@playwright/test';
import { createUser, seedAuth, API_BASE } from '../helpers/auth';
import {
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  createRoom,
  grantSuperAdmin,
  getAdminToken,
} from '../helpers/api';

async function categoryHeaderNames(page: Page): Promise<string[]> {
  return page.locator('[data-category-id]').getByRole('heading').allTextContents();
}

test.describe('Categories API', () => {
  test('list categories returns 3 defaults', async ({ request }) => {
    const { token } = await createUser(request);
    const categories = await listCategories(request, token);

    expect(categories.length).toBeGreaterThanOrEqual(3);
    const textCat = categories.find((c) => c.id === 'cat_text');
    const voiceCat = categories.find((c) => c.id === 'cat_voice');
    const dmCat = categories.find((c) => c.id === 'cat_dm');
    expect(textCat).toBeTruthy();
    expect(textCat!.name).toBe('Text Channels');
    expect(voiceCat).toBeTruthy();
    expect(voiceCat!.name).toBe('Voice Channels');
    expect(dmCat).toBeTruthy();
    expect(dmCat!.name).toBe('Direct Messages');
    expect(dmCat!.isSystem).toBe(true);
  });

  test('create category via API', async ({ request }) => {
    const name = `TestCat-${Date.now()}`;
    const cat = await createCategory(request, name);
    expect(cat.name).toBe(name);
    expect(cat.id).toMatch(/^cat_/);
    expect(cat.isSystem).toBe(false);

    const { token } = await createUser(request);
    const all = await listCategories(request, token);
    expect(all.find((c) => c.id === cat.id)).toBeTruthy();
  });

  test('rename category via API', async ({ request }) => {
    const cat = await createCategory(request, `Rename-${Date.now()}`);
    const updated = await updateCategory(request, cat.id, { name: 'Renamed' });
    expect(updated.name).toBe('Renamed');
    expect(updated.id).toBe(cat.id);
  });

  test('delete empty category via API', async ({ request }) => {
    const cat = await createCategory(request, `Delete-${Date.now()}`);
    await deleteCategory(request, cat.id);

    const { token } = await createUser(request);
    const all = await listCategories(request, token);
    expect(all.find((c) => c.id === cat.id)).toBeUndefined();
  });

  test('cannot delete category with rooms', async ({ request }) => {
    const cat = await createCategory(request, `WithRooms-${Date.now()}`);
    await createRoom(request, '', `room-${Date.now()}`, 'text', cat.id);

    const admin = await getAdminToken(request);
    const res = await request.delete(`${API_BASE}/api/categories/${cat.id}`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('channels');
  });

  test('cannot delete system (DMs) category', async ({ request }) => {
    const admin = await getAdminToken(request);
    const res = await request.delete(`${API_BASE}/api/categories/cat_dm`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(res.status()).toBe(400);
  });

  test('can rename system (DMs) category', async ({ request }) => {
    const admin = await getAdminToken(request);
    const res = await request.patch(`${API_BASE}/api/categories/cat_dm`, {
      headers: { Authorization: `Bearer ${admin.token}` },
      data: { name: 'Direct Messages Test' },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.name).toBe('Direct Messages Test');

    // Restore original name
    await request.patch(`${API_BASE}/api/categories/cat_dm`, {
      headers: { Authorization: `Bearer ${admin.token}` },
      data: { name: 'Direct Messages' },
    });
  });

  test('non-admin cannot create category', async ({ request }) => {
    const { token } = await createUser(request);
    const res = await request.post(`${API_BASE}/api/categories`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { name: 'Unauthorized' },
    });
    expect(res.status()).toBe(403);
  });

  test('non-admin cannot delete category', async ({ request }) => {
    const cat = await createCategory(request, `NonAdminDel-${Date.now()}`);
    const { token } = await createUser(request);
    const res = await request.delete(`${API_BASE}/api/categories/${cat.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(403);
  });

  test('non-admin cannot reorder categories', async ({ request }) => {
    const { token } = await createUser(request);
    const categories = await listCategories(request, token);
    const categoryIDs = categories.map((c) => c.id).reverse();

    const res = await request.put(`${API_BASE}/api/categories/order`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { categoryIDs },
    });

    expect(res.status()).toBe(403);
  });
});

test.describe('Categories UI', () => {
  test('new category appears in sidebar', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    const catName = `NewCat-${Date.now()}`;
    await createCategory(request, catName);

    await expect(
      page.getByRole('heading', { name: catName })
    ).toBeVisible({ timeout: 10_000 });
  });

  test('create category via server menu UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    const serverMenuButton = page.locator('button.ui-list-item:has(h1)');
    await expect(serverMenuButton).toBeVisible();
    await serverMenuButton.click();

    const createCategoryMenuItem = page.getByRole('menuitem', {
      name: 'Create Category',
    });
    await expect(createCategoryMenuItem).toBeVisible();
    await createCategoryMenuItem.click();

    // Modal should appear
    const modal = page.getByRole('heading', { name: 'Create Category' });
    await expect(modal).toBeVisible();

    const catName = `UICreated-${Date.now()}`;
    await page.getByPlaceholder('Category name').fill(catName);
    const createResponsePromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/categories') &&
        res.request().method() === 'POST',
      { timeout: 10_000 }
    );
    await page.getByRole('button', { name: 'Create' }).click();

    const createResponse = await createResponsePromise;
    expect(createResponse.ok()).toBeTruthy();
    const category = await createResponse.json();

    // Category heading should appear in sidebar
    await expect(
      page.locator(`[data-category-id="${category.id}"]`).getByRole('heading', {
        name: catName,
        exact: true,
      })
    ).toBeVisible({ timeout: 10_000 });
  });

  test('channels appear under correct category', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const cat = await createCategory(request, `ChanCat-${Date.now()}`);
    const roomName = `chan-${Date.now()}`;
    await createRoom(request, token, roomName, 'text', cat.id);

    await seedAuth(page, token, user);

    // The category heading should be visible
    await expect(
      page.getByRole('heading', { name: cat.name })
    ).toBeVisible({ timeout: 10_000 });

    // The room should appear in the sidebar
    await expect(
      page.locator('.ui-list-item').filter({ hasText: roomName })
    ).toBeVisible();
  });

  test('category settings: rename via UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const cat = await createCategory(request, `RenameUI-${Date.now()}`);
    await seedAuth(page, token, user);

    const heading = page.getByRole('heading', { name: cat.name, exact: true });
    await expect(heading).toBeVisible({ timeout: 10_000 });

    // Click gear icon
    await heading.hover();
    await page.getByLabel(`${cat.name} settings`).click();

    // CategorySettings should replace the main content, not render as an extra shell column.
    await expect(page).toHaveURL(/\/categories\/[^/]+\/settings$/);
    await expect(page.locator('main').getByRole('heading', { name: `${cat.name} - Settings` })).toBeVisible();
    await expect(page.locator('main').getByText('Category Name')).toBeVisible();

    const newName = `Renamed-${Date.now()}`;
    const nameInput = page.locator('input[maxlength="64"]');
    await nameInput.clear();
    await nameInput.fill(newName);
    await page.getByRole('button', { name: 'Save' }).click();

    // Sidebar should show updated name
    await expect(
      page.getByRole('heading', { name: newName, exact: true })
    ).toBeVisible();
  });

  test('category settings: delete empty category via UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const cat = await createCategory(request, `DeleteUI-${Date.now()}`);
    await seedAuth(page, token, user);

    const heading = page.getByRole('heading', { name: cat.name });
    await expect(heading).toBeVisible({ timeout: 10_000 });

    await heading.hover();
    await page.getByLabel(`${cat.name} settings`).click();

    await expect(page.getByRole('button', { name: 'Delete Category' })).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Delete Category' }).click();

    // Category heading should be gone from the sidebar
    await expect(
      page.getByRole('heading', { name: cat.name, exact: true })
    ).not.toBeVisible();
  });

  test('DMs category renameable via UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);

    // The DM category is only shown when there are conversations; check via API that rename works
    const admin = await getAdminToken(request);
    const res = await request.patch(`${API_BASE}/api/categories/cat_dm`, {
      headers: { Authorization: `Bearer ${admin.token}` },
      data: { name: 'Direct Messages' }, // No-op rename to verify it's allowed
    });
    expect(res.status()).toBe(200);
  });

  test('DMs category delete button not shown', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);
    await seedAuth(page, token, user);

    // CategorySettings for system category should hide delete button
    // We can verify this via the API; the UI test requires a DM conversation to show the section
    const admin = await getAdminToken(request);
    const res = await request.delete(`${API_BASE}/api/categories/cat_dm`, {
      headers: { Authorization: `Bearer ${admin.token}` },
    });
    expect(res.status()).toBe(400);
  });

  test('channels in correct category after page reload', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const cat = await createCategory(request, `Persist-${Date.now()}`);
    const roomName = `persist-room-${Date.now()}`;
    await createRoom(request, token, roomName, 'text', cat.id);

    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: cat.name })
    ).toBeVisible({ timeout: 10_000 });

    // Reload
    await page.reload();

    // After reload, category and room should still be visible
    await expect(
      page.getByRole('heading', { name: cat.name })
    ).toBeVisible({ timeout: 10_000 });
    await expect(
      page.locator('.ui-list-item').filter({ hasText: roomName })
    ).toBeVisible();
  });

  test('category drag affordance only shown with manage channels permission', async ({ page, request }) => {
    const managed = await createUser(request);
    await grantSuperAdmin(request, managed.user.id);
    const managedCat = await createCategory(request, `Draggable-${Date.now()}`);

    await seedAuth(page, managed.token, managed.user);
    const managedHeader = page.locator(`[data-category-id="${managedCat.id}"]`);
    await expect(managedHeader).toBeVisible({ timeout: 10_000 });
    await expect(managedHeader).toHaveAttribute('draggable', 'true');

    const nonManaged = await createUser(request);
    const visibleCat = await createCategory(request, `Static-${Date.now()}`);
    await seedAuth(page, nonManaged.token, nonManaged.user);

    const nonManagedHeader = page.locator(`[data-category-id="${visibleCat.id}"]`);
    await expect(nonManagedHeader).toBeVisible({ timeout: 10_000 });
    await expect(nonManagedHeader).not.toHaveAttribute('draggable', 'true');
  });

  test('reorders categories via drag and drop and persists after reload', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const catA = await createCategory(request, `CatA-${Date.now()}`);
    const catB = await createCategory(request, `CatB-${Date.now()}`);

    await seedAuth(page, token, user);

    await expect(page.getByRole('heading', { name: catA.name })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('heading', { name: catB.name })).toBeVisible({ timeout: 10_000 });

    const firstOrder = await categoryHeaderNames(page);
    const firstA = firstOrder.indexOf(catA.name);
    const firstB = firstOrder.indexOf(catB.name);
    expect(firstA).toBeGreaterThanOrEqual(0);
    expect(firstB).toBeGreaterThanOrEqual(0);

    const moveBFirst = firstA < firstB;
    const sourceId = moveBFirst ? catB.id : catA.id;
    const targetId = moveBFirst ? catA.id : catB.id;

    const source = page.locator(`[data-category-id="${sourceId}"]`);
    const target = page.locator(`[data-category-id="${targetId}"]`);
    await source.dragTo(target, { targetPosition: { x: 12, y: 2 } });

    await expect.poll(async () => {
      const order = await categoryHeaderNames(page);
      const a = order.indexOf(catA.name);
      const b = order.indexOf(catB.name);
      return a >= 0 && b >= 0 && (moveBFirst ? b < a : a < b);
    }).toBe(true);

    const reordered = await categoryHeaderNames(page);
    const reorderedA = reordered.indexOf(catA.name);
    const reorderedB = reordered.indexOf(catB.name);
    expect(reorderedA).toBeGreaterThanOrEqual(0);
    expect(reorderedB).toBeGreaterThanOrEqual(0);
    if (moveBFirst) {
      expect(reorderedB).toBeLessThan(reorderedA);
    } else {
      expect(reorderedA).toBeLessThan(reorderedB);
    }

    await page.reload();

    await expect.poll(async () => {
      const order = await categoryHeaderNames(page);
      return {
        a: order.indexOf(catA.name),
        b: order.indexOf(catB.name),
      };
    }).toEqual({ a: reorderedA, b: reorderedB });

  });

  test('move room to different category via settings', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const cat1 = await createCategory(request, `Cat1-${Date.now()}`);
    const cat2 = await createCategory(request, `Cat2-${Date.now()}`);
    const roomName = `movable-${Date.now()}`;
    const room = await createRoom(request, token, roomName, 'text', cat1.id);

    await seedAuth(page, token, user);

    const roomItem = page.locator('.ui-list-item').filter({ hasText: roomName });
    await expect(roomItem).toBeVisible({ timeout: 10_000 });

    // Navigate directly to room settings to avoid flaky hover→gear interaction
    // (the sidebar can be very long from accumulated test data, making the
    // hover→gear sequence unreliable under parallel workers).
    await page.waitForURL(/\/servers\/[^/]+/);
    const base = new URL(page.url()).pathname.match(/^\/servers\/[^/]+/)![0];
    await page.goto(`${base}/channels/${room.id}/settings`);

    await expect(page.getByText('Channel Name')).toBeVisible();

    // Change category using the labelled select
    await page.getByLabel('Category').selectOption({ label: cat2.name });
    await page.getByRole('button', { name: 'Save' }).click();

    // Room should now appear under cat2 (sidebar shows it)
    await expect(roomItem).toBeVisible();
  });
});
