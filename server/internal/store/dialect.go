package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"

	"github.com/dlett/blab/server/pkg/observability"
	"github.com/getsentry/sentry-go"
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
	ServerID int64
}

func (d *DB) ExecContext(ctx context.Context, query string, args ...interface{}) (sql.Result, error) {
	spanCtx, span := observability.StartSQLSpan(ctx, d.sqlSystem(), query)
	res, err := d.DB.ExecContext(spanCtx, query, args...)
	observability.FinishSpan(span, err)
	return res, err
}

func (d *DB) QueryContext(ctx context.Context, query string, args ...interface{}) (*Rows, error) {
	spanCtx, span := observability.StartSQLSpan(ctx, d.sqlSystem(), query)
	rows, err := d.DB.QueryContext(spanCtx, query, args...)
	if err != nil {
		observability.FinishSpan(span, err)
		return nil, err
	}
	return &Rows{Rows: rows, span: span}, nil
}

func (d *DB) QueryRowContext(ctx context.Context, query string, args ...interface{}) *Row {
	spanCtx, span := observability.StartSQLSpan(ctx, d.sqlSystem(), query)
	return &Row{row: d.DB.QueryRowContext(spanCtx, query, args...), span: span}
}

func (d *DB) BeginTx(ctx context.Context, opts *sql.TxOptions) (*Tx, error) {
	spanCtx, span := observability.StartSpan(ctx, "db.sql.transaction", "SQL transaction")
	if span != nil {
		span.SetData("db.system", d.sqlSystem())
		span.SetData("db.operation", "TRANSACTION")
	}
	tx, err := d.DB.BeginTx(spanCtx, opts)
	if err != nil {
		observability.FinishSpan(span, err)
		return nil, err
	}
	return &Tx{tx: tx, db: d, span: span}, nil
}

func (d *DB) sqlSystem() string {
	if d.Dialect == DialectMySQL {
		return "mysql"
	}
	return "sqlite"
}

type Row struct {
	row        *sql.Row
	span       *sentry.Span
	finishOnce sync.Once
}

func (r *Row) Scan(dest ...interface{}) error {
	err := r.row.Scan(dest...)
	r.finishOnce.Do(func() {
		observability.FinishSpan(r.span, err)
	})
	return err
}

type Rows struct {
	*sql.Rows
	span     *sentry.Span
	closeMu  sync.Mutex
	finished bool
	err      error
}

func (r *Rows) Err() error {
	err := r.Rows.Err()
	if err != nil {
		r.err = err
	}
	return err
}

func (r *Rows) Close() error {
	err := r.Rows.Close()
	if err != nil {
		r.err = err
	}
	r.finish()
	return err
}

func (r *Rows) finish() {
	r.closeMu.Lock()
	defer r.closeMu.Unlock()
	if r.finished {
		return
	}
	r.finished = true
	observability.FinishSpan(r.span, r.err)
}

type Tx struct {
	tx       *sql.Tx
	db       *DB
	span     *sentry.Span
	finishMu sync.Mutex
	finished bool
}

func (tx *Tx) ExecContext(ctx context.Context, query string, args ...interface{}) (sql.Result, error) {
	spanCtx, span := observability.StartSQLSpan(ctx, tx.db.sqlSystem(), query)
	res, err := tx.tx.ExecContext(spanCtx, query, args...)
	observability.FinishSpan(span, err)
	return res, err
}

func (tx *Tx) QueryContext(ctx context.Context, query string, args ...interface{}) (*Rows, error) {
	spanCtx, span := observability.StartSQLSpan(ctx, tx.db.sqlSystem(), query)
	rows, err := tx.tx.QueryContext(spanCtx, query, args...)
	if err != nil {
		observability.FinishSpan(span, err)
		return nil, err
	}
	return &Rows{Rows: rows, span: span}, nil
}

func (tx *Tx) QueryRowContext(ctx context.Context, query string, args ...interface{}) *Row {
	spanCtx, span := observability.StartSQLSpan(ctx, tx.db.sqlSystem(), query)
	return &Row{row: tx.tx.QueryRowContext(spanCtx, query, args...), span: span}
}

func (tx *Tx) PrepareContext(ctx context.Context, query string) (*Stmt, error) {
	stmt, err := tx.tx.PrepareContext(ctx, query)
	if err != nil {
		return nil, err
	}
	return &Stmt{stmt: stmt, db: tx.db, query: query}, nil
}

func (tx *Tx) Commit() error {
	err := tx.tx.Commit()
	tx.finish(err)
	return err
}

func (tx *Tx) Rollback() error {
	err := tx.tx.Rollback()
	if errors.Is(err, sql.ErrTxDone) {
		return err
	}
	tx.finish(err)
	return err
}

func (tx *Tx) finish(err error) {
	tx.finishMu.Lock()
	defer tx.finishMu.Unlock()
	if tx.finished {
		return
	}
	tx.finished = true
	observability.FinishSpan(tx.span, err)
}

type Stmt struct {
	stmt  *sql.Stmt
	db    *DB
	query string
}

func (s *Stmt) ExecContext(ctx context.Context, args ...interface{}) (sql.Result, error) {
	spanCtx, span := observability.StartSQLSpan(ctx, s.db.sqlSystem(), s.query)
	res, err := s.stmt.ExecContext(spanCtx, args...)
	observability.FinishSpan(span, err)
	return res, err
}

func (s *Stmt) Close() error {
	return s.stmt.Close()
}

// NewSQLiteDB returns a DB configured for SQLite (single-server mode).
func NewSQLiteDB(db *sql.DB) *DB {
	return &DB{DB: db, Dialect: DialectSQLite, ServerID: 1}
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
	QueryRowContext(ctx context.Context, query string, args ...interface{}) *Row
	ExecContext(ctx context.Context, query string, args ...interface{}) (sql.Result, error)
}

// nextID generates the next ID for entities using application-level IDs.
// For SQLite, it increments a sequence table and returns "prefix_N".
// For MySQL, it returns "" — the caller should use idFromResult after INSERT.
func (d *DB) nextID(ctx context.Context, q querier, seqTable, prefix string) (string, error) {
	if d.Dialect == DialectSQLite {
		var seq int
		err := q.QueryRowContext(ctx, fmt.Sprintf("UPDATE %s SET value = value + 1 WHERE id = 1 RETURNING value", seqTable)).Scan(&seq)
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

// serverFilter returns ("server_id = ? AND ", [serverID]) for use in WHERE clauses.
// For JOIN queries where server_id would be ambiguous, use serverFilterFor instead.
func (d *DB) serverFilter() (string, []interface{}) {
	return "server_id = ? AND ", []interface{}{d.ServerID}
}

// serverFilterFor is like serverFilter but qualifies the column with a table alias.
func (d *DB) serverFilterFor(alias string) (string, []interface{}) {
	return alias + ".server_id = ? AND ", []interface{}{d.ServerID}
}

// serverWhere returns "WHERE server_id = ?" with appropriate args.
// Use when the server filter is the only WHERE condition.
func (d *DB) serverWhere() (string, []interface{}) {
	return "WHERE server_id = ?", []interface{}{d.ServerID}
}

// prependServerID prepends the server ID to an args slice.
func (d *DB) prependServerID(args ...interface{}) []interface{} {
	return append([]interface{}{d.ServerID}, args...)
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
