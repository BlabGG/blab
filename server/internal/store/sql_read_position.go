package store

import (
	"context"
	"fmt"
)

type readPositionStore struct{ d *DB }

func NewReadPositionStore(d *DB) ReadPositionStore { return &readPositionStore{d: d} }

func (s *readPositionStore) Set(ctx context.Context, userID, roomID, lastReadMsgID string, lastReadSeq int) error {
	query := `INSERT INTO read_positions (server_id, user_id, room_id, last_read_msg_id, last_read_seq) VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (server_id, user_id, room_id) DO UPDATE SET
			last_read_msg_id = excluded.last_read_msg_id,
			last_read_seq = excluded.last_read_seq
		WHERE excluded.last_read_seq > read_positions.last_read_seq`
	if s.d.Dialect == DialectMySQL {
		query = `INSERT INTO read_positions (server_id, user_id, room_id, last_read_msg_id, last_read_seq) VALUES (?, ?, ?, ?, ?)
			ON DUPLICATE KEY UPDATE
				last_read_msg_id = IF(VALUES(last_read_seq) > last_read_seq, VALUES(last_read_msg_id), last_read_msg_id),
				last_read_seq = GREATEST(last_read_seq, VALUES(last_read_seq))`
	}
	_, err := s.d.ExecContext(ctx, query, s.d.ServerID, userID, roomID, lastReadMsgID, lastReadSeq)
	if err != nil {
		return fmt.Errorf("upsert read position: %w", err)
	}
	return nil
}

func (s *readPositionStore) List(ctx context.Context, userID string) ([]ReadPosition, error) {
	filt, args := s.d.serverFilter()
	args = append(args, userID)
	rows, err := s.d.QueryContext(ctx, "SELECT room_id, last_read_msg_id FROM read_positions WHERE "+filt+"user_id = ?", args...)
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
