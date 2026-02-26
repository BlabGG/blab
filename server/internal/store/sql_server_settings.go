package store

import (
	"fmt"

	"github.com/dlett/blab/server/internal/model"
)

type serverSettingsStore struct{ d *DB }

func NewServerSettingsStore(d *DB) ServerSettingsStore { return &serverSettingsStore{d: d} }

func (s *serverSettingsStore) Get() (*model.ServerSettings, error) {
	var settings model.ServerSettings
	err := s.d.QueryRow(
		"SELECT server_name, system_channel_id FROM server_settings WHERE server_id = ?",
		s.d.ServerID,
	).Scan(&settings.ServerName, &settings.SystemChannelID)
	if err != nil {
		return nil, fmt.Errorf("get server settings: %w", err)
	}
	return &settings, nil
}

func (s *serverSettingsStore) Update(settings *model.ServerSettings) error {
	_, err := s.d.Exec(
		"UPDATE server_settings SET server_name = ?, system_channel_id = ? WHERE server_id = ?",
		settings.ServerName, settings.SystemChannelID, s.d.ServerID,
	)
	if err != nil {
		return fmt.Errorf("update server settings: %w", err)
	}
	return nil
}
