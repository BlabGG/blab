package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type userStore struct {
	d          *DB
	resolveURL func(string) string
}

// NewUserStore creates a unified user+session store.
func NewUserStore(d *DB, resolveURL func(string) string) *userStore {
	return &userStore{d: d, resolveURL: resolveURL}
}

func (s *userStore) avatarURL(path sql.NullString) string {
	if path.Valid && path.String != "" {
		return s.resolveURL(path.String)
	}
	return ""
}

func (s *userStore) hydrateUser(u *model.User, lastSeen sql.NullTime, avatarPath, nameplate sql.NullString) {
	if lastSeen.Valid {
		u.LastSeenAt = &lastSeen.Time
	}
	if avatarPath.Valid {
		u.AvatarPath = avatarPath.String
	}
	if nameplate.Valid {
		u.Nameplate = nameplate.String
	}
	u.AvatarURL = s.avatarURL(avatarPath)
}

func (s *userStore) Create(ctx context.Context, username, passwordHash string) (*model.User, error) {
	id, err := s.d.nextID(ctx, s.d, "user_seq", "user")
	if err != nil {
		return nil, fmt.Errorf("next user id: %w", err)
	}
	now := time.Now()

	var query string
	var args []interface{}
	if s.d.multi() {
		query = "INSERT INTO users (server_id, username, password_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)"
		args = []interface{}{s.d.ServerID, username, passwordHash, now, now}
	} else {
		query = "INSERT INTO users (id, server_id, username, password_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)"
		args = []interface{}{id, s.d.ServerID, username, passwordHash, now, now}
	}
	res, err := s.d.ExecContext(ctx, query, args...)
	if err != nil {
		if s.d.isUniqueViolation(err) {
			return nil, ErrConflict
		}
		return nil, fmt.Errorf("insert user: %w", err)
	}
	finalID := s.d.idFromResult(res, id)
	return &model.User{ID: finalID, Username: username, CreatedAt: now, LastSeenAt: &now}, nil
}

func (s *userStore) GetByUsername(ctx context.Context, username string) (*model.User, string, error) {
	u := &model.User{}
	var hash string
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	filt, args := s.d.serverFilter()
	args = append(args, username)
	err := s.d.QueryRowContext(ctx,
		"SELECT id, username, password_hash, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE "+filt+"username = ?",
		args...,
	).Scan(&u.ID, &u.Username, &hash, &u.CreatedAt, &lastSeen, &ap, &np)
	if err == sql.ErrNoRows {
		return nil, "", ErrNotFound
	}
	if err != nil {
		return nil, "", fmt.Errorf("query user: %w", err)
	}
	s.hydrateUser(u, lastSeen, ap, np)
	return u, hash, nil
}

func (s *userStore) GetByID(ctx context.Context, id string) (*model.User, error) {
	u := &model.User{}
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	filt, args := s.d.serverFilter()
	args = append(args, id)
	err := s.d.QueryRowContext(ctx,
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE "+filt+"id = ?",
		args...,
	).Scan(&u.ID, &u.Username, &u.CreatedAt, &lastSeen, &ap, &np)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query user: %w", err)
	}
	s.hydrateUser(u, lastSeen, ap, np)
	return u, nil
}

func (s *userStore) GetByIDs(ctx context.Context, ids []string) ([]*model.User, error) {
	if len(ids) == 0 {
		return []*model.User{}, nil
	}
	placeholders := make([]string, len(ids))
	filt, args := s.d.serverFilter()
	for i, id := range ids {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE %sid IN (%s)",
		filt, strings.Join(placeholders, ","),
	)
	rows, err := s.d.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query users by ids: %w", err)
	}
	defer rows.Close()
	var users []*model.User
	for rows.Next() {
		u := &model.User{}
		var lastSeen sql.NullTime
		var ap, np sql.NullString
		if err := rows.Scan(&u.ID, &u.Username, &u.CreatedAt, &lastSeen, &ap, &np); err != nil {
			return nil, fmt.Errorf("scan user: %w", err)
		}
		s.hydrateUser(u, lastSeen, ap, np)
		users = append(users, u)
	}
	if users == nil {
		users = []*model.User{}
	}
	return users, rows.Err()
}

func (s *userStore) CreateSession(ctx context.Context, userID string, token string, expiresAt time.Time) error {
	_, err := s.d.ExecContext(ctx,
		"INSERT INTO sessions (server_id, token, user_id, expires_at) VALUES (?, ?, ?, ?)",
		s.d.ServerID, token, userID, expiresAt,
	)
	if err != nil {
		return fmt.Errorf("insert session: %w", err)
	}
	return nil
}

func (s *userStore) GetSession(ctx context.Context, token string) (*model.User, error) {
	u := &model.User{}
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	filt, args := s.d.serverFilterFor("s")
	args = append(args, token, time.Now())
	err := s.d.QueryRowContext(ctx,
		`SELECT u.id, u.username, u.created_at, u.last_seen_at, u.avatar_path, u.nameplate
		 FROM sessions s JOIN users u ON s.user_id = u.id
		 WHERE `+filt+`s.token = ? AND s.expires_at > ?`,
		args...,
	).Scan(&u.ID, &u.Username, &u.CreatedAt, &lastSeen, &ap, &np)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query session: %w", err)
	}
	s.hydrateUser(u, lastSeen, ap, np)
	return u, nil
}

