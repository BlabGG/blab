package store

import (
	"database/sql"
	"fmt"
)

type MySQLVolumePrefsStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLVolumePrefsStore(db *sql.DB, serverID int64) *MySQLVolumePrefsStore {
	return &MySQLVolumePrefsStore{db: db, serverID: serverID}
}

func (s *MySQLVolumePrefsStore) Set(userID, targetUsername string, volume int) error {
	if volume == 100 {
		_, err := s.db.Exec(
			"DELETE FROM volume_prefs WHERE server_id = ? AND user_id = ? AND target_username = ?",
			s.serverID, userID, targetUsername,
		)
		if err != nil {
			return fmt.Errorf("delete volume pref: %w", err)
		}
		return nil
	}

	_, err := s.db.Exec(
		`INSERT INTO volume_prefs (server_id, user_id, target_username, volume)
		 VALUES (?, ?, ?, ?)
		 ON DUPLICATE KEY UPDATE volume = VALUES(volume)`,
		s.serverID, userID, targetUsername, volume,
	)
	if err != nil {
		return fmt.Errorf("upsert volume pref: %w", err)
	}
	return nil
}

func (s *MySQLVolumePrefsStore) List(userID string) ([]VolumePref, error) {
	rows, err := s.db.Query(
		"SELECT target_username, volume FROM volume_prefs WHERE server_id = ? AND user_id = ?",
		s.serverID, userID,
	)
	if err != nil {
		return nil, fmt.Errorf("query volume prefs: %w", err)
	}
	defer rows.Close()

	prefs := []VolumePref{}
	for rows.Next() {
		var p VolumePref
		if err := rows.Scan(&p.TargetUsername, &p.Volume); err != nil {
			return nil, fmt.Errorf("scan volume pref: %w", err)
		}
		prefs = append(prefs, p)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate volume prefs: %w", err)
	}
	return prefs, nil
}
