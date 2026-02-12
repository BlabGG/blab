package store

import (
	"database/sql"
	"fmt"
)

type SQLiteVolumePrefsStore struct {
	db *sql.DB
}

func NewSQLiteVolumePrefsStore(db *sql.DB) *SQLiteVolumePrefsStore {
	return &SQLiteVolumePrefsStore{db: db}
}

func (s *SQLiteVolumePrefsStore) Set(userID, targetUsername string, volume int) error {
	if volume == 100 {
		_, err := s.db.Exec(
			"DELETE FROM volume_prefs WHERE user_id = ? AND target_username = ?",
			userID, targetUsername,
		)
		if err != nil {
			return fmt.Errorf("delete volume pref: %w", err)
		}
		return nil
	}

	_, err := s.db.Exec(
		`INSERT INTO volume_prefs (user_id, target_username, volume)
		 VALUES (?, ?, ?)
		 ON CONFLICT (user_id, target_username) DO UPDATE SET volume = excluded.volume`,
		userID, targetUsername, volume,
	)
	if err != nil {
		return fmt.Errorf("upsert volume pref: %w", err)
	}
	return nil
}

func (s *SQLiteVolumePrefsStore) List(userID string) ([]VolumePref, error) {
	rows, err := s.db.Query(
		"SELECT target_username, volume FROM volume_prefs WHERE user_id = ?",
		userID,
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
