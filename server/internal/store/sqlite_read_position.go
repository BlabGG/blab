package store

import (
	"database/sql"
	"fmt"
)

type SQLiteReadPositionStore struct {
	db *sql.DB
}

func NewSQLiteReadPositionStore(db *sql.DB) *SQLiteReadPositionStore {
	return &SQLiteReadPositionStore{db: db}
}

func (s *SQLiteReadPositionStore) Set(userID, roomID, lastReadMsgID string, lastReadSeq int) error {
	_, err := s.db.Exec(
		`INSERT INTO read_positions (user_id, room_id, last_read_msg_id, last_read_seq)
		 VALUES (?, ?, ?, ?)
		 ON CONFLICT (user_id, room_id) DO UPDATE SET last_read_msg_id = excluded.last_read_msg_id, last_read_seq = excluded.last_read_seq`,
		userID, roomID, lastReadMsgID, lastReadSeq,
	)
	if err != nil {
		return fmt.Errorf("upsert read position: %w", err)
	}
	return nil
}

func (s *SQLiteReadPositionStore) List(userID string) ([]ReadPosition, error) {
	rows, err := s.db.Query(
		"SELECT room_id, last_read_msg_id FROM read_positions WHERE user_id = ?",
		userID,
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
