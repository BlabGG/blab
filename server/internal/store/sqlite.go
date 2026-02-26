package store

import (
	"database/sql"
	"fmt"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type SQLiteRoomStore struct {
	db *sql.DB
}

func NewSQLiteRoomStore(db *sql.DB) *SQLiteRoomStore {
	return &SQLiteRoomStore{db: db}
}

func (s *SQLiteRoomStore) Create(name string, roomType string, categoryID string) (*model.Room, error) {
	var seq int
	err := s.db.QueryRow("UPDATE room_seq SET value = value + 1 WHERE id = 1 RETURNING value").Scan(&seq)
	if err != nil {
		return nil, fmt.Errorf("increment sequence: %w", err)
	}

	id := fmt.Sprintf("room_%d", seq)
	now := time.Now()

	var position int
	err = s.db.QueryRow("SELECT COALESCE(MAX(position), 0) + 1 FROM rooms").Scan(&position)
	if err != nil {
		return nil, fmt.Errorf("get max position: %w", err)
	}

	var catIDArg interface{}
	if categoryID != "" {
		catIDArg = categoryID
	}

	_, err = s.db.Exec("INSERT INTO rooms (id, name, type, position, category_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", id, name, roomType, position, catIDArg, now)
	if err != nil {
		return nil, fmt.Errorf("insert room: %w", err)
	}

	return &model.Room{ID: id, Name: name, Type: roomType, Position: position, CategoryID: categoryID, CreatedAt: now}, nil
}

func (s *SQLiteRoomStore) List() ([]*model.Room, error) {
	rows, err := s.db.Query("SELECT id, name, type, position, audio_quality, COALESCE(category_id, ''), created_at FROM rooms WHERE type != 'dm' ORDER BY position, created_at")
	if err != nil {
		return nil, fmt.Errorf("query rooms: %w", err)
	}
	defer rows.Close()

	var rooms []*model.Room
	for rows.Next() {
		r := &model.Room{}
		if err := rows.Scan(&r.ID, &r.Name, &r.Type, &r.Position, &r.AudioQuality, &r.CategoryID, &r.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan room: %w", err)
		}
		rooms = append(rooms, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate rooms: %w", err)
	}
	if rooms == nil {
		rooms = []*model.Room{}
	}
	return rooms, nil
}

func (s *SQLiteRoomStore) Get(id string) (*model.Room, error) {
	r := &model.Room{}
	err := s.db.QueryRow("SELECT id, name, type, position, audio_quality, COALESCE(category_id, ''), created_at FROM rooms WHERE id = ?", id).
		Scan(&r.ID, &r.Name, &r.Type, &r.Position, &r.AudioQuality, &r.CategoryID, &r.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query room: %w", err)
	}
	return r, nil
}

func (s *SQLiteRoomStore) Update(id, name, audioQuality, categoryID string) (*model.Room, error) {
	var res sql.Result
	var err error
	if categoryID != "" {
		res, err = s.db.Exec("UPDATE rooms SET name = ?, audio_quality = ?, category_id = ? WHERE id = ?", name, audioQuality, categoryID, id)
	} else {
		res, err = s.db.Exec("UPDATE rooms SET name = ?, audio_quality = ? WHERE id = ?", name, audioQuality, id)
	}
	if err != nil {
		return nil, fmt.Errorf("update room: %w", err)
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

func (s *SQLiteRoomStore) Delete(id string) error {
	res, err := s.db.Exec("DELETE FROM rooms WHERE id = ?", id)
	if err != nil {
		return fmt.Errorf("delete room: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("rows affected: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *SQLiteRoomStore) Reorder(ids []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare("UPDATE rooms SET position = ? WHERE id = ?")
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