func (s *userStore) DeleteSession(ctx context.Context, token string) error {
	filt, args := s.d.serverFilter()
	args = append(args, token)
	_, err := s.d.ExecContext(ctx, "DELETE FROM sessions WHERE "+filt+"token = ?", args...)
	if err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

func (s *userStore) TouchLastSeen(ctx context.Context, userID string) error {
	filt, fArgs := s.d.serverFilter()
	args := append([]interface{}{time.Now()}, fArgs...)
	args = append(args, userID)
	_, err := s.d.ExecContext(ctx, "UPDATE users SET last_seen_at = ? WHERE "+filt+"id = ?", args...)
	if err != nil {
		return fmt.Errorf("touch last seen: %w", err)
	}
	return nil
}

func (s *userStore) ListAll(ctx context.Context) ([]*model.User, error) {
	where, args := s.d.serverWhere()
	rows, err := s.d.QueryContext(ctx,
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users "+where+" ORDER BY last_seen_at DESC",
		args...,
	)
	if err != nil {
		return nil, fmt.Errorf("list users: %w", err)
	}
	defer rows.Close()
	var users []*model.User
	for rows.Next() {
		u := &model.User{}
		var lastSeen sql.NullTime
		var ap, np sql.NullString
		if err := rows.Scan(&u.ID, &u.Username, &u.CreatedAt, &lastSeen, &ap, &np); err != nil {
			return nil, fmt.Errorf("scan user: %w", err)
		}
		s.hydrateUser(u, lastSeen, ap, np)
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s *userStore) ListPaginated(ctx context.Context, limit, offset int) ([]*model.User, int, error) {
	where, wArgs := s.d.serverWhere()
	var total int
	if err := s.d.QueryRowContext(ctx, "SELECT COUNT(*) FROM users "+where, wArgs...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count users: %w", err)
	}
	args := append(wArgs, limit, offset)
	rows, err := s.d.QueryContext(ctx,
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users "+where+" ORDER BY last_seen_at DESC LIMIT ? OFFSET ?",
		args...,
	)
	if err != nil {
		return nil, 0, fmt.Errorf("list users: %w", err)
	}
	defer rows.Close()
	var users []*model.User
	for rows.Next() {
		u := &model.User{}
		var lastSeen sql.NullTime
		var ap, np sql.NullString
		if err := rows.Scan(&u.ID, &u.Username, &u.CreatedAt, &lastSeen, &ap, &np); err != nil {
			return nil, 0, fmt.Errorf("scan user: %w", err)
		}
		s.hydrateUser(u, lastSeen, ap, np)
		users = append(users, u)
	}
	return users, total, rows.Err()
}

func (s *userStore) SetAvatarPath(ctx context.Context, userID, avatarPath string) (string, error) {
	var val interface{}
	if avatarPath != "" {
		val = avatarPath
	}

	tx, err := s.d.BeginTx(ctx, nil)
	if err != nil {
		return "", fmt.Errorf("begin set avatar path: %w", err)
	}
	defer tx.Rollback()

	var previous sql.NullString
	filt, fArgs := s.d.serverFilter()
	selectArgs := append(fArgs, userID)
	if s.d.Dialect == DialectMySQL {
		err = tx.QueryRowContext(ctx, "SELECT avatar_path FROM users WHERE "+filt+"id = ? FOR UPDATE", selectArgs...).Scan(&previous)
	} else {
		err = tx.QueryRowContext(ctx, "UPDATE users SET avatar_path = avatar_path WHERE "+filt+"id = ? RETURNING avatar_path", selectArgs...).Scan(&previous)
	}
	if err == sql.ErrNoRows {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("load avatar path for update: %w", err)
	}

	updateArgs := append([]interface{}{val}, fArgs...)
	updateArgs = append(updateArgs, userID)
	if _, err := tx.ExecContext(ctx, "UPDATE users SET avatar_path = ? WHERE "+filt+"id = ?", updateArgs...); err != nil {
		return "", fmt.Errorf("set avatar path: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return "", fmt.Errorf("commit set avatar path: %w", err)
	}
	if previous.Valid {
		return previous.String, nil
	}
	return "", nil
}

func (s *userStore) SetNameplate(ctx context.Context, userID, nameplate string) error {
	filt, fArgs := s.d.serverFilter()
	args := append([]interface{}{nameplate}, fArgs...)
	args = append(args, userID)
	_, err := s.d.ExecContext(ctx, "UPDATE users SET nameplate = ? WHERE "+filt+"id = ?", args...)
	if err != nil {
		return fmt.Errorf("set nameplate: %w", err)
	}
	return nil
}

func (s *userStore) DeleteExpiredSessions() (int64, error) {
	ctx := context.Background()
	filt, args := s.d.serverFilter()
	args = append(args, time.Now())
	res, err := s.d.ExecContext(ctx, "DELETE FROM sessions WHERE "+filt+"expires_at <= ?", args...)
	if err != nil {
		return 0, fmt.Errorf("delete expired sessions: %w", err)
	}
	return res.RowsAffected()
}
