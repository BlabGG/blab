package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"

	"github.com/dlett/blab/server/internal/model"
)

type MySQLUserStore struct {
	db         *sql.DB
	resolveURL func(string) string
	serverID   int64
}

func NewMySQLUserStore(db *sql.DB, resolveURL func(string) string, serverID int64) *MySQLUserStore {
	return &MySQLUserStore{db: db, resolveURL: resolveURL, serverID: serverID}
}

func (s *MySQLUserStore) avatarURL(path sql.NullString) string {
	if path.Valid && path.String != "" {
		return s.resolveURL(path.String)
	}
	return ""
}

func isMySQLUniqueViolation(err error) bool {
	var mysqlErr *mysql.MySQLError
	return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
}

func (s *MySQLUserStore) Create(username, passwordHash string) (*model.User, error) {
	now := time.Now()

	res, err := s.db.Exec(
		"INSERT INTO users (server_id, username, password_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
		s.serverID, username, passwordHash, now, now,
	)
	if err != nil {
		if isMySQLUniqueViolation(err) {
			return nil, ErrConflict
		}
		return nil, fmt.Errorf("insert user: %w", err)
	}

	autoID, _ := res.LastInsertId()
	id := strconv.FormatInt(autoID, 10)

	return &model.User{ID: id, Username: username, CreatedAt: now, LastSeenAt: &now}, nil
}

func (s *MySQLUserStore) GetByUsername(username string) (*model.User, string, error) {
	u := &model.User{}
	var hash string
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	err := s.db.QueryRow(
		"SELECT id, username, password_hash, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE server_id = ? AND username = ?",
		s.serverID, username,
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

func (s *MySQLUserStore) GetByID(id string) (*model.User, error) {
	u := &model.User{}
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	err := s.db.QueryRow(
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE server_id = ? AND id = ?",
		s.serverID, id,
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

func (s *MySQLUserStore) GetByIDs(ids []string) ([]*model.User, error) {
	if len(ids) == 0 {
		return []*model.User{}, nil
	}
	placeholders := make([]string, len(ids))
	args := make([]interface{}, 0, len(ids)+1)
	args = append(args, s.serverID)
	for i, id := range ids {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE server_id = ? AND id IN (%s)",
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

func (s *MySQLUserStore) CreateSession(userID string, token string, expiresAt time.Time) error {
	_, err := s.db.Exec(
		"INSERT INTO sessions (server_id, token, user_id, expires_at) VALUES (?, ?, ?, ?)",
		s.serverID, token, userID, expiresAt,
	)
	if err != nil {
		return fmt.Errorf("insert session: %w", err)
	}
	return nil
}

func (s *MySQLUserStore) GetSession(token string) (*model.User, error) {
	u := &model.User{}
	var lastSeen sql.NullTime
	var ap, np sql.NullString
	err := s.db.QueryRow(
		`SELECT u.id, u.username, u.created_at, u.last_seen_at, u.avatar_path, u.nameplate
		 FROM sessions s JOIN users u ON s.user_id = u.id
		 WHERE s.server_id = ? AND s.token = ? AND s.expires_at > ?`,
		s.serverID, token, time.Now(),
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

func (s *MySQLUserStore) DeleteSession(token string) error {
	_, err := s.db.Exec("DELETE FROM sessions WHERE server_id = ? AND token = ?", s.serverID, token)
	if err != nil {
		return fmt.Errorf("delete session: %w", err)
	}
	return nil
}

func (s *MySQLUserStore) TouchLastSeen(userID string) error {
	_, err := s.db.Exec("UPDATE users SET last_seen_at = ? WHERE server_id = ? AND id = ?", time.Now(), s.serverID, userID)
	if err != nil {
		return fmt.Errorf("touch last seen: %w", err)
	}
	return nil
}

func (s *MySQLUserStore) ListAll() ([]*model.User, error) {
	rows, err := s.db.Query("SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE server_id = ? ORDER BY last_seen_at DESC", s.serverID)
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

func (s *MySQLUserStore) ListPaginated(limit, offset int) ([]*model.User, int, error) {
	var total int
	if err := s.db.QueryRow("SELECT COUNT(*) FROM users WHERE server_id = ?", s.serverID).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count users: %w", err)
	}
	rows, err := s.db.Query(
		"SELECT id, username, created_at, last_seen_at, avatar_path, nameplate FROM users WHERE server_id = ? ORDER BY last_seen_at DESC LIMIT ? OFFSET ?",
		s.serverID, limit, offset,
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

func (s *MySQLUserStore) SetAvatarPath(userID, avatarPath string) error {
	var val interface{}
	if avatarPath != "" {
		val = avatarPath
	}
	_, err := s.db.Exec("UPDATE users SET avatar_path = ? WHERE server_id = ? AND id = ?", val, s.serverID, userID)
	if err != nil {
		return fmt.Errorf("set avatar path: %w", err)
	}
	return nil
}

func (s *MySQLUserStore) SetNameplate(userID, nameplate string) error {
	_, err := s.db.Exec("UPDATE users SET nameplate = ? WHERE server_id = ? AND id = ?", nameplate, s.serverID, userID)
	if err != nil {
		return fmt.Errorf("set nameplate: %w", err)
	}
	return nil
}

func (s *MySQLUserStore) DeleteExpiredSessions() (int64, error) {
	res, err := s.db.Exec("DELETE FROM sessions WHERE server_id = ? AND expires_at <= ?", s.serverID, time.Now())
	if err != nil {
		return 0, fmt.Errorf("delete expired sessions: %w", err)
	}
	return res.RowsAffected()
}
