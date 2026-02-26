package store

import (
	"database/sql"
	"fmt"
	"strconv"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type MySQLRoomStore struct {
	db       *sql.DB
	serverID int64
}

func NewMySQLRoomStore(db *sql.DB, serverID int64) *MySQLRoomStore {
	return &MySQLRoomStore{db: db, serverID: serverID}
}

func (s *MySQLRoomStore) Create(name string, roomType string, categoryID string) (*model.Room, error) {
	now := time.Now()

	var position int
	err := s.db.QueryRow("SELECT COALESCE(MAX(position), 0) + 1 FROM rooms WHERE server_id = ?", s.serverID).Scan(&position)
	if err != nil {
		return nil, fmt.Errorf("get max position: %w", err)
	}

	var catIDArg interface{}
	if categoryID != "" {
		catIDArg = categoryID
	}

	res, err := s.db.Exec("INSERT INTO rooms (server_id, name, type, position, category_id, created_at) VALUES (?, ?, ?, ?, ?, ?)", s.serverID, name, roomType, position, catIDArg, now)
	if err != nil {
		return nil, fmt.Errorf("insert room: %w", err)
	}

	autoID, _ := res.LastInsertId()
	id := strconv.FormatInt(autoID, 10)

	return &model.Room{ID: id, Name: name, Type: roomType, Position: position, CategoryID: categoryID, CreatedAt: now}, nil
}

func (s *MySQLRoomStore) List() ([]*model.Room, error) {
	rows, err := s.db.Query("SELECT id, name, type, position, audio_quality, COALESCE(category_id, ''), created_at FROM rooms WHERE server_id = ? AND type != 'dm' ORDER BY position, created_at", s.serverID)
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

func (s *MySQLRoomStore) Get(id string) (*model.Room, error) {
	r := &model.Room{}
	err := s.db.QueryRow("SELECT id, name, type, position, audio_quality, COALESCE(category_id, ''), created_at FROM rooms WHERE server_id = ? AND id = ?", s.serverID, id).
		Scan(&r.ID, &r.Name, &r.Type, &r.Position, &r.AudioQuality, &r.CategoryID, &r.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query room: %w", err)
	}
	return r, nil
}

func (s *MySQLRoomStore) Update(id, name, audioQuality, categoryID string) (*model.Room, error) {
	var res sql.Result
	var err error
	if categoryID != "" {
		res, err = s.db.Exec("UPDATE rooms SET name = ?, audio_quality = ?, category_id = ? WHERE server_id = ? AND id = ?", name, audioQuality, categoryID, s.serverID, id)
	} else {
		res, err = s.db.Exec("UPDATE rooms SET name = ?, audio_quality = ? WHERE server_id = ? AND id = ?", name, audioQuality, s.serverID, id)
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

func (s *MySQLRoomStore) Delete(id string) error {
	res, err := s.db.Exec("DELETE FROM rooms WHERE server_id = ? AND id = ?", s.serverID, id)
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

func (s *MySQLRoomStore) Reorder(ids []string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	stmt, err := tx.Prepare("UPDATE rooms SET position = ? WHERE server_id = ? AND id = ?")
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
