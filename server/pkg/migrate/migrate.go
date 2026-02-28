package migrate

import (
	"database/sql"
	"embed"
	"fmt"

	"github.com/golang-migrate/migrate/v4"
	mysqlmigrate "github.com/golang-migrate/migrate/v4/database/mysql"
	"github.com/golang-migrate/migrate/v4/source/iofs"
)

//go:embed mysql_migrations
var mysqlMigrationsFS embed.FS

// RunMySQL applies all pending MySQL migrations to the given database.
func RunMySQL(db *sql.DB) error {
	srcDriver, err := iofs.New(mysqlMigrationsFS, "mysql_migrations")
	if err != nil {
		return err
	}

	dbDriver, err := mysqlmigrate.WithInstance(db, &mysqlmigrate.Config{})
	if err != nil {
		return err
	}

	m, err := migrate.NewWithInstance("iofs", srcDriver, "mysql", dbDriver)
	if err != nil {
		return err
	}

	if err := m.Up(); err != nil && err != migrate.ErrNoChange {
		return err
	}
	return nil
}

// SeedServer inserts the required initial data for a new server:
// a server_settings row, a "Super Admin" system role, and an "Everyone" system role.
func SeedServer(db *sql.DB, serverID int64) error {
	tx, err := db.Begin()
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer tx.Rollback()

	// server_settings row
	_, err = tx.Exec(
		`INSERT INTO server_settings (id, server_id, server_name, system_channel_id) VALUES (?, ?, 'Blab', '')`,
		serverID, serverID,
	)
	if err != nil {
		return fmt.Errorf("insert server_settings: %w", err)
	}

	// "Super Admin" system role with all permissions
	_, err = tx.Exec(
		`INSERT INTO roles (server_id, name, color, icon, position, display_separately, mentionable,
			is_system, is_everyone,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, perm_manage_emojis)
		 VALUES (?, 'Super Admin', '', '', 0, 0, 0, 1, 0, 1, 1, 1, 1, 1)`,
		serverID,
	)
	if err != nil {
		return fmt.Errorf("insert Super Admin role: %w", err)
	}

	// "Everyone" system role
	_, err = tx.Exec(
		`INSERT INTO roles (server_id, name, color, icon, position, display_separately, mentionable,
			is_system, is_everyone,
			perm_manage_channels, perm_manage_server_settings, perm_manage_roles, perm_manage_messages, perm_manage_emojis)
		 VALUES (?, 'Everyone', '', '', 999, 0, 0, 1, 1, 0, 0, 0, 0, 0)`,
		serverID,
	)
	if err != nil {
		return fmt.Errorf("insert Everyone role: %w", err)
	}

	return tx.Commit()
}
