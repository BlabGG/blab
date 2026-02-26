package store

import (
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type SQLiteCategoryStore struct {
	db *sql.DB
}

func NewSQLiteCategoryStore(db *sql.DB) *SQLiteCategoryStore {
	return &SQLiteCategoryStore{db: db}
}

func (s *SQLiteCategoryStore) Create(name string) (*model.Category, error) {
	var seq int
	err := s.db.QueryRow("UPDATE category_seq SET value = value + 1 WHERE id = 1 RETURNING value").Scan(&seq)
	if err != nil {
		return nil, fmt.Errorf("increment category sequence: %w", err)
	}

	id := fmt.Sprintf("cat_%d", seq)
	now := time.Now()

	var position int
	err = s.db.QueryRow("SELECT COALESCE(MAX(position), 0) + 1 FROM categories").Scan(&position)
	if err != nil {
		return nil, fmt.Errorf("get max position: %w", err)
	}

	_, err = s.db.Exec(
		"INSERT INTO categories (id, name, position, is_system, created_at) VALUES (?, ?, ?, 0, ?)",
		id, name, position, now,
	)
	if err != nil {
		return nil, fmt.Errorf("insert category: %w", err)
	}

	return &model.Category{ID: id, Name: name, Position: position, IsSystem: false, CreatedAt: now}, nil
}

func (s *SQLiteCategoryStore) List() ([]*model.Category, error) {
	rows, err := s.db.Query("SELECT id, name, position, is_system, created_at FROM categories ORDER BY position, created_at")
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

func (s *SQLiteCategoryStore) Get(id string) (*model.Category, error) {
	c := &model.Category{}
	var isSystem int
	err := s.db.QueryRow(
		"SELECT id, name, position, is_system, created_at FROM categories WHERE id = ?", id,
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

func (s *SQLiteCategoryStore) Update(id, name string) (*model.Category, error) {
	res, err := s.db.Exec("UPDATE categories SET name = ? WHERE id = ?", name, id)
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

func (s *SQLiteCategoryStore) Delete(id string) error {
	var isSystem int
	err := s.db.QueryRow("SELECT is_system FROM categories WHERE id = ?", id).Scan(&isSystem)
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

	res, err := s.db.Exec("DELETE FROM categories WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete category: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *SQLiteCategoryStore) Reorder(ids []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare("UPDATE categories SET position = ? WHERE id = ?")
	if err != nil {
		return fmt.Errorf("prepare statement: %w", err)
	}
	defer stmt.Close()

	for i, id := range ids {
		if _, err := stmt.Exec(i, id); err != nil {
			return fmt.Errorf("update position for %s: %w", id, err)
		}
	}

	return tx.Commit()
}

func (s *SQLiteCategoryStore) HasRooms(id string) (bool, error) {
	var count int
	err := s.db.QueryRow("SELECT COUNT(*) FROM rooms WHERE category_id = ?", id).Scan(&count)
	if err != nil {
		return false, fmt.Errorf("count rooms in category: %w", err)
	}
	return count > 0, nil
}
