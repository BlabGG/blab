package store

import (
	"database/sql"
	"fmt"
)

type MySQLMentionStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLMentionStore(db *sql.DB, serverID int64) *MySQLMentionStore {
	return &MySQLMentionStore{db: db, serverID: serverID}
}

func (s *MySQLMentionStore) Create(messageID, userID, roomID string, messageSeq int) error {
	_, err := s.db.Exec(
		`INSERT IGNORE INTO mentions (server_id, message_id, user_id, room_id, message_seq) VALUES (?, ?, ?, ?, ?)`,
		s.serverID, messageID, userID, roomID, messageSeq,
	)
	if err != nil {
		return fmt.Errorf("insert mention: %w", err)
	}
	return nil
}

func (s *MySQLMentionStore) CountUnreadByRoom(userID string) (map[string]int, error) {
	rows, err := s.db.Query(
		`SELECT m.room_id, COUNT(*) FROM mentions m
		 LEFT JOIN read_positions rp ON rp.user_id = ? AND rp.room_id = m.room_id
		 WHERE m.server_id = ? AND m.user_id = ?
		   AND (rp.last_read_seq IS NULL OR rp.last_read_seq = 0
		        OR m.message_seq > rp.last_read_seq)
		 GROUP BY m.room_id`,
		userID, s.serverID, userID,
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
