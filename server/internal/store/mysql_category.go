package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type MySQLCategoryStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLCategoryStore(db *sql.DB, serverID int64) *MySQLCategoryStore {
	return &MySQLCategoryStore{db: db, serverID: serverID}
}

func (s *MySQLCategoryStore) Create(name string) (*model.Category, error) {
	now := time.Now()

	var position int
	err := s.db.QueryRow("SELECT COALESCE(MAX(position), 0) + 1 FROM categories WHERE server_id = ?", s.serverID).Scan(&position)
	if err != nil {
		return nil, fmt.Errorf("get max position: %w", err)
	}

	res, err := s.db.Exec(
		"INSERT INTO categories (server_id, name, position, is_system, created_at) VALUES (?, ?, ?, 0, ?)",
		s.serverID, name, position, now,
	)
	if err != nil {
		return nil, fmt.Errorf("insert category: %w", err)
	}

	autoID, _ := res.LastInsertId()
	id := strconv.FormatInt(autoID, 10)

	return &model.Category{ID: id, Name: name, Position: position, IsSystem: false, CreatedAt: now}, nil
}

func (s *MySQLCategoryStore) List() ([]*model.Category, error) {
	rows, err := s.db.Query("SELECT id, name, position, is_system, created_at FROM categories WHERE server_id = ? ORDER BY position, created_at", s.serverID)
	if err != nil {
		return nil, fmt.Errorf("list categories: %w", err)
	}
	defer rows.Close()

	var categories []*model.Category
	for rows.Next() {
		c := &model.Category{}
		var isSystem int
		if err := rows.Scan(&c.ID, &c.Name, &c.Position, &isSystem, &c.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan category: %w", err)
		}
		c.IsSystem = isSystem == 1
		categories = append(categories, c)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate categories: %w", err)
	}
	if categories == nil {
		categories = []*model.Category{}
	}
	return categories, nil
}

func (s *MySQLCategoryStore) Get(id string) (*model.Category, error) {
	c := &model.Category{}
	var isSystem int
	err := s.db.QueryRow(
		"SELECT id, name, position, is_system, created_at FROM categories WHERE server_id = ? AND id = ?", s.serverID, id,
	).Scan(&c.ID, &c.Name, &c.Position, &isSystem, &c.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query category: %w", err)
	}
	c.IsSystem = isSystem == 1
	return c, nil
}

func (s *MySQLCategoryStore) Update(id, name string) (*model.Category, error) {
	res, err := s.db.Exec("UPDATE categories SET name = ? WHERE server_id = ? AND id = ?", name, s.serverID, id)
	if err != nil {
		return nil, fmt.Errorf("update category: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return nil, fmt.Errorf("rows affected: %w", err)
	}
	if n == 0 {
		return nil, ErrNotFound
	}
	return s.Get(id)
}

func (s *MySQLCategoryStore) Delete(id string) error {
	var isSystem int
	err := s.db.QueryRow("SELECT is_system FROM categories WHERE server_id = ? AND id = ?", s.serverID, id).Scan(&isSystem)
	if err == sql.ErrNoRows {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("check system category: %w", err)
	}
	if isSystem == 1 {
		return errors.New("cannot delete system category")
	}

	hasRooms, err := s.HasRooms(id)
	if err != nil {
		return fmt.Errorf("check category rooms: %w", err)
	}
	if hasRooms {
		return errors.New("cannot delete a category that has channels")
	}

	res, err := s.db.Exec("DELETE FROM categories WHERE server_id = ? AND id = ?", s.serverID, id)
	if err != nil {
		return fmt.Errorf("delete category: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *MySQLCategoryStore) Reorder(ids []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare("UPDATE categories SET position = ? WHERE server_id = ? AND id = ?")
	if err != nil {
		return fmt.Errorf("prepare statement: %w", err)
	}
	defer stmt.Close()

	for i, id := range ids {
		if _, err := stmt.Exec(i, s.serverID, id); err != nil {
			return fmt.Errorf("update position for %s: %w", id, err)
		}
	}

	return tx.Commit()
}

func (s *MySQLCategoryStore) HasRooms(id string) (bool, error) {
	var count int
	err := s.db.QueryRow("SELECT COUNT(*) FROM rooms WHERE server_id = ? AND category_id = ?", s.serverID, id).Scan(&count)
	if err != nil {
		return false, fmt.Errorf("count rooms in category: %w", err)
	}
	return count > 0, nil
}
