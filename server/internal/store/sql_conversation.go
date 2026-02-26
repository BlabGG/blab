package store

import (
	"database/sql"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type conversationStore struct{ d *DB }

func NewConversationStore(d *DB) ConversationStore { return &conversationStore{d: d} }

func (s *conversationStore) FindOrCreate(memberIDs []string) (string, bool, error) {
	sorted := make([]string, len(memberIDs))
	copy(sorted, memberIDs)
	sort.Strings(sorted)

	tx, err := s.d.Begin()
	if err != nil {
		return "", false, fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	// Find existing conversation with exact member set.
	placeholders := make([]string, len(sorted))
	var args []interface{}
	if s.d.multi() {
		args = append(args, s.d.ServerID)
	}
	for i, id := range sorted {
		placeholders[i] = "?"
		args = append(args, id)
	}
	args = append(args, len(sorted))

	serverFilt := ""
	if s.d.multi() {
		serverFilt = "cm.server_id = ? AND "
	}
	query := fmt.Sprintf(`
		SELECT cm.room_id FROM conversation_members cm
		JOIN rooms r ON r.id = cm.room_id AND r.type = 'dm'
		WHERE %scm.user_id IN (%s)
		GROUP BY cm.room_id
		HAVING COUNT(*) = ?
		AND COUNT(*) = (SELECT COUNT(*) FROM conversation_members cm2 WHERE cm2.room_id = cm.room_id)
	`, serverFilt, strings.Join(placeholders, ","))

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

	// Create a new DM room.
	id, err := s.d.nextID(tx, "room_seq", "room")
	if err != nil {
		return "", false, fmt.Errorf("next room id: %w", err)
	}
	now := time.Now()

	var insertQuery string
	var insertArgs []interface{}
	if s.d.multi() {
		insertQuery = "INSERT INTO rooms (server_id, name, type, position, created_at) VALUES (?, '', 'dm', 0, ?)"
		insertArgs = []interface{}{s.d.ServerID, now}
	} else {
		insertQuery = "INSERT INTO rooms (id, name, type, position, created_at) VALUES (?, '', 'dm', 0, ?)"
		insertArgs = []interface{}{id, now}
	}
	res, err := tx.Exec(insertQuery, insertArgs...)
	if err != nil {
		return "", false, fmt.Errorf("insert room: %w", err)
	}
	roomID = s.d.idFromResult(res, id)

	var memberStmt string
	if s.d.multi() {
		memberStmt = "INSERT INTO conversation_members (server_id, room_id, user_id) VALUES (?, ?, ?)"
	} else {
		memberStmt = "INSERT INTO conversation_members (room_id, user_id) VALUES (?, ?)"
	}
	stmt, err := tx.Prepare(memberStmt)
	if err != nil {
		return "", false, fmt.Errorf("prepare insert member: %w", err)
	}
	defer stmt.Close()

	for _, uid := range sorted {
		var execErr error
		if s.d.multi() {
			_, execErr = stmt.Exec(s.d.ServerID, roomID, uid)
		} else {
			_, execErr = stmt.Exec(roomID, uid)
		}
		if execErr != nil {
			return "", false, fmt.Errorf("insert member %s: %w", uid, execErr)
		}
	}

	if err := tx.Commit(); err != nil {
		return "", false, fmt.Errorf("commit: %w", err)
	}
	return roomID, true, nil
}

func (s *conversationStore) ListForUser(userID string) ([]*model.Room, error) {
	var query string
	var args []interface{}
	if s.d.multi() {
		query = `
			SELECT r.id, r.name, r.type, r.position, r.created_at
			FROM rooms r
			JOIN conversation_members cm ON cm.room_id = r.id
			WHERE cm.server_id = ? AND cm.user_id = ? AND r.type = 'dm'
			ORDER BY (SELECT MAX(m.created_at) FROM messages m WHERE m.room_id = r.id) IS NULL,
			         (SELECT MAX(m.created_at) FROM messages m WHERE m.room_id = r.id) DESC,
			         r.created_at DESC`
		args = []interface{}{s.d.ServerID, userID}
	} else {
		query = `
			SELECT r.id, r.name, r.type, r.position, r.created_at
			FROM rooms r
			JOIN conversation_members cm ON cm.room_id = r.id
			WHERE cm.user_id = ? AND r.type = 'dm'
			ORDER BY (SELECT MAX(m.created_at) FROM messages m WHERE m.room_id = r.id) DESC NULLS LAST,
			         r.created_at DESC`
		args = []interface{}{userID}
	}
	rows, err := s.d.Query(query, args...)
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

func (s *conversationStore) GetMembers(roomID string) ([]string, error) {
	filt, args := s.d.serverFilter()
	args = append(args, roomID)
	rows, err := s.d.Query("SELECT user_id FROM conversation_members WHERE "+filt+"room_id = ? ORDER BY user_id", args...)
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

func (s *conversationStore) GetMembersForRooms(roomIDs []string) (map[string][]string, error) {
	if len(roomIDs) == 0 {
		return map[string][]string{}, nil
	}
	placeholders := make([]string, len(roomIDs))
	filt, args := s.d.serverFilter()
	for i, id := range roomIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}
	query := fmt.Sprintf(
		"SELECT room_id, user_id FROM conversation_members WHERE %sroom_id IN (%s) ORDER BY user_id",
		filt, strings.Join(placeholders, ","),
	)
	rows, err := s.d.Query(query, args...)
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

func (s *conversationStore) IsMember(roomID, userID string) (bool, error) {
	filt, args := s.d.serverFilter()
	args = append(args, roomID, userID)
	var count int
	err := s.d.QueryRow("SELECT COUNT(*) FROM conversation_members WHERE "+filt+"room_id = ? AND user_id = ?", args...).Scan(&count)
	if err != nil {
		return false, fmt.Errorf("check membership: %w", err)
	}
	return count > 0, nil
}

func (s *conversationStore) AddMembers(roomID string, userIDs []string) error {
	tx, err := s.d.Begin()
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	var query string
	if s.d.multi() {
		query = s.d.insertIgnore() + " INTO conversation_members (server_id, room_id, user_id) VALUES (?, ?, ?)"
	} else {
		query = s.d.insertIgnore() + " INTO conversation_members (room_id, user_id) VALUES (?, ?)"
	}
	stmt, err := tx.Prepare(query)
	if err != nil {
		return fmt.Errorf("prepare insert member: %w", err)
	}
	defer stmt.Close()

	for _, uid := range userIDs {
		var execErr error
		if s.d.multi() {
			_, execErr = stmt.Exec(s.d.ServerID, roomID, uid)
		} else {
			_, execErr = stmt.Exec(roomID, uid)
		}
		if execErr != nil {
			return fmt.Errorf("insert member %s: %w", uid, execErr)
		}
	}
	return tx.Commit()
}
