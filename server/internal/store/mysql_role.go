package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type MySQLRoleStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLRoleStore(db *sql.DB, serverID int64) *MySQLRoleStore {
	return &MySQLRoleStore{db: db, serverID: serverID}
}

func (s *MySQLRoleStore) Create(name, color, icon string, position int, displaySeparately, mentionable bool, perms model.RolePermissions) (*model.Role, error) {
	now := time.Now()

	res, err := s.db.Exec(
		`INSERT INTO roles (server_id, name, color, icon, position, display_separately, mentionable, is_system,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
		s.serverID, name, color, icon, position, boolToInt(displaySeparately), boolToInt(mentionable),
		boolToInt(perms.ManageChannels), boolToInt(perms.ManageServerSettings),
		boolToInt(perms.ManageRoles), boolToInt(perms.ManageMessages), now,
	)
	if err != nil {
		return nil, fmt.Errorf("insert role: %w", err)
	}

	autoID, _ := res.LastInsertId()
	id := strconv.FormatInt(autoID, 10)

	return &model.Role{
		ID:                id,
		Name:              name,
		Color:             color,
		Icon:              icon,
		Position:          position,
		DisplaySeparately: displaySeparately,
		Mentionable:       mentionable,
		IsSystem:          false,
		Permissions:       perms,
		CreatedAt:         now,
	}, nil
}

func (s *MySQLRoleStore) Get(id string) (*model.Role, error) {
	r := &model.Role{}
	var displaySep, mention, system, everyone int
	var permCh, permSS, permR, permM int
	err := s.db.QueryRow(
		`SELECT id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, created_at
		 FROM roles WHERE server_id = ? AND id = ?`, s.serverID, id,
	).Scan(&r.ID, &r.Name, &r.Color, &r.Icon, &r.Position, &displaySep, &mention, &system, &everyone,
		&permCh, &permSS, &permR, &permM, &r.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query role: %w", err)
	}
	r.DisplaySeparately = displaySep == 1
	r.Mentionable = mention == 1
	r.IsSystem = system == 1
	r.IsEveryone = everyone == 1
	r.Permissions = model.RolePermissions{
		ManageChannels:       permCh == 1,
		ManageServerSettings: permSS == 1,
		ManageRoles:          permR == 1,
		ManageMessages:       permM == 1,
	}
	return r, nil
}

func (s *MySQLRoleStore) GetByName(name string) (*model.Role, error) {
	r := &model.Role{}
	var displaySep, mention, system, everyone int
	var permCh, permSS, permR, permM int
	err := s.db.QueryRow(
		`SELECT id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, created_at
		 FROM roles WHERE server_id = ? AND name = ?`, s.serverID, name,
	).Scan(&r.ID, &r.Name, &r.Color, &r.Icon, &r.Position, &displaySep, &mention, &system, &everyone,
		&permCh, &permSS, &permR, &permM, &r.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query role by name: %w", err)
	}
	r.DisplaySeparately = displaySep == 1
	r.Mentionable = mention == 1
	r.IsSystem = system == 1
	r.IsEveryone = everyone == 1
	r.Permissions = model.RolePermissions{
		ManageChannels:       permCh == 1,
		ManageServerSettings: permSS == 1,
		ManageRoles:          permR == 1,
		ManageMessages:       permM == 1,
	}
	return r, nil
}

func (s *MySQLRoleStore) List() ([]*model.Role, error) {
	rows, err := s.db.Query(
		`SELECT id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, created_at
		 FROM roles WHERE server_id = ? ORDER BY position ASC`, s.serverID)
	if err != nil {
		return nil, fmt.Errorf("list roles: %w", err)
	}
	defer rows.Close()

	var roles []*model.Role
	for rows.Next() {
		r := &model.Role{}
		var displaySep, mention, system, everyone int
		var permCh, permSS, permR, permM int
		if err := rows.Scan(&r.ID, &r.Name, &r.Color, &r.Icon, &r.Position, &displaySep, &mention, &system, &everyone,
			&permCh, &permSS, &permR, &permM, &r.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan role: %w", err)
		}
		r.DisplaySeparately = displaySep == 1
		r.Mentionable = mention == 1
		r.IsSystem = system == 1
		r.IsEveryone = everyone == 1
		r.Permissions = model.RolePermissions{
			ManageChannels:       permCh == 1,
			ManageServerSettings: permSS == 1,
			ManageRoles:          permR == 1,
			ManageMessages:       permM == 1,
		}
		roles = append(roles, r)
	}
	if roles == nil {
		roles = []*model.Role{}
	}
	return roles, rows.Err()
}

func (s *MySQLRoleStore) Update(role *model.Role) error {
	_, err := s.db.Exec(
		`UPDATE roles SET name=?, color=?, icon=?, position=?, display_separately=?, mentionable=?,
			perm_manage_channels=?, perm_manage_server_settings=?, perm_manage_roles=?, perm_manage_messages=?
		 WHERE server_id=? AND id=?`,
		role.Name, role.Color, role.Icon, role.Position,
		boolToInt(role.DisplaySeparately), boolToInt(role.Mentionable),
		boolToInt(role.Permissions.ManageChannels), boolToInt(role.Permissions.ManageServerSettings),
		boolToInt(role.Permissions.ManageRoles), boolToInt(role.Permissions.ManageMessages),
		s.serverID, role.ID,
	)
	if err != nil {
		return fmt.Errorf("update role: %w", err)
	}
	return nil
}

func (s *MySQLRoleStore) Delete(id string) error {
	var isSystem int
	err := s.db.QueryRow("SELECT is_system FROM roles WHERE server_id = ? AND id = ?", s.serverID, id).Scan(&isSystem)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check system role: %w", err)
	}
	if isSystem == 1 {
		return errors.New("cannot delete system role")
	}

	res, err := s.db.Exec("DELETE FROM roles WHERE server_id = ? AND id = ?", s.serverID, id)
	if err != nil {
		return fmt.Errorf("delete role: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *MySQLRoleStore) Reorder(ids []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare("UPDATE roles SET position = ? WHERE server_id = ? AND id = ?")
	if err != nil {
		return fmt.Errorf("prepare reorder: %w", err)
	}
	defer stmt.Close()

	for i, id := range ids {
		if _, err := stmt.Exec(i, s.serverID, id); err != nil {
			return fmt.Errorf("reorder role %s: %w", id, err)
		}
	}

	return tx.Commit()
}

func (s *MySQLRoleStore) AddMember(roleID, userID string) error {
	var isEveryone int
	err := s.db.QueryRow("SELECT is_everyone FROM roles WHERE server_id = ? AND id = ?", s.serverID, roleID).Scan(&isEveryone)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check everyone role: %w", err)
	}
	if isEveryone == 1 {
		return errors.New("cannot add members to everyone role")
	}

	_, err = s.db.Exec(
		"INSERT IGNORE INTO role_members (server_id, role_id, user_id) VALUES (?, ?, ?)",
		s.serverID, roleID, userID,
	)
	if err != nil {
		return fmt.Errorf("add role member: %w", err)
	}
	return nil
}

func (s *MySQLRoleStore) RemoveMember(roleID, userID string) error {
	var isEveryone int
	err := s.db.QueryRow("SELECT is_everyone FROM roles WHERE server_id = ? AND id = ?", s.serverID, roleID).Scan(&isEveryone)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check everyone role: %w", err)
	}
	if isEveryone == 1 {
		return errors.New("cannot remove members from everyone role")
	}

	res, err := s.db.Exec(
		"DELETE FROM role_members WHERE server_id = ? AND role_id = ? AND user_id = ?",
		s.serverID, roleID, userID,
	)
	if err != nil {
		return fmt.Errorf("remove role member: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *MySQLRoleStore) GetMembers(roleID string) ([]string, error) {
	rows, err := s.db.Query("SELECT user_id FROM role_members WHERE server_id = ? AND role_id = ?", s.serverID, roleID)
	if err != nil {
		return nil, fmt.Errorf("get role members: %w", err)
	}
	defer rows.Close()

	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, fmt.Errorf("scan role member: %w", err)
		}
		ids = append(ids, id)
	}
	if ids == nil {
		ids = []string{}
	}
	return ids, rows.Err()
}

func (s *MySQLRoleStore) GetRolesForUser(userID string) ([]*model.UserRole, error) {
	rows, err := s.db.Query(
		`SELECT r.id, r.name, r.color, r.icon, r.position
		 FROM roles r
		 JOIN role_members rm ON rm.role_id = r.id
		 WHERE r.server_id = ? AND rm.user_id = ?
		 UNION
		 SELECT r.id, r.name, r.color, r.icon, r.position
		 FROM roles r WHERE r.server_id = ? AND r.is_everyone = 1
		 ORDER BY position ASC`, s.serverID, userID, s.serverID,
	)
	if err != nil {
		return nil, fmt.Errorf("get roles for user: %w", err)
	}
	defer rows.Close()

	var roles []*model.UserRole
	for rows.Next() {
		ur := &model.UserRole{}
		if err := rows.Scan(&ur.ID, &ur.Name, &ur.Color, &ur.Icon, &ur.Position); err != nil {
			return nil, fmt.Errorf("scan user role: %w", err)
		}
		roles = append(roles, ur)
	}
	if roles == nil {
		roles = []*model.UserRole{}
	}
	return roles, rows.Err()
}

func (s *MySQLRoleStore) GetRolesForUsers(userIDs []string) (map[string][]*model.UserRole, error) {
	if len(userIDs) == 0 {
		return map[string][]*model.UserRole{}, nil
	}

	placeholders := make([]string, len(userIDs))
	args := make([]interface{}, 0, len(userIDs)+1)
	args = append(args, s.serverID)
	for i, id := range userIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}

	query := fmt.Sprintf(
		`SELECT rm.user_id, r.id, r.name, r.color, r.icon, r.position
		 FROM roles r
		 JOIN role_members rm ON rm.role_id = r.id
		 WHERE r.server_id = ? AND rm.user_id IN (%s)
		 ORDER BY r.position ASC`,
		strings.Join(placeholders, ","),
	)

	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("get roles for users: %w", err)
	}
	defer rows.Close()

	result := make(map[string][]*model.UserRole)
	for rows.Next() {
		var userID string
		ur := &model.UserRole{}
		if err := rows.Scan(&userID, &ur.ID, &ur.Name, &ur.Color, &ur.Icon, &ur.Position); err != nil {
			return nil, fmt.Errorf("scan user role: %w", err)
		}
		result[userID] = append(result[userID], ur)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	evRows, err := s.db.Query(`SELECT id, name, color, icon, position FROM roles WHERE server_id = ? AND is_everyone = 1 ORDER BY position ASC`, s.serverID)
	if err != nil {
		return nil, fmt.Errorf("get everyone roles: %w", err)
	}
	defer evRows.Close()

	var everyoneRoles []*model.UserRole
	for evRows.Next() {
		ur := &model.UserRole{}
		if err := evRows.Scan(&ur.ID, &ur.Name, &ur.Color, &ur.Icon, &ur.Position); err != nil {
			return nil, fmt.Errorf("scan everyone role: %w", err)
		}
		everyoneRoles = append(everyoneRoles, ur)
	}
	if err := evRows.Err(); err != nil {
		return nil, err
	}

	for _, id := range userIDs {
		result[id] = append(result[id], everyoneRoles...)
	}

	return result, nil
}

func (s *MySQLRoleStore) UserHasPermission(userID string, permission string) (bool, error) {
	var col string
	switch permission {
	case "manage_channels":
		col = "perm_manage_channels"
	case "manage_server_settings":
		col = "perm_manage_server_settings"
	case "manage_roles":
		col = "perm_manage_roles"
	case "manage_messages":
		col = "perm_manage_messages"
	default:
		return false, fmt.Errorf("unknown permission: %s", permission)
	}

	query := fmt.Sprintf(
		`SELECT COUNT(*) FROM roles r
		 LEFT JOIN role_members rm ON rm.role_id = r.id AND rm.user_id = ?
		 WHERE r.server_id = ? AND (rm.user_id IS NOT NULL OR r.is_everyone = 1)
		 AND r.%s = 1`, col,
	)

	var count int
	err := s.db.QueryRow(query, userID, s.serverID).Scan(&count)
	if err != nil {
		return false, fmt.Errorf("check permission: %w", err)
	}
	return count > 0, nil
}

func (s *MySQLRoleStore) MemberCount(roleID string) (int, error) {
	var count int
	err := s.db.QueryRow("SELECT COUNT(*) FROM role_members WHERE server_id = ? AND role_id = ?", s.serverID, roleID).Scan(&count)
	if err != nil {
		return 0, fmt.Errorf("count role members: %w", err)
	}
	return count, nil
}
