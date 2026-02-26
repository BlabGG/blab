package store

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type SQLiteUserStore struct {
	db         *sql.DB
	resolveURL func(string) string
}

// NewSQLiteUserStore creates a user store. resolveURL converts an avatar
// storage key (e.g. "avatars/user_1.png") into a public URL.
func NewSQLiteUserStore(db *sql.DB, resolveURL func(string) string) *SQLiteUserStore {
	return &SQLiteUserStore{db: db, resolveURL: resolveURL}
}

func (s *SQLiteUserStore) avatarURL(path sql.NullString) string {
	if path.Valid && path.String != "" {
		return s.resolveURL(path.String)
	}
	return ""
}

func (s *SQLiteUserStore) Create(username, passwordHash string) (*model.User, error) {
	var seq int
	err := s.db.QueryRow("UPDATE user_seq SET value = value + 1 WHERE id = 1 RETURNING value").Scan(&seq)
	if err != nil {
		return nil, fmt.Errorf("increment sequence: %w", err)
	}

	id := fmt.Sprintf("user_%d", seq)
	now := time.Now()

	_, err = s.db.Exec(
		"INSERT INTO users (id, username, password_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
		id, username, passwordHash, now, now,
	)
	if err != nil {
		if isUniqueViolation(err) {
			return nil, ErrConflict
		}
		return nil, fmt.Errorf("insert user: %w", err)
	}

	return &model.User{ID: id, Username: username, CreatedAt: now, LastSeenAt: &now}, nil
}

func (s *SQLiteUserStore) GetByUsername(username string) (*model.User, string, error) {
	u := &model.User{}
	var hash string
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	err := s.db.QueryRow(
		"SELECT id, username, password_hash, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE username = ?",
		username,
	).Scan(&u.ID, &u.Username, &hash, &u.CreatedAt, &lastSeen, &ap, &np)
	if err == sql.ErrNoRows {
		return nil, "", ErrNotFound
	}
	if err != nil {
		return nil, "", fmt.Errorf("query user: %w", err)
	}
	if lastSeen.Valid {
		u.LastSeenAt = &lastSeen.Time
	}
	if np.Valid { u.Nameplate = np.String }
	u.AvatarURL = s.avatarURL(ap)
	return u, hash, nil
}

func (s *SQLiteUserStore) GetByID(id string) (*model.User, error) {
	u := &model.User{}
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	err := s.db.QueryRow(
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE id = ?",
		id,
	).Scan(&u.ID, &u.Username, &u.CreatedAt, &lastSeen, &ap, &np)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query user: %w", err)
	}
	if lastSeen.Valid {
		u.LastSeenAt = &lastSeen.Time
	}
	if np.Valid { u.Nameplate = np.String }
	u.AvatarURL = s.avatarURL(ap)
	return u, nil
}

func (s *SQLiteUserStore) GetByIDs(ids []string) ([]*model.User, error) {
	if len(ids) == 0 {
		return []*model.User{}, nil
	}
	placeholders := make([]string, len(ids))
	args := make([]interface{}, len(ids))
	for i, id := range ids {
		placeholders[i] = "?"
		args[i] = id
	}
	query := fmt.Sprintf(
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE id IN (%s)",
		strings.Join(placeholders, ","),
	)
	rows, err := s.db.Query(query, args...)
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
		if lastSeen.Valid {
			u.LastSeenAt = &lastSeen.Time
		}
		if np.Valid { u.Nameplate = np.String }
	u.AvatarURL = s.avatarURL(ap)
		users = append(users, u)
	}
	if users == nil {
		users = []*model.User{}
	}
	return users, rows.Err()
}

func (s *SQLiteUserStore) CreateSession(userID string, token string, expiresAt time.Time) error {
	_, err := s.db.Exec(
		"INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
		token, userID, expiresAt,
	)
	if err != nil {
		return fmt.Errorf("insert session: %w", err)
	}
	return nil
}

func (s *SQLiteUserStore) GetSession(token string) (*model.User, error) {
	u := &model.User{}
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	err := s.db.QueryRow(
		`SELECT u.id, u.username, u.created_at, u.last_seen_at, u.avatar_path, u.nameplate
		 FROM sessions s JOIN users u ON s.user_id = u.id
		 WHERE s.token = ? AND s.expires_at > ?`,
		token, time.Now(),
	).Scan(&u.ID, &u.Username, &u.CreatedAt, &lastSeen, &ap, &np)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query session: %w", err)
	}
	if lastSeen.Valid {
		u.LastSeenAt = &lastSeen.Time
	}
	if np.Valid { u.Nameplate = np.String }
	u.AvatarURL = s.avatarURL(ap)
	return u, nil
}

func (s *SQLiteUserStore) DeleteSession(token string) error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE token = ?", token)
	if err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

func (s *SQLiteUserStore) TouchLastSeen(userID string) error {
	_, err := s.db.Exec("UPDATE users SET last_seen_at = ? WHERE id = ?", time.Now(), userID)
	if err != nil {
		return fmt.Errorf("touch last seen: %w", err)
	}
	return nil
}

func (s *SQLiteUserStore) ListAll() ([]*model.User, error) {
	rows, err := s.db.Query("SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users ORDER BY last_seen_at DESC")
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
		if lastSeen.Valid {
			u.LastSeenAt = &lastSeen.Time
		}
		if np.Valid { u.Nameplate = np.String }
	u.AvatarURL = s.avatarURL(ap)
		users = append(users, u)
	}
	return users, rows.Err()
}

func (s *SQLiteUserStore) ListPaginated(limit, offset int) ([]*model.User, int, error) {
	var total int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM users").Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count users: %w", err)
	}
	rows, err := s.db.Query(
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users ORDER BY last_seen_at DESC LIMIT ? OFFSET ?",
		limit, offset,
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
		if lastSeen.Valid {
			u.LastSeenAt = &lastSeen.Time
		}
		if np.Valid { u.Nameplate = np.String }
		u.AvatarURL = s.avatarURL(ap)
		users = append(users, u)
	}
	return users, total, rows.Err()
}

func (s *SQLiteUserStore) SetAvatarPath(userID, avatarPath string) error {
	var val interface{}
	if avatarPath != "" {
		val = avatarPath
	}
	_, err := s.db.Exec("UPDATE users SET avatar_path = ? WHERE id = ?", val, userID)
	if err != nil {
		return fmt.Errorf("set avatar path: %w", err)
	}
	return nil
}

func (s *SQLiteUserStore) SetNameplate(userID, nameplate string) error {
	_, err := s.db.Exec("UPDATE users SET nameplate = ? WHERE id = ?", nameplate, userID)
	if err != nil {
		return fmt.Errorf("set nameplate: %w", err)
	}
	return nil
}

func (s *SQLiteUserStore) DeleteExpiredSessions() (int64, error) {
	res, err := s.db.Exec("DELETE FROM sessions WHERE expires_at <= ?", time.Now())
	if err != nil {
		return 0, fmt.Errorf("delete expired sessions: %w", err)
	}
	return res.RowsAffected()
}

func isUniqueViolation(err error) bool {
	return err != nil && strings.Contains(err.Error(), "UNIQUE constraint failed")
}
