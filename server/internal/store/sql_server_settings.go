package store

import (
	"fmt"

	"github.com/dlett/blab/server/internal/model"
)

type serverSettingsStore struct{ d *DB }

func NewServerSettingsStore(d *DB) ServerSettingsStore { return &serverSettingsStore{d: d} }

func (s *serverSettingsStore) Get() (*model.ServerSettings, error) {
	var settings model.ServerSettings
	var query string
	var args []interface{}
	if s.d.multi() {
		query = "SELECT server_name, system_channel_id FROM server_settings WHERE server_id = ?"
		args = []interface{}{s.d.ServerID}
	} else {
		query = "SELECT server_name, system_channel_id FROM server_settings WHERE id = 1"
	}
	err := s.d.QueryRow(query, args...).Scan(&settings.ServerName, &settings.SystemChannelID)
	if err != nil {
		return nil, fmt.Errorf("get server settings: %w", err)
	}
	return &settings, nil
}

func (s *serverSettingsStore) Update(settings *model.ServerSettings) error {
	var query string
	var args []interface{}
	if s.d.multi() {
		query = "UPDATE server_settings SET server_name = ?, system_channel_id = ? WHERE server_id = ?"
		args = []interface{}{settings.ServerName, settings.SystemChannelID, s.d.ServerID}
	} else {
		query = "UPDATE server_settings SET server_name = ?, system_channel_id = ? WHERE id = 1"
		args = []interface{}{settings.ServerName, settings.SystemChannelID}
	}
	_, err := s.d.Exec(query, args...)
	if err != nil {
		return fmt.Errorf("update server settings: %w", err)
	}
	return nil
}
