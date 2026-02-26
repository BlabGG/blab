package store

import "fmt"

type volumePrefsStore struct{ d *DB }

func NewVolumePrefsStore(d *DB) VolumePrefsStore { return &volumePrefsStore{d: d} }

func (s *volumePrefsStore) Set(userID, targetUsername string, volume int) error {
	if volume == 100 {
		filt, args := s.d.serverFilter()
		args = append(args, userID, targetUsername)
		_, err := s.d.Exec("DELETE FROM volume_prefs WHERE "+filt+"user_id = ? AND target_username = ?", args...)
		if err != nil {
			return fmt.Errorf("delete volume pref: %w", err)
		}
		return nil
	}
	var query string
	var args []interface{}
	if s.d.multi() {
		query = "INSERT INTO volume_prefs (server_id, user_id, target_username, volume) VALUES (?, ?, ?, ?) " +
			s.d.upsert(nil, []string{"volume"})
		args = []interface{}{s.d.ServerID, userID, targetUsername, volume}
	} else {
		query = "INSERT INTO volume_prefs (user_id, target_username, volume) VALUES (?, ?, ?) " +
			s.d.upsert([]string{"user_id", "target_username"}, []string{"volume"})
		args = []interface{}{userID, targetUsername, volume}
	}
	_, err := s.d.Exec(query, args...)
	if err != nil {
		return fmt.Errorf("upsert volume pref: %w", err)
	}
	return nil
}

func (s *volumePrefsStore) List(userID string) ([]VolumePref, error) {
	filt, args := s.d.serverFilter()
	args = append(args, userID)
	rows, err := s.d.Query("SELECT target_username, volume FROM volume_prefs WHERE "+filt+"user_id = ?", args...)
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
