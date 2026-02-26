package store

import (
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type categoryStore struct{ d *DB }

func NewCategoryStore(d *DB) CategoryStore { return &categoryStore{d: d} }

func (s *categoryStore) Create(name string) (*model.Category, error) {
	id, err := s.d.nextID(s.d, "category_seq", "cat")
	if err != nil {
		return nil, fmt.Errorf("next category id: %w", err)
	}
	now := time.Now()

	where, wArgs := s.d.serverWhere()
	var position int
	err = s.d.QueryRow("SELECT COALESCE(MAX(position), 0) + 1 FROM categories "+where, wArgs...).Scan(&position)
	if err != nil {
		return nil, fmt.Errorf("get max position: %w", err)
	}

	var query string
	var args []interface{}
	if s.d.multi() {
		query = "INSERT INTO categories (server_id, name, position, is_system, created_at) VALUES (?, ?, ?, 0, ?)"
		args = []interface{}{s.d.ServerID, name, position, now}
	} else {
		query = "INSERT INTO categories (id, name, position, is_system, created_at) VALUES (?, ?, ?, 0, ?)"
		args = []interface{}{id, name, position, now}
	}
	res, err := s.d.Exec(query, args...)
	if err != nil {
		return nil, fmt.Errorf("insert category: %w", err)
	}
	finalID := s.d.idFromResult(res, id)
	return &model.Category{ID: finalID, Name: name, Position: position, IsSystem: false, CreatedAt: now}, nil
}

func (s *categoryStore) List() ([]*model.Category, error) {
	filt, args := s.d.serverFilter()
	var query string
	if s.d.multi() {
		query = "SELECT id, name, position, is_system, created_at FROM categories WHERE " + filt[:len(filt)-5] + " ORDER BY position, created_at"
	} else {
		query = "SELECT id, name, position, is_system, created_at FROM categories ORDER BY position, created_at"
	}
	rows, err := s.d.Query(query, args...)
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

func (s *categoryStore) Get(id string) (*model.Category, error) {
	c := &model.Category{}
	var isSystem int
	filt, args := s.d.serverFilter()
	args = append(args, id)
	err := s.d.QueryRow(
		"SELECT id, name, position, is_system, created_at FROM categories WHERE "+filt+"id = ?", args...,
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

func (s *categoryStore) Update(id, name string) (*model.Category, error) {
	filt, fArgs := s.d.serverFilter()
	args := append([]interface{}{name}, fArgs...)
	args = append(args, id)
	res, err := s.d.Exec("UPDATE categories SET name = ? WHERE "+filt+"id = ?", args...)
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

func (s *categoryStore) Delete(id string) error {
	filt, fArgs := s.d.serverFilter()

	checkArgs := append(append([]interface{}{}, fArgs...), id)
	var isSystem int
	err := s.d.QueryRow("SELECT is_system FROM categories WHERE "+filt+"id = ?", checkArgs...).Scan(&isSystem)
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

	delArgs := append(append([]interface{}{}, fArgs...), id)
	res, err := s.d.Exec("DELETE FROM categories WHERE "+filt+"id = ?", delArgs...)
	if err != nil {
		return fmt.Errorf("delete category: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *categoryStore) Reorder(ids []string) error {
	tx, err := s.d.Begin()
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	var query string
	if s.d.multi() {
		query = "UPDATE categories SET position = ? WHERE server_id = ? AND id = ?"
	} else {
		query = "UPDATE categories SET position = ? WHERE id = ?"
	}
	stmt, err := tx.Prepare(query)
	if err != nil {
		return fmt.Errorf("prepare statement: %w", err)
	}
	defer stmt.Close()

	for i, id := range ids {
		var execErr error
		if s.d.multi() {
			_, execErr = stmt.Exec(i, s.d.ServerID, id)
		} else {
			_, execErr = stmt.Exec(i, id)
		}
		if execErr != nil {
			return fmt.Errorf("update position for %s: %w", id, execErr)
		}
	}
	return tx.Commit()
}

func (s *categoryStore) HasRooms(id string) (bool, error) {
	filt, args := s.d.serverFilter()
	args = append(args, id)
	var count int
	err := s.d.QueryRow("SELECT COUNT(*) FROM rooms WHERE "+filt+"category_id = ?", args...).Scan(&count)
	if err != nil {
		return false, fmt.Errorf("count rooms in category: %w", err)
	}
	return count > 0, nil
}
