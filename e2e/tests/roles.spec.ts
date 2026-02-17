import { test, expect } from '@playwright/test';
import { createUser, seedAuth } from '../helpers/auth';
import {
  listRoles, createRole, updateRole, deleteRole,
  addRoleMember, removeRoleMember, listRoleMembers,
} from '../helpers/api';

test.describe('Roles API', () => {
  test('list roles returns the default Super Admin role', async ({ request }) => {
    const { token } = await createUser(request);
    const roles = await listRoles(request, token);

    expect(roles.length).toBeGreaterThanOrEqual(1);
    const superAdmin = roles.find((r) => r.isSystem);
    expect(superAdmin).toBeTruthy();
    expect(superAdmin!.name).toBe('Super Admin');
    expect(superAdmin!.permissions.manageRoles).toBe(true);
  });

  test('create, update, and delete a role', async ({ request }) => {
    const { user, token } = await createUser(request);

    // Grant Super Admin so we have manage_roles
    const roles = await listRoles(request, token);
    const superAdmin = roles.find((r) => r.isSystem)!;
    await addRoleMember(request, token, superAdmin.id, user.id);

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
    const roles = await listRoles(request, token);
    const superAdmin = roles.find((r) => r.isSystem)!;
    await addRoleMember(request, token, superAdmin.id, user.id);

    const res = await request.delete(`http://localhost:8091/api/roles/${superAdmin.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status()).toBe(403);
  });

  test('role member management', async ({ request }) => {
    const { user: admin, token: adminToken } = await createUser(request);
    const { user: member } = await createUser(request);

    // Grant admin Super Admin role
    const roles = await listRoles(request, adminToken);
    const superAdmin = roles.find((r) => r.isSystem)!;
    await addRoleMember(request, adminToken, superAdmin.id, admin.id);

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
    const res = await request.post('http://localhost:8091/api/roles', {
      headers: { Authorization: `Bearer ${token}` },
      data: { name: 'Unauthorized' },
    });
    expect(res.status()).toBe(403);
  });
});

test.describe('Roles UI', () => {
  test('opens roles settings panel from dropdown', async ({ page, request }) => {
    const { user, token } = await createUser(request);

    // Grant Super Admin so we have manage_roles
    const roles = await listRoles(request, token);
    const superAdmin = roles.find((r) => r.isSystem)!;
    await addRoleMember(request, token, superAdmin.id, user.id);

    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Open server name dropdown
    await page.locator('button.ui-list-item:has(h1)').click();
    await page.getByRole('button', { name: 'Roles' }).click();

    // Roles panel should be visible with the Super Admin role
    await expect(page.getByText('Super Admin')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByText('+ Create Role')).toBeVisible();
  });

  test('creates a role via UI', async ({ page, request }) => {
    const { user, token } = await createUser(request);

    const roles = await listRoles(request, token);
    const superAdmin = roles.find((r) => r.isSystem)!;
    await addRoleMember(request, token, superAdmin.id, user.id);

    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Navigate to roles settings
    await page.locator('button.ui-list-item:has(h1)').click();
    await page.getByRole('button', { name: 'Roles' }).click();
    await expect(page.getByText('+ Create Role')).toBeVisible({ timeout: 5_000 });

    // Create a new role
    await page.getByText('+ Create Role').click();

    // "New Role" should appear and be selected
    await expect(page.getByDisplayValue('New Role')).toBeVisible({ timeout: 5_000 });
  });

  test('roles menu item hidden without permission', async ({ page, request }) => {
    const { user, token } = await createUser(request);
    await seedAuth(page, token, user);

    await expect(
      page.getByRole('heading', { name: /text channels/i })
    ).toBeVisible({ timeout: 10_000 });

    // Open the server name dropdown
    await page.locator('button.ui-list-item:has(h1)').click();

    // Roles button should NOT be visible
    await expect(
      page.getByRole('button', { name: 'Roles' })
    ).not.toBeVisible();
  });
});
