package store

import "fmt"

type readPositionStore struct{ d *DB }

func NewReadPositionStore(d *DB) ReadPositionStore { return &readPositionStore{d: d} }

func (s *readPositionStore) Set(userID, roomID, lastReadMsgID string, lastReadSeq int) error {
	var query string
	var args []interface{}
	if s.d.multi() {
		query = "INSERT INTO read_positions (server_id, user_id, room_id, last_read_msg_id, last_read_seq) VALUES (?, ?, ?, ?, ?) " +
			s.d.upsert(nil, []string{"last_read_msg_id", "last_read_seq"})
		args = []interface{}{s.d.ServerID, userID, roomID, lastReadMsgID, lastReadSeq}
	} else {
		query = "INSERT INTO read_positions (user_id, room_id, last_read_msg_id, last_read_seq) VALUES (?, ?, ?, ?) " +
			s.d.upsert([]string{"user_id", "room_id"}, []string{"last_read_msg_id", "last_read_seq"})
		args = []interface{}{userID, roomID, lastReadMsgID, lastReadSeq}
	}
	_, err := s.d.Exec(query, args...)
	if err != nil {
		return fmt.Errorf("upsert read position: %w", err)
	}
	return nil
}

func (s *readPositionStore) List(userID string) ([]ReadPosition, error) {
	filt, args := s.d.serverFilter()
	args = append(args, userID)
	rows, err := s.d.Query("SELECT room_id, last_read_msg_id FROM read_positions WHERE "+filt+"user_id = ?", args...)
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
