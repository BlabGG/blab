package store

import (
	"testing"

	"github.com/dlett/blab/server/internal/model"
)

func TestRoleCreate(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	perms := model.RolePermissions{
		ManageChannels:       true,
		ManageServerSettings: false,
		ManageRoles:          true,
		ManageMessages:       false,
		ManageEmojis:         true,
	}
	role, err := s.Create(testCtx, "Admin", "#ff0000", "⭐", 0, true, false, perms)
	if err != nil {
		t.Fatalf("create role: %v", err)
	}
	if role.ID != "role_1" {
		t.Errorf("want id role_1, got %s", role.ID)
	}
	if role.Name != "Admin" {
		t.Errorf("want name Admin, got %s", role.Name)
	}
	if role.Color != "#ff0000" {
		t.Errorf("want color #ff0000, got %s", role.Color)
	}
	if role.Icon != "⭐" {
		t.Errorf("want icon ⭐, got %s", role.Icon)
	}
	if !role.DisplaySeparately {
		t.Error("want displaySeparately true, got false")
	}
	if role.Mentionable {
		t.Error("want mentionable false, got true")
	}
	if role.IsSystem {
		t.Error("want isSystem false, got true")
	}
	if !role.Permissions.ManageChannels {
		t.Error("want manageChannels true")
	}
	if role.Permissions.ManageServerSettings {
		t.Error("want manageServerSettings false")
	}
	if !role.Permissions.ManageEmojis {
		t.Error("want manageEmojis true")
	}
}

func TestRoleGet(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	created, _ := s.Create(testCtx, "Moderator", "#00ff00", "", 1, false, true, model.RolePermissions{ManageMessages: true})
	got, err := s.Get(testCtx, created.ID)
	if err != nil {
		t.Fatalf("get role: %v", err)
	}
	if got.Name != "Moderator" {
		t.Errorf("want name Moderator, got %s", got.Name)
	}
	if !got.Mentionable {
		t.Error("want mentionable true, got false")
	}
	if !got.Permissions.ManageMessages {
		t.Error("want manageMessages true")
	}
}

func TestRoleGetNotFound(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	_, err := s.Get(testCtx, "role_nonexistent")
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound, got %v", err)
	}
}

func TestRoleList(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	s.Create(testCtx, "B", "", "", 1, false, false, model.RolePermissions{})
	s.Create(testCtx, "A", "", "", 0, false, false, model.RolePermissions{})

	roles, err := s.List(testCtx)
	if err != nil {
		t.Fatalf("list roles: %v", err)
	}
	if len(roles) != 2 {
		t.Fatalf("want 2 roles, got %d", len(roles))
	}
	// Should be ordered by position
	if roles[0].Name != "A" {
		t.Errorf("want first role A (position 0), got %s", roles[0].Name)
	}
	if roles[1].Name != "B" {
		t.Errorf("want second role B (position 1), got %s", roles[1].Name)
	}
}

func TestRoleListEmpty(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	roles, err := s.List(testCtx)
	if err != nil {
		t.Fatalf("list empty: %v", err)
	}
	if len(roles) != 0 {
		t.Errorf("want 0 roles, got %d", len(roles))
	}
}

func TestRoleUpdate(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	role, _ := s.Create(testCtx, "Old Name", "#000", "", 0, false, false, model.RolePermissions{})
	role.Name = "New Name"
	role.Color = "#fff"
	role.Permissions.ManageRoles = true

	if err := s.Update(testCtx, role); err != nil {
		t.Fatalf("update role: %v", err)
	}

	got, _ := s.Get(testCtx, role.ID)
	if got.Name != "New Name" {
		t.Errorf("want name New Name, got %s", got.Name)
	}
	if got.Color != "#fff" {
		t.Errorf("want color #fff, got %s", got.Color)
	}
	if !got.Permissions.ManageRoles {
		t.Error("want manageRoles true after update")
	}
}

func TestRoleDelete(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	role, _ := s.Create(testCtx, "ToDelete", "", "", 0, false, false, model.RolePermissions{})
	if err := s.Delete(testCtx, role.ID); err != nil {
		t.Fatalf("delete role: %v", err)
	}
	_, err := s.Get(testCtx, role.ID)
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound after delete, got %v", err)
	}
}

