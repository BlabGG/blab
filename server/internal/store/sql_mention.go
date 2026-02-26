package store

import "fmt"

type mentionStore struct{ d *DB }

func NewMentionStore(d *DB) MentionStore { return &mentionStore{d: d} }

func (s *mentionStore) Create(messageID, userID, roomID string, messageSeq int) error {
	var query string
	var args []interface{}
	if s.d.multi() {
		query = s.d.insertIgnore() + " INTO mentions (server_id, message_id, user_id, room_id, message_seq) VALUES (?, ?, ?, ?, ?)"
		args = []interface{}{s.d.ServerID, messageID, userID, roomID, messageSeq}
	} else {
		query = s.d.insertIgnore() + " INTO mentions (message_id, user_id, room_id, message_seq) VALUES (?, ?, ?, ?)"
		args = []interface{}{messageID, userID, roomID, messageSeq}
	}
	_, err := s.d.Exec(query, args...)
	if err != nil {
		return fmt.Errorf("insert mention: %w", err)
	}
	return nil
}

func (s *mentionStore) CountUnreadByRoom(userID string) (map[string]int, error) {
	filt := ""
	var args []interface{}
	if s.d.multi() {
		filt = "m.server_id = ? AND "
		args = []interface{}{userID, s.d.ServerID, userID}
	} else {
		args = []interface{}{userID, userID}
	}
	rows, err := s.d.Query(
		`SELECT m.room_id, COUNT(*) FROM mentions m
		 LEFT JOIN read_positions rp ON rp.user_id = ? AND rp.room_id = m.room_id
		 WHERE `+filt+`m.user_id = ?
		   AND (rp.last_read_seq IS NULL OR rp.last_read_seq = 0
		        OR m.message_seq > rp.last_read_seq)
		 GROUP BY m.room_id`,
		args...,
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
