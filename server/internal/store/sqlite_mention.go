package store

import (
	"database/sql"
	"fmt"
)

type SQLiteMentionStore struct {
	db *sql.DB
}

func NewSQLiteMentionStore(db *sql.DB) *SQLiteMentionStore {
	return &SQLiteMentionStore{db: db}
}

func (s *SQLiteMentionStore) Create(messageID, userID, roomID string) error {
	_, err := s.db.Exec(
		`INSERT OR IGNORE INTO mentions (message_id, user_id, room_id) VALUES (?, ?, ?)`,
		messageID, userID, roomID,
	)
	if err != nil {
		return fmt.Errorf("insert mention: %w", err)
	}
	return nil
}

func (s *SQLiteMentionStore) CountUnreadByRoom(userID string) (map[string]int, error) {
	rows, err := s.db.Query(
		`SELECT m.room_id, COUNT(*) FROM mentions m
		 LEFT JOIN read_positions rp ON rp.user_id = ? AND rp.room_id = m.room_id
		 WHERE m.user_id = ?
		   AND (rp.last_read_msg_id IS NULL
		        OR CAST(REPLACE(m.message_id, 'msg_', '') AS INTEGER) > CAST(REPLACE(rp.last_read_msg_id, 'msg_', '') AS INTEGER))
		 GROUP BY m.room_id`,
		userID, userID,
	)
	if err != nil {
		return nil, fmt.Errorf("count unread mentions: %w", err)
	}
	defer rows.Close()

	counts := make(map[string]int)
	for rows.Next() {
		var roomID string
		var count int
		if err := rows.Scan(&roomID, &count); err != nil {
			return nil, fmt.Errorf("scan mention count: %w", err)
		}
		counts[roomID] = count
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate mention counts: %w", err)
	}
	return counts, nil
}
