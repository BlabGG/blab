package store

import (
	"database/sql"
	"fmt"
)

type MySQLReadPositionStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLReadPositionStore(db *sql.DB, serverID int64) *MySQLReadPositionStore {
	return &MySQLReadPositionStore{db: db, serverID: serverID}
}

func (s *MySQLReadPositionStore) Set(userID, roomID, lastReadMsgID string, lastReadSeq int) error {
	_, err := s.db.Exec(
		`INSERT INTO read_positions (server_id, user_id, room_id, last_read_msg_id, last_read_seq)
		 VALUES (?, ?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE last_read_msg_id = VALUES(last_read_msg_id), last_read_seq = VALUES(last_read_seq)`,
		s.serverID, userID, roomID, lastReadMsgID, lastReadSeq,
	)
	if err != nil {
		return fmt.Errorf("upsert read position: %w", err)
	}
	return nil
}

func (s *MySQLReadPositionStore) List(userID string) ([]ReadPosition, error) {
	rows, err := s.db.Query(
		"SELECT room_id, last_read_msg_id FROM read_positions WHERE server_id = ? AND user_id = ?",
		s.serverID, userID,
	)
	if err != nil {
		return nil, fmt.Errorf("query read positions: %w", err)
	}
	defer rows.Close()

	positions := []ReadPosition{}
	for rows.Next() {
		var p ReadPosition
		if err := rows.Scan(&p.RoomID, &p.LastReadMsgID); err != nil {
			return nil, fmt.Errorf("scan read position: %w", err)
		}
		positions = append(positions, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate read positions: %w", err)
	}
	return positions, nil
}
