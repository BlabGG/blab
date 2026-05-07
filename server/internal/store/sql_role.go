package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type roleStore struct{ d *DB }

func NewRoleStore(d *DB) RoleStore { return &roleStore{d: d} }

func scanRole(row interface {
	Scan(dest ...interface{}) error
}) (*model.Role, error) {
	r := &model.Role{}
	var displaySep, mention, system, everyone int
	var permCh, permSS, permR, permM, permE int
	err := row.Scan(&r.ID, &r.Name, &r.Color, &r.Icon, &r.Position, &displaySep, &mention, &system, &everyone,
		&permCh, &permSS, &permR, &permM, &permE, &r.CreatedAt)
	if err != nil {
		return nil, err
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
		ManageEmojis:         permE == 1,
	}
	return r, nil
}

const roleColumns = `id, name, color, icon, position, display_separately, mentionable, is_system, is_everyone,
	perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, perm_manage_emojis, created_at`

func (s *roleStore) Create(ctx context.Context, name, color, icon string, position int, displaySeparately, mentionable bool, perms model.RolePermissions) (*model.Role, error) {
	id, err := s.d.nextID(ctx, s.d, "role_seq", "role")
	if err != nil {
		return nil, fmt.Errorf("next role id: %w", err)
	}
	now := time.Now()

	var query string
	var args []interface{}
	if s.d.multi() {
		query = `INSERT INTO roles (server_id, name, color, icon, position, display_separately, mentionable, is_system,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, perm_manage_emojis, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
		args = []interface{}{s.d.ServerID, name, color, icon, position, boolToInt(displaySeparately), boolToInt(mentionable),
			boolToInt(perms.ManageChannels), boolToInt(perms.ManageServerSettings),
			boolToInt(perms.ManageRoles), boolToInt(perms.ManageMessages), boolToInt(perms.ManageEmojis), now}
	} else {
		query = `INSERT INTO roles (id, server_id, name, color, icon, position, display_separately, mentionable, is_system,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, perm_manage_emojis, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)`
		args = []interface{}{id, s.d.ServerID, name, color, icon, position, boolToInt(displaySeparately), boolToInt(mentionable),
			boolToInt(perms.ManageChannels), boolToInt(perms.ManageServerSettings),
			boolToInt(perms.ManageRoles), boolToInt(perms.ManageMessages), boolToInt(perms.ManageEmojis), now}
	}
	res, err := s.d.ExecContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("insert role: %w", err)
	}
	finalID := s.d.idFromResult(res, id)
	return &model.Role{
		ID: finalID, Name: name, Color: color, Icon: icon, Position: position,
		DisplaySeparately: displaySeparately, Mentionable: mentionable,
		IsSystem: false, Permissions: perms, CreatedAt: now,
	}, nil
}

func (s *roleStore) Get(ctx context.Context, id string) (*model.Role, error) {
	filt, args := s.d.serverFilter()
	args = append(args, id)
	r, err := scanRole(s.d.QueryRowContext(ctx, "SELECT "+roleColumns+" FROM roles WHERE "+filt+"id = ?", args...))
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query role: %w", err)
	}
	return r, nil
}

func (s *roleStore) GetByName(ctx context.Context, name string) (*model.Role, error) {
	filt, args := s.d.serverFilter()
	args = append(args, name)
	r, err := scanRole(s.d.QueryRowContext(ctx, "SELECT "+roleColumns+" FROM roles WHERE "+filt+"name = ?", args...))
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query role by name: %w", err)
	}
	return r, nil
}

func (s *roleStore) List(ctx context.Context) ([]*model.Role, error) {
	where, args := s.d.serverWhere()
	rows, err := s.d.QueryContext(ctx, "SELECT "+roleColumns+" FROM roles "+where+" ORDER BY position ASC", args...)
	if err != nil {
		return nil, fmt.Errorf("list roles: %w", err)
	}
	defer rows.Close()
	var roles []*model.Role
	for rows.Next() {
		r, err := scanRole(rows)
		if err != nil {
			return nil, fmt.Errorf("scan role: %w", err)
		}
		roles = append(roles, r)
	}
	if roles == nil {
		roles = []*model.Role{}
	}
	return roles, rows.Err()
}

func (s *roleStore) Update(ctx context.Context, role *model.Role) error {
	filt, fArgs := s.d.serverFilter()
	args := []interface{}{
		role.Name, role.Color, role.Icon, role.Position,
		boolToInt(role.DisplaySeparately), boolToInt(role.Mentionable),
		boolToInt(role.Permissions.ManageChannels), boolToInt(role.Permissions.ManageServerSettings),
		boolToInt(role.Permissions.ManageRoles), boolToInt(role.Permissions.ManageMessages), boolToInt(role.Permissions.ManageEmojis),
	}
	args = append(args, fArgs...)
	args = append(args, role.ID)
	_, err := s.d.ExecContext(ctx,
		`UPDATE roles SET name=?, color=?, icon=?, position=?, display_separately=?, mentionable=?,
			perm_manage_channels=?, perm_manage_server_settings=?, perm_manage_roles=?, perm_manage_messages=?, perm_manage_emojis=?
		 WHERE `+filt+`id=?`, args...)
	if err != nil {
		return fmt.Errorf("update role: %w", err)
	}
	return nil
}

func (s *roleStore) Delete(ctx context.Context, id string) error {
	filt, fArgs := s.d.serverFilter()
	checkArgs := append(append([]interface{}{}, fArgs...), id)
	var isSystem int
	err := s.d.QueryRowContext(ctx, "SELECT is_system FROM roles WHERE "+filt+"id = ?", checkArgs...).Scan(&isSystem)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check system role: %w", err)
	}
	if isSystem == 1 {
		return errors.New("cannot delete system role")
	}
	delArgs := append(append([]interface{}{}, fArgs...), id)
	res, err := s.d.ExecContext(ctx, "DELETE FROM roles WHERE "+filt+"id = ?", delArgs...)
	if err != nil {
		return fmt.Errorf("delete role: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *roleStore) Reorder(ctx context.Context, ids []string) error {
	tx, err := s.d.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback()
	stmt, err := tx.PrepareContext(ctx, "UPDATE roles SET position = ? WHERE server_id = ? AND id = ?")
	if err != nil {
		return fmt.Errorf("prepare reorder: %w", err)
	}
	defer stmt.Close()
	for i, id := range ids {
		if _, err := stmt.ExecContext(ctx, i, s.d.ServerID, id); err != nil {
			return fmt.Errorf("reorder role %s: %w", id, err)
		}
	}
	return tx.Commit()
}

func (s *roleStore) AddMember(ctx context.Context, roleID, userID string) error {
	filt, fArgs := s.d.serverFilter()
	checkArgs := append(append([]interface{}{}, fArgs...), roleID)
	var isEveryone int
	err := s.d.QueryRowContext(ctx, "SELECT is_everyone FROM roles WHERE "+filt+"id = ?", checkArgs...).Scan(&isEveryone)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check everyone role: %w", err)
	}
	if isEveryone == 1 {
		return errors.New("cannot add members to everyone role")
	}
	_, err = s.d.ExecContext(ctx,
		s.d.insertIgnore()+" INTO role_members (server_id, role_id, user_id) VALUES (?, ?, ?)",
		s.d.ServerID, roleID, userID,
	)
	if err != nil {
		return fmt.Errorf("add role member: %w", err)
	}
	return nil
}

func (s *roleStore) RemoveMember(ctx context.Context, roleID, userID string) error {
	filt, fArgs := s.d.serverFilter()
	checkArgs := append(append([]interface{}{}, fArgs...), roleID)
	var isEveryone int
	err := s.d.QueryRowContext(ctx, "SELECT is_everyone FROM roles WHERE "+filt+"id = ?", checkArgs...).Scan(&isEveryone)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check everyone role: %w", err)
	}
	if isEveryone == 1 {
		return errors.New("cannot remove members from everyone role")
	}
	delArgs := append(append([]interface{}{}, fArgs...), roleID, userID)
	res, err := s.d.ExecContext(ctx, "DELETE FROM role_members WHERE "+filt+"role_id = ? AND user_id = ?", delArgs...)
	if err != nil {
		return fmt.Errorf("remove role member: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *roleStore) GetMembers(ctx context.Context, roleID string) ([]string, error) {
	filt, args := s.d.serverFilter()
	args = append(args, roleID)
	rows, err := s.d.QueryContext(ctx, "SELECT user_id FROM role_members WHERE "+filt+"role_id = ?", args...)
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

func (s *roleStore) GetRolesForUser(ctx context.Context, userID string) ([]*model.UserRole, error) {
	query := `SELECT r.id, r.name, r.color, r.icon, r.position
		 FROM roles r JOIN role_members rm ON rm.role_id = r.id
		 WHERE r.server_id = ? AND rm.user_id = ?
		 UNION
		 SELECT r.id, r.name, r.color, r.icon, r.position
		 FROM roles r WHERE r.server_id = ? AND r.is_everyone = 1
		 ORDER BY position ASC`
	rows, err := s.d.QueryContext(ctx, query, s.d.ServerID, userID, s.d.ServerID)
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

func (s *roleStore) GetRolesForUsers(ctx context.Context, userIDs []string) (map[string][]*model.UserRole, error) {
	if len(userIDs) == 0 {
		return map[string][]*model.UserRole{}, nil
	}
	placeholders := make([]string, len(userIDs))
	args := []interface{}{s.d.ServerID}
	for i, id := range userIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		`SELECT rm.user_id, r.id, r.name, r.color, r.icon, r.position
		 FROM roles r JOIN role_members rm ON rm.role_id = r.id
		 WHERE r.server_id = ? AND rm.user_id IN (%s) ORDER BY r.position ASC`,
		strings.Join(placeholders, ","),
	)
	rows, err := s.d.QueryContext(ctx, query, args...)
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

	// Append everyone roles to all users.
	evRows, err := s.d.QueryContext(ctx,
		"SELECT id, name, color, icon, position FROM roles WHERE server_id = ? AND is_everyone = 1 ORDER BY position ASC",
		s.d.ServerID,
	)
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

func (s *roleStore) UserHasPermission(ctx context.Context, userID string, permission string) (bool, error) {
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
	case "manage_emojis":
		col = "perm_manage_emojis"
	default:
		return false, fmt.Errorf("unknown permission: %s", permission)
	}
	query := fmt.Sprintf(
		`SELECT COUNT(*) FROM roles r
		 LEFT JOIN role_members rm ON rm.role_id = r.id AND rm.user_id = ?
		 WHERE r.server_id = ? AND (rm.user_id IS NOT NULL OR r.is_everyone = 1) AND r.%s = 1`,
		col,
	)
	args := []interface{}{userID, s.d.ServerID}
	var count int
	err := s.d.QueryRowContext(ctx, query, args...).Scan(&count)
	if err != nil {
		return false, fmt.Errorf("check permission: %w", err)
	}
	return count > 0, nil
}

func (s *roleStore) MemberCount(ctx context.Context, roleID string) (int, error) {
	filt, args := s.d.serverFilter()
	args = append(args, roleID)
	var count int
	err := s.d.QueryRowContext(ctx, "SELECT COUNT(*) FROM role_members WHERE "+filt+"role_id = ?", args...).Scan(&count)
	if err != nil {
		return 0, fmt.Errorf("count role members: %w", err)
	}
	return count, nil
}