func TestRoleDeleteNotFound(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	err := s.Delete(testCtx, "role_nonexistent")
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound, got %v", err)
	}
}

func TestRoleDeleteSystemRoleForbidden(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	// Insert a system role directly
	db.Exec(
		`INSERT INTO role_seq (id, value) VALUES (1, 1) ON CONFLICT(id) DO UPDATE SET value = 1`,
	)
	db.Exec(
		`INSERT INTO roles (id, name, is_system, perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, perm_manage_emojis)
		 VALUES ('role_sys', 'Super Admin', 1, 1, 1, 1, 1, 1)`,
	)

	err := s.Delete(testCtx, "role_sys")
	if err == nil {
		t.Fatal("expected error deleting system role, got nil")
	}
	if err.Error() != "cannot delete system role" {
		t.Errorf("want 'cannot delete system role', got %v", err)
	}
}

func TestRoleReorder(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	r1, _ := s.Create(testCtx, "A", "", "", 0, false, false, model.RolePermissions{})
	r2, _ := s.Create(testCtx, "B", "", "", 1, false, false, model.RolePermissions{})

	if err := s.Reorder(testCtx, []string{r2.ID, r1.ID}); err != nil {
		t.Fatalf("reorder: %v", err)
	}

	roles, _ := s.List(testCtx)
	if roles[0].ID != r2.ID {
		t.Errorf("want first %s, got %s", r2.ID, roles[0].ID)
	}
	if roles[0].Position != 0 {
		t.Errorf("want position 0, got %d", roles[0].Position)
	}
	if roles[1].ID != r1.ID {
		t.Errorf("want second %s, got %s", r1.ID, roles[1].ID)
	}
}

func TestRoleMemberAddAndList(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u1, _ := us.Create(testCtx, "alice", "hash")
	u2, _ := us.Create(testCtx, "bob", "hash")
	role, _ := rs.Create(testCtx, "Testers", "", "", 0, false, false, model.RolePermissions{})

	rs.AddMember(testCtx, role.ID, u1.ID)
	rs.AddMember(testCtx, role.ID, u2.ID)

	members, err := rs.GetMembers(testCtx, role.ID)
	if err != nil {
		t.Fatalf("get members: %v", err)
	}
	if len(members) != 2 {
		t.Fatalf("want 2 members, got %d", len(members))
	}
}

func TestRoleMemberAddIdempotent(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := us.Create(testCtx, "alice", "hash")
	role, _ := rs.Create(testCtx, "Dup", "", "", 0, false, false, model.RolePermissions{})

	rs.AddMember(testCtx, role.ID, u.ID)
	rs.AddMember(testCtx, role.ID, u.ID) // should not error

	members, _ := rs.GetMembers(testCtx, role.ID)
	if len(members) != 1 {
		t.Errorf("want 1 member after duplicate add, got %d", len(members))
	}
}

func TestRoleMemberRemove(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := us.Create(testCtx, "alice", "hash")
	role, _ := rs.Create(testCtx, "Rm", "", "", 0, false, false, model.RolePermissions{})
	rs.AddMember(testCtx, role.ID, u.ID)

	if err := rs.RemoveMember(testCtx, role.ID, u.ID); err != nil {
		t.Fatalf("remove member: %v", err)
	}

	members, _ := rs.GetMembers(testCtx, role.ID)
	if len(members) != 0 {
		t.Errorf("want 0 members after remove, got %d", len(members))
	}
}

func TestRoleMemberRemoveNotFound(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)

	rs.Create(testCtx, "Empty", "", "", 0, false, false, model.RolePermissions{})
	err := rs.RemoveMember(testCtx, "role_1", "user_nonexistent")
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound, got %v", err)
	}
}

