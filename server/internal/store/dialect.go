package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/go-sql-driver/mysql"
)

// Dialect identifies the SQL database flavor.
type Dialect int

const (
	DialectSQLite Dialect = iota
	DialectMySQL
)

// DB wraps a *sql.DB with dialect information for multi-database support.
type DB struct {
	*sql.DB
	Dialect  Dialect
	ServerID int64 // used only for MySQL multi-tenancy
}

// NewSQLiteDB returns a DB configured for SQLite (single-server mode).
func NewSQLiteDB(db *sql.DB) *DB {
	return &DB{DB: db, Dialect: DialectSQLite}
}

// NewMySQLDB returns a DB configured for MySQL with the given server ID.
func NewMySQLDB(db *sql.DB, serverID int64) *DB {
	return &DB{DB: db, Dialect: DialectMySQL, ServerID: serverID}
}

// multi returns true if this database uses multi-tenant (server_id) filtering.
func (d *DB) multi() bool { return d.Dialect == DialectMySQL }

// --- ID generation ---

// querier abstracts *sql.DB and *sql.Tx for the QueryRow method.
type querier interface {
	QueryRow(query string, args ...interface{}) *sql.Row
	Exec(query string, args ...interface{}) (sql.Result, error)
}

// nextID generates the next ID for entities using application-level IDs.
// For SQLite, it increments a sequence table and returns "prefix_N".
// For MySQL, it returns "" — the caller should use idFromResult after INSERT.
func (d *DB) nextID(q querier, seqTable, prefix string) (string, error) {
	if d.Dialect == DialectSQLite {
		var seq int
		err := q.QueryRow(fmt.Sprintf("UPDATE %s SET value = value + 1 WHERE id = 1 RETURNING value", seqTable)).Scan(&seq)
		if err != nil {
			return "", fmt.Errorf("increment sequence: %w", err)
		}
		return fmt.Sprintf("%s_%d", prefix, seq), nil
	}
	return "", nil
}

// idFromResult returns the pre-generated ID (SQLite) or extracts LastInsertId (MySQL).
func (d *DB) idFromResult(res sql.Result, pregenID string) string {
	if d.Dialect == DialectSQLite {
		return pregenID
	}
	autoID, _ := res.LastInsertId()
	return strconv.FormatInt(autoID, 10)
}

// --- Query helpers ---

// serverFilter returns ("server_id = ? AND ", [serverID]) for MySQL,
// or ("", nil) for SQLite. Use it to prepend server filtering to WHERE clauses
// on single-table queries. For JOIN queries, use serverFilterFor instead.
func (d *DB) serverFilter() (string, []interface{}) {
	if d.multi() {
		return "server_id = ? AND ", []interface{}{d.ServerID}
	}
	return "", nil
}

// serverFilterFor is like serverFilter but qualifies the column with a table alias.
// Use this in JOIN queries where server_id would be ambiguous.
func (d *DB) serverFilterFor(alias string) (string, []interface{}) {
	if d.multi() {
		return alias + ".server_id = ? AND ", []interface{}{d.ServerID}
	}
	return "", nil
}

// serverWhere returns "WHERE server_id = ?" or "" with appropriate args.
// Use when the server filter is the only WHERE condition.
func (d *DB) serverWhere() (string, []interface{}) {
	if d.multi() {
		return "WHERE server_id = ?", []interface{}{d.ServerID}
	}
	return "", nil
}

// prependServerID prepends the server ID to an args slice for MySQL.
func (d *DB) prependServerID(args ...interface{}) []interface{} {
	if d.multi() {
		return append([]interface{}{d.ServerID}, args...)
	}
	return args
}

// insertIgnore returns "INSERT OR IGNORE" (SQLite) or "INSERT IGNORE" (MySQL).
func (d *DB) insertIgnore() string {
	if d.Dialect == DialectMySQL {
		return "INSERT IGNORE"
	}
	return "INSERT OR IGNORE"
}

// upsert returns the conflict resolution clause for upsert queries.
// conflictCols: columns in the unique constraint (used by SQLite only).
// updateCols: columns to update on conflict.
func (d *DB) upsert(conflictCols []string, updateCols []string) string {
	if d.Dialect == DialectMySQL {
		parts := make([]string, len(updateCols))
		for i, col := range updateCols {
			parts[i] = col + " = VALUES(" + col + ")"
		}
		return "ON DUPLICATE KEY UPDATE " + strings.Join(parts, ", ")
	}
	parts := make([]string, len(updateCols))
	for i, col := range updateCols {
		parts[i] = col + " = excluded." + col
	}
	return "ON CONFLICT (" + strings.Join(conflictCols, ", ") + ") DO UPDATE SET " + strings.Join(parts, ", ")
}

// isUniqueViolation checks if the error is a unique constraint violation.
func (d *DB) isUniqueViolation(err error) bool {
	if err == nil {
		return false
	}
	if d.Dialect == DialectMySQL {
		var mysqlErr *mysql.MySQLError
		return errors.As(err, &mysqlErr) && mysqlErr.Number == 1062
	}
	return strings.Contains(err.Error(), "UNIQUE constraint failed")
}

// boolToInt converts a Go bool to a SQL integer (0/1).
func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}
