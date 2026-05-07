package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type roomStore struct{ d *DB }

func NewRoomStore(d *DB) RoomStore { return &roomStore{d: d} }

func (s *roomStore) Create(ctx context.Context, name string, roomType string, categoryID string) (*model.Room, error) {
	id, err := s.d.nextID(ctx, s.d, "room_seq", "room")
	if err != nil {
		return nil, fmt.Errorf("next room id: %w", err)
	}
	now := time.Now()

	where, wArgs := s.d.serverWhere()
	var position int
	err = s.d.QueryRowContext(ctx, "SELECT COALESCE(MAX(position), 0) + 1 FROM rooms "+where, wArgs...).Scan(&position)
	if err != nil {
		return nil, fmt.Errorf("get max position: %w", err)
	}

	var catIDArg interface{}
	if categoryID != "" {
		catIDArg = categoryID
	}

	var query string
	var args []interface{}
	if s.d.multi() {
		query = "INSERT INTO rooms (server_id, name, type, position, category_id, created_at) VALUES (?, ?, ?, ?, ?, ?)"
		args = []interface{}{s.d.ServerID, name, roomType, position, catIDArg, now}
	} else {
		query = "INSERT INTO rooms (id, server_id, name, type, position, category_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
		args = []interface{}{id, s.d.ServerID, name, roomType, position, catIDArg, now}
	}
	res, err := s.d.ExecContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("insert room: %w", err)
	}
	finalID := s.d.idFromResult(res, id)
	return &model.Room{ID: finalID, Name: name, Type: roomType, Position: position, CategoryID: categoryID, CreatedAt: now}, nil
}

func (s *roomStore) List(ctx context.Context) ([]*model.Room, error) {
	filt, args := s.d.serverFilter()
	rows, err := s.d.QueryContext(ctx,
		"SELECT id, name, type, position, audio_quality, COALESCE(category_id, ''), created_at FROM rooms WHERE "+filt+"type != 'dm' ORDER BY position, created_at",
		args...,
	)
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

func (s *roomStore) Get(ctx context.Context, id string) (*model.Room, error) {
	r := &model.Room{}
	filt, args := s.d.serverFilter()
	args = append(args, id)
	err := s.d.QueryRowContext(ctx,
		"SELECT id, name, type, position, audio_quality, COALESCE(category_id, ''), created_at FROM rooms WHERE "+filt+"id = ?",
		args...,
	).Scan(&r.ID, &r.Name, &r.Type, &r.Position, &r.AudioQuality, &r.CategoryID, &r.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query room: %w", err)
	}
	return r, nil
}

func (s *roomStore) Update(ctx context.Context, id, name, audioQuality, categoryID string) (*model.Room, error) {
	var res sql.Result
	var err error
	if categoryID != "" {
		filt, fArgs := s.d.serverFilter()
		args := append([]interface{}{name, audioQuality, categoryID}, fArgs...)
		args = append(args, id)
		res, err = s.d.ExecContext(ctx, "UPDATE rooms SET name = ?, audio_quality = ?, category_id = ? WHERE "+filt+"id = ?", args...)
	} else {
		filt, fArgs := s.d.serverFilter()
		args := append([]interface{}{name, audioQuality}, fArgs...)
		args = append(args, id)
		res, err = s.d.ExecContext(ctx, "UPDATE rooms SET name = ?, audio_quality = ? WHERE "+filt+"id = ?", args...)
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
	return s.Get(ctx, id)
}

func (s *roomStore) Delete(ctx context.Context, id string) error {
	filt, args := s.d.serverFilter()
	args = append(args, id)
	res, err := s.d.ExecContext(ctx, "DELETE FROM rooms WHERE "+filt+"id = ?", args...)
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

func (s *roomStore) Reorder(ctx context.Context, ids []string) error {
	tx, err := s.d.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer tx.Rollback()

	stmt, err := tx.PrepareContext(ctx, "UPDATE rooms SET position = ? WHERE server_id = ? AND id = ?")
	if err != nil {
		return fmt.Errorf("prepare statement: %w", err)
	}
	defer stmt.Close()

	for i, id := range ids {
		if _, err := stmt.ExecContext(ctx, i, s.d.ServerID, id); err != nil {
			return fmt.Errorf("update position for %s: %w", id, err)
		}
	}
	return tx.Commit()
}