func TestGetRolesForUser(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := us.Create(testCtx, "alice", "hash")
	r1, _ := rs.Create(testCtx, "Admin", "#ff0000", "⭐", 0, true, false, model.RolePermissions{ManageChannels: true})
	r2, _ := rs.Create(testCtx, "Mod", "#00ff00", "", 1, false, true, model.RolePermissions{ManageMessages: true})
	rs.AddMember(testCtx, r1.ID, u.ID)
	rs.AddMember(testCtx, r2.ID, u.ID)

	roles, err := rs.GetRolesForUser(testCtx, u.ID)
	if err != nil {
		t.Fatalf("get roles for user: %v", err)
	}
	if len(roles) != 2 {
		t.Fatalf("want 2 roles, got %d", len(roles))
	}
	if roles[0].Name != "Admin" {
		t.Errorf("want first role Admin, got %s", roles[0].Name)
	}
	if roles[0].Color != "#ff0000" {
		t.Errorf("want color #ff0000, got %s", roles[0].Color)
	}
}

func TestGetRolesForUsers(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u1, _ := us.Create(testCtx, "alice", "hash")
	u2, _ := us.Create(testCtx, "bob", "hash")
	role, _ := rs.Create(testCtx, "Team", "", "", 0, false, false, model.RolePermissions{})
	rs.AddMember(testCtx, role.ID, u1.ID)

	result, err := rs.GetRolesForUsers(testCtx, []string{u1.ID, u2.ID})
	if err != nil {
		t.Fatalf("get roles for users: %v", err)
	}
	if len(result[u1.ID]) != 1 {
		t.Errorf("want 1 role for alice, got %d", len(result[u1.ID]))
	}
	if len(result[u2.ID]) != 0 {
		t.Errorf("want 0 roles for bob, got %d", len(result[u2.ID]))
	}
}

func TestGetRolesForUsersEmpty(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)

	result, err := rs.GetRolesForUsers(testCtx, []string{})
	if err != nil {
		t.Fatalf("get roles for empty users: %v", err)
	}
	if len(result) != 0 {
		t.Errorf("want empty map, got %d entries", len(result))
	}
}

func TestUserHasPermission(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := us.Create(testCtx, "permuser", "hash")
	role, _ := rs.Create(testCtx, "Mod", "", "", 0, false, false, model.RolePermissions{
		ManageChannels: false,
		ManageMessages: true,
		ManageEmojis:   true,
	})
	rs.AddMember(testCtx, role.ID, u.ID)

	has, err := rs.UserHasPermission(testCtx, u.ID, "manage_messages")
	if err != nil {
		t.Fatalf("check permission: %v", err)
	}
	if !has {
		t.Error("want manage_messages true")
	}

	has, err = rs.UserHasPermission(testCtx, u.ID, "manage_channels")
	if err != nil {
		t.Fatalf("check permission: %v", err)
	}
	if has {
		t.Error("want manage_channels false")
	}

	has, err = rs.UserHasPermission(testCtx, u.ID, "manage_emojis")
	if err != nil {
		t.Fatalf("check permission: %v", err)
	}
	if !has {
		t.Error("want manage_emojis true")
	}
}

func TestUserHasPermissionNoRoles(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := us.Create(testCtx, "noroles", "hash")

	has, _ := rs.UserHasPermission(testCtx, u.ID, "manage_roles")
	if has {
		t.Error("want false for user with no roles")
	}
}

func TestMemberCount(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	u1, _ := us.Create(testCtx, "a", "h")
	u2, _ := us.Create(testCtx, "b", "h")
	role, _ := rs.Create(testCtx, "Counted", "", "", 0, false, false, model.RolePermissions{})

	count, _ := rs.MemberCount(testCtx, role.ID)
	if count != 0 {
		t.Errorf("want 0, got %d", count)
	}

	rs.AddMember(testCtx, role.ID, u1.ID)
	rs.AddMember(testCtx, role.ID, u2.ID)

	count, _ = rs.MemberCount(testCtx, role.ID)
	if count != 2 {
		t.Errorf("want 2, got %d", count)
	}
}

func TestGetByName(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	s.Create(testCtx, "Admin", "#ff0000", "", 0, false, false, model.RolePermissions{ManageRoles: true})

	role, err := s.GetByName(testCtx, "Admin")
	if err != nil {
		t.Fatalf("get by name: %v", err)
	}
	if role.Name != "Admin" {
		t.Errorf("want Admin, got %s", role.Name)
	}
	if !role.Permissions.ManageRoles {
		t.Error("want manageRoles true")
	}
}

