import { test, expect } from '@playwright/test';
import { createUser, seedAuth, API_BASE } from '../helpers/auth';
import {
  listRoles, createRole, updateRole, deleteRole,
  addRoleMember, removeRoleMember, listRoleMembers,
  grantSuperAdmin, getAdminToken,
} from '../helpers/api';

test.describe('Roles API', () => {
  test('list roles returns the default Super Admin role', async ({ request }) => {
    const { token } = await createUser(request);
    const roles = await listRoles(request, token);

    expect(roles.length).toBeGreaterThanOrEqual(2);
    const superAdmin = roles.find((r) => r.isSystem && !r.isEveryone);
    expect(superAdmin).toBeTruthy();
    expect(superAdmin!.name).toBe('Super Admin');
    expect(superAdmin!.permissions.manageRoles).toBe(true);
    expect(superAdmin!.permissions.manageEmojis).toBe(true);
  });

  test('list roles returns the Everyone role', async ({ request }) => {
    const { token } = await createUser(request);
    const roles = await listRoles(request, token);

    const everyone = roles.find((r) => r.isEveryone);
    expect(everyone).toBeTruthy();
    expect(everyone!.name).toBe('Everyone');
    expect(everyone!.isSystem).toBe(true);
  });

  test('create, update, and delete a role', async ({ request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    // Create
    const role = await createRole(request, token, {
      name: 'Tester',
      color: '#3498db',
      icon: '🧪',
      permissions: { manageMessages: true },
    });
    expect(role.name).toBe('Tester');
    expect(role.color).toBe('#3498db');
    expect(role.icon).toBe('🧪');
    expect(role.permissions.manageMessages).toBe(true);
    expect(role.permissions.manageChannels).toBe(false);

    // Update
    const updated = await updateRole(request, token, role.id, {
      name: 'Senior Tester',
      color: '#e74c3c',
    });
    expect(updated.name).toBe('Senior Tester');
    expect(updated.color).toBe('#e74c3c');
    expect(updated.icon).toBe('🧪');

    // Delete
    await deleteRole(request, token, role.id);
    const afterDelete = await listRoles(request, token);
    expect(afterDelete.find((r) => r.id === role.id)).toBeUndefined();
  });

  test('cannot delete system role', async ({ request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const roles = await listRoles(request, token);
    const superAdmin = roles.find((r) => r.isSystem && !r.isEveryone)!;

    const res = await request.delete(`${API_BASE}/api/roles/${superAdmin.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(403);
  });

  test('role member management', async ({ request }) => {
    const { user: admin, token: adminToken } = await createUser(request);
    const { user: member } = await createUser(request);
    await grantSuperAdmin(request, admin.id);

    // Create a role and add member
    const role = await createRole(request, adminToken, { name: 'Members' });
    await addRoleMember(request, adminToken, role.id, member.id);

    let members = await listRoleMembers(request, adminToken, role.id);
    expect(members).toContain(member.id);

    // Remove member
    await removeRoleMember(request, adminToken, role.id, member.id);
    members = await listRoleMembers(request, adminToken, role.id);
    expect(members).not.toContain(member.id);
  });

  test('user without manage_roles cannot create role', async ({ request }) => {
    const { token } = await createUser(request);

    // This user has no roles, so no permissions
    const res = await request.post(`${API_BASE}/api/roles`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { name: 'Unauthorized' },
    });
    expect(res.status()).toBe(403);
  });

  test('cannot add member to Everyone role', async ({ request }) => {
    const { user: admin, token: adminToken } = await createUser(request);
    const { user: member } = await createUser(request);
    await grantSuperAdmin(request, admin.id);

    const roles = await listRoles(request, adminToken);
    const everyone = roles.find((r) => r.isEveryone)!;

    const res = await request.post(`${API_BASE}/api/roles/${everyone.id}/members`, {
      headers: { Authorization: `Bearer ${adminToken}` },
      data: { userId: member.id },
    });
    expect(res.status()).toBe(400);
  });

  test('cannot remove member from Everyone role', async ({ request }) => {
    const { user: admin, token: adminToken } = await createUser(request);
    const { user: member } = await createUser(request);
    await grantSuperAdmin(request, admin.id);

    const roles = await listRoles(request, adminToken);
    const everyone = roles.find((r) => r.isEveryone)!;

    const res = await request.delete(`${API_BASE}/api/roles/${everyone.id}/members/${member.id}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(res.status()).toBe(400);
  });

  test('cannot delete Everyone role', async ({ request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    const roles = await listRoles(request, token);
    const everyone = roles.find((r) => r.isEveryone)!;

    const res = await request.delete(`${API_BASE}/api/roles/${everyone.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(403);
  });
});

test.describe('Roles UI', () => {
  test('opens roles settings panel from dropdown', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Open server name dropdown — retry if menu closes due to parallel re-renders
    await expect(async () => {
      const menuItem = page.getByRole('menuitem', { name: 'Roles' });
      if (!await menuItem.isVisible().catch(() => false)) {
        await page.locator('button.ui-list-item:has(h1)').click();
      }
      await menuItem.click({ timeout: 2_000 });
      await expect(page.getByText('Super Admin').first()).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 10_000 });

    // Roles panel should be visible
    await expect(page.getByText('+ Create Role')).toBeVisible();
  });

  test('creates a role via UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await grantSuperAdmin(request, user.id);

    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Navigate to roles settings — retry if menu closes due to parallel re-renders
    await expect(async () => {
      const menuItem = page.getByRole('menuitem', { name: 'Roles' });
      if (!await menuItem.isVisible().catch(() => false)) {
        await page.locator('button.ui-list-item:has(h1)').click();
      }
      await menuItem.click({ timeout: 2_000 });
      await expect(page.getByText('+ Create Role')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 10_000 });

    // Create a new role
    await page.getByText('+ Create Role').click();

    // "New Role" should appear and be selected
    await expect(page.locator('input[maxlength="64"]')).toHaveValue('New Role', {});
  });

  test('roles menu item hidden without permission', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Open the server name dropdown
    await page.locator('button.ui-list-item:has(h1)').click();

    // Roles menu item should NOT be visible
    await expect(
      page.getByRole('menuitem', { name: 'Roles' })
    ).not.toBeVisible();
  });
});
