package store

import (
	"context"
	"fmt"

	"github.com/dlett/blab/server/internal/model"
)

type serverSettingsStore struct {
	d          *DB
	resolveURL func(string) string
}

func NewServerSettingsStore(d *DB, resolveURL ...func(string) string) ServerSettingsStore {
	var resolver func(string) string
	if len(resolveURL) > 0 {
		resolver = resolveURL[0]
	}
	return &serverSettingsStore{d: d, resolveURL: resolver}
}

func (s *serverSettingsStore) Get(ctx context.Context) (*model.ServerSettings, error) {
	var settings model.ServerSettings
	var bannerPath string
	var iconPath string
	err := s.d.QueryRowContext(ctx,
		"SELECT server_name, system_channel_id, server_banner_path, server_icon_path FROM server_settings WHERE server_id = ?",
		s.d.ServerID,
	).Scan(&settings.ServerName, &settings.SystemChannelID, &bannerPath, &iconPath)
	if err != nil {
		return nil, fmt.Errorf("get server settings: %w", err)
	}
	settings.ServerBannerPath = bannerPath
	settings.ServerIconPath = iconPath
	if bannerPath != "" && s.resolveURL != nil {
		settings.ServerBannerURL = s.resolveURL(bannerPath)
	}
	if iconPath != "" && s.resolveURL != nil {
		settings.ServerIconURL = s.resolveURL(iconPath)
	}
	return &settings, nil
}

func (s *serverSettingsStore) Update(ctx context.Context, settings *model.ServerSettings) error {
	_, err := s.d.ExecContext(ctx,
		"UPDATE server_settings SET server_name = ?, system_channel_id = ? WHERE server_id = ?",
		settings.ServerName, settings.SystemChannelID, s.d.ServerID,
	)
	if err != nil {
		return fmt.Errorf("update server settings: %w", err)
	}
	return nil
}

func (s *serverSettingsStore) SetServerBannerPath(ctx context.Context, path string) error {
	_, err := s.d.ExecContext(ctx,
		"UPDATE server_settings SET server_banner_path = ? WHERE server_id = ?",
		path, s.d.ServerID,
	)
	if err != nil {
		return fmt.Errorf("set server banner path: %w", err)
	}
	return nil
}

func (s *serverSettingsStore) SetServerIconPath(ctx context.Context, path string) error {
	_, err := s.d.ExecContext(ctx,
		"UPDATE server_settings SET server_icon_path = ? WHERE server_id = ?",
		path, s.d.ServerID,
	)
	if err != nil {
		return fmt.Errorf("set server icon path: %w", err)
	}
	return nil
}
