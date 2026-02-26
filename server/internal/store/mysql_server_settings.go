package store

import (
	"database/sql"
	"fmt"

	"github.com/dlett/blab/server/internal/model"
)

type MySQLServerSettingsStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLServerSettingsStore(db *sql.DB, serverID int64) *MySQLServerSettingsStore {
	return &MySQLServerSettingsStore{db: db, serverID: serverID}
}

func (s *MySQLServerSettingsStore) Get() (*model.ServerSettings, error) {
	var settings model.ServerSettings
	err := s.db.QueryRow("SELECT server_name, system_channel_id FROM server_settings WHERE server_id = ?", s.serverID).
		Scan(&settings.ServerName, &settings.SystemChannelID)
	if err != nil {
		return nil, fmt.Errorf("get server settings: %w", err)
	}
	return &settings, nil
}

func (s *MySQLServerSettingsStore) Update(settings *model.ServerSettings) error {
	_, err := s.db.Exec(
		"UPDATE server_settings SET server_name = ?, system_channel_id = ? WHERE server_id = ?",
		settings.ServerName, settings.SystemChannelID, s.serverID,
	)
	if err != nil {
		return fmt.Errorf("update server settings: %w", err)
	}
	return nil
}