func TestGetByNameNotFound(t *testing.T) {
	db := setupTestDB(t)
	s := NewRoleStore(db)

	_, err := s.GetByName(testCtx, "Nonexistent")
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound, got %v", err)
	}
}

func TestGetRolesForUserIncludesEveryone(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	// Insert everyone role manually
	db.Exec(`INSERT INTO roles (id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
		perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages)
		VALUES ('role_everyone', 'Everyone', '', '', 999, 0, 0, 1, 1, 0, 0, 0, 0)`)

	u, _ := us.Create(testCtx, "alice", "hash")

	// User has no explicit roles
	roles, err := rs.GetRolesForUser(testCtx, u.ID)
	if err != nil {
		t.Fatalf("get roles for user: %v", err)
	}
	if len(roles) != 1 {
		t.Fatalf("want 1 role (everyone), got %d", len(roles))
	}
	if roles[0].ID != "role_everyone" {
		t.Errorf("want role_everyone, got %s", roles[0].ID)
	}
}

func TestUserHasPermissionViaEveryone(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	// Insert everyone role with manage_messages permission
	db.Exec(`INSERT INTO roles (id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
		perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages)
		VALUES ('role_everyone', 'Everyone', '', '', 999, 0, 0, 1, 1, 0, 0, 0, 1)`)

	u, _ := us.Create(testCtx, "bob", "hash")

	// User has no explicit roles, but everyone role grants manage_messages
	has, err := rs.UserHasPermission(testCtx, u.ID, "manage_messages")
	if err != nil {
		t.Fatalf("check permission: %v", err)
	}
	if !has {
		t.Error("want manage_messages true via everyone role")
	}

	// manage_channels is not granted
	has, err = rs.UserHasPermission(testCtx, u.ID, "manage_channels")
	if err != nil {
		t.Fatalf("check permission: %v", err)
	}
	if has {
		t.Error("want manage_channels false")
	}
}

func TestAddMemberToEveryoneRoleFails(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	db.Exec(`INSERT INTO roles (id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
		perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages)
		VALUES ('role_everyone', 'Everyone', '', '', 999, 0, 0, 1, 1, 0, 0, 0, 0)`)

	u, _ := us.Create(testCtx, "carol", "hash")

	err := rs.AddMember(testCtx, "role_everyone", u.ID)
	if err == nil {
		t.Fatal("expected error adding member to everyone role, got nil")
	}
	if err.Error() != "cannot add members to everyone role" {
		t.Errorf("want 'cannot add members to everyone role', got %v", err)
	}
}

func TestRemoveMemberFromEveryoneRoleFails(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)
	us := NewUserStore(db, func(k string) string { return "/" + k })

	db.Exec(`INSERT INTO roles (id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
		perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages)
		VALUES ('role_everyone', 'Everyone', '', '', 999, 0, 0, 1, 1, 0, 0, 0, 0)`)

	u, _ := us.Create(testCtx, "dave", "hash")

	err := rs.RemoveMember(testCtx, "role_everyone", u.ID)
	if err == nil {
		t.Fatal("expected error removing member from everyone role, got nil")
	}
	if err.Error() != "cannot remove members from everyone role" {
		t.Errorf("want 'cannot remove members from everyone role', got %v", err)
	}
}

func TestEveryoneRoleCannotBeDeleted(t *testing.T) {
	db := setupTestDB(t)
	rs := NewRoleStore(db)

	db.Exec(`INSERT INTO roles (id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
		perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages)
		VALUES ('role_everyone', 'Everyone', '', '', 999, 0, 0, 1, 1, 0, 0, 0, 0)`)

	err := rs.Delete(testCtx, "role_everyone")
	if err == nil {
		t.Fatal("expected error deleting everyone role, got nil")
	}
	if err.Error() != "cannot delete system role" {
		t.Errorf("want 'cannot delete system role', got %v", err)
	}
}
