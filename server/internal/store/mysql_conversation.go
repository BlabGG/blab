package store

import (
	"database/sql"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type MySQLConversationStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLConversationStore(db *sql.DB, serverID int64) *MySQLConversationStore {
	return &MySQLConversationStore{db: db, serverID: serverID}
}

func (s *MySQLConversationStore) FindOrCreate(memberIDs []string) (string, bool, error) {
	sorted := make([]string, len(memberIDs))
	copy(sorted, memberIDs)
	sort.Strings(sorted)

	tx, err := s.db.Begin()
	if err != nil {
		return "", false, fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	placeholders := make([]string, len(sorted))
	args := make([]interface{}, 0, len(sorted)+2)
	args = append(args, s.serverID)
	for i, id := range sorted {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(`
		SELECT cm.room_id FROM conversation_members cm
		JOIN rooms r ON r.id = cm.room_id AND r.type = 'dm'
		WHERE cm.server_id = ? AND cm.user_id IN (%s)
		GROUP BY cm.room_id
		HAVING COUNT(*) = ?
		AND COUNT(*) = (SELECT COUNT(*) FROM conversation_members cm2 WHERE cm2.room_id = cm.room_id)
	`, strings.Join(placeholders, ","))
	args = append(args, len(sorted))

	var roomID string
	err = tx.QueryRow(query, args...).Scan(&roomID)
	if err == nil {
		if err := tx.Commit(); err != nil {
			return "", false, fmt.Errorf("commit: %w", err)
		}
		return roomID, false, nil
	}
	if err != sql.ErrNoRows {
		return "", false, fmt.Errorf("find existing conversation: %w", err)
	}

	// Create a new DM room
	now := time.Now()

	res, err := tx.Exec("INSERT INTO rooms (server_id, name, type, position, created_at) VALUES (?, '', 'dm', 0, ?)", s.serverID, now)
	if err != nil {
		return "", false, fmt.Errorf("insert room: %w", err)
	}

	autoID, _ := res.LastInsertId()
	roomID = strconv.FormatInt(autoID, 10)

	stmt, err := tx.Prepare("INSERT INTO conversation_members (server_id, room_id, user_id) VALUES (?, ?, ?)")
	if err != nil {
		return "", false, fmt.Errorf("prepare insert member: %w", err)
	}
	defer stmt.Close()

	for _, uid := range sorted {
		if _, err := stmt.Exec(s.serverID, roomID, uid); err != nil {
			return "", false, fmt.Errorf("insert member %s: %w", uid, err)
		}
	}

	if err := tx.Commit(); err != nil {
		return "", false, fmt.Errorf("commit: %w", err)
	}
	return roomID, true, nil
}

func (s *MySQLConversationStore) ListForUser(userID string) ([]*model.Room, error) {
	rows, err := s.db.Query(`
		SELECT r.id, r.name, r.type, r.position, r.created_at
		FROM rooms r
		JOIN conversation_members cm ON cm.room_id = r.id
		WHERE cm.server_id = ? AND cm.user_id = ? AND r.type = 'dm'
		ORDER BY (SELECT MAX(m.created_at) FROM messages m WHERE m.room_id = r.id) IS NULL,
		         (SELECT MAX(m.created_at) FROM messages m WHERE m.room_id = r.id) DESC,
		         r.created_at DESC
	`, s.serverID, userID)
	if err != nil {
		return nil, fmt.Errorf("query conversations: %w", err)
	}
	defer rows.Close()

	var rooms []*model.Room
	for rows.Next() {
		r := &model.Room{}
		if err := rows.Scan(&r.ID, &r.Name, &r.Type, &r.Position, &r.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan room: %w", err)
		}
		rooms = append(rooms, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate conversations: %w", err)
	}
	if rooms == nil {
		rooms = []*model.Room{}
	}
	return rooms, nil
}

func (s *MySQLConversationStore) GetMembers(roomID string) ([]string, error) {
	rows, err := s.db.Query("SELECT user_id FROM conversation_members WHERE server_id = ? AND room_id = ? ORDER BY user_id", s.serverID, roomID)
	if err != nil {
		return nil, fmt.Errorf("query members: %w", err)
	}
	defer rows.Close()

	var members []string
	for rows.Next() {
		var uid string
		if err := rows.Scan(&uid); err != nil {
			return nil, fmt.Errorf("scan member: %w", err)
		}
		members = append(members, uid)
	}
	return members, rows.Err()
}

func (s *MySQLConversationStore) GetMembersForRooms(roomIDs []string) (map[string][]string, error) {
	if len(roomIDs) == 0 {
		return map[string][]string{}, nil
	}
	placeholders := make([]string, len(roomIDs))
	args := make([]interface{}, 0, len(roomIDs)+1)
	args = append(args, s.serverID)
	for i, id := range roomIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		"SELECT room_id, user_id FROM conversation_members WHERE server_id = ? AND room_id IN (%s) ORDER BY user_id",
		strings.Join(placeholders, ","),
	)
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("query members for rooms: %w", err)
	}
	defer rows.Close()

	result := make(map[string][]string)
	for rows.Next() {
		var roomID, userID string
		if err := rows.Scan(&roomID, &userID); err != nil {
			return nil, fmt.Errorf("scan member: %w", err)
		}
		result[roomID] = append(result[roomID], userID)
	}
	return result, rows.Err()
}

func (s *MySQLConversationStore) IsMember(roomID, userID string) (bool, error) {
	var count int
	err := s.db.QueryRow("SELECT COUNT(*) FROM conversation_members WHERE server_id = ? AND room_id = ? AND user_id = ?", s.serverID, roomID, userID).Scan(&count)
	if err != nil {
		return false, fmt.Errorf("check membership: %w", err)
	}
	return count > 0, nil
}

func (s *MySQLConversationStore) AddMembers(roomID string, userIDs []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare("INSERT IGNORE INTO conversation_members (server_id, room_id, user_id) VALUES (?, ?, ?)")
	if err != nil {
		return fmt.Errorf("prepare insert member: %w", err)
	}
	defer stmt.Close()

	for _, uid := range userIDs {
		if _, err := stmt.Exec(s.serverID, roomID, uid); err != nil {
			return fmt.Errorf("insert member %s: %w", uid, err)
		}
	}

	return tx.Commit()
}
