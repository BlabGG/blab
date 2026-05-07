package store

import (
	"context"
	"database/sql"
	"fmt"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

type emojiStore struct {
	d          *DB
	resolveURL func(string) string
}

func NewEmojiStore(d *DB, resolveURL func(string) string) EmojiStore {
	return &emojiStore{d: d, resolveURL: resolveURL}
}

func (s *emojiStore) imageURL(path string) string {
	if path == "" {
		return ""
	}
	return s.resolveURL(path)
}

func scanEmoji(row interface {
	Scan(dest ...interface{}) error
}, resolveURL func(string) string) (*model.Emoji, error) {
	e := &model.Emoji{}
	if err := row.Scan(&e.ID, &e.Name, &e.ImagePath, &e.CreatedAt); err != nil {
		return nil, err
	}
	if e.ImagePath != "" {
		e.ImageURL = resolveURL(e.ImagePath)
	}
	return e, nil
}

func (s *emojiStore) List(ctx context.Context) ([]*model.Emoji, error) {
	where, args := s.d.serverWhere()
	rows, err := s.d.QueryContext(ctx,
		"SELECT id, name, image_path, created_at FROM emojis "+where+" ORDER BY name ASC",
		args...,
	)
	if err != nil {
		return nil, fmt.Errorf("list emojis: %w", err)
	}
	defer rows.Close()
	var out []*model.Emoji
	for rows.Next() {
		e, err := scanEmoji(rows, s.resolveURL)
		if err != nil {
			return nil, fmt.Errorf("scan emoji: %w", err)
		}
		out = append(out, e)
	}
	if out == nil {
		out = []*model.Emoji{}
	}
	return out, rows.Err()
}

func (s *emojiStore) Create(ctx context.Context, name, imagePath string) (*model.Emoji, error) {
	id, err := s.d.nextID(ctx, s.d, "emoji_seq", "emoji")
	if err != nil {
		return nil, fmt.Errorf("next emoji id: %w", err)
	}
	now := time.Now()

	var query string
	var args []interface{}
	if s.d.multi() {
		query = "INSERT INTO emojis (server_id, name, image_path, created_at) VALUES (?, ?, ?, ?)"
		args = []interface{}{s.d.ServerID, name, imagePath, now}
	} else {
		query = "INSERT INTO emojis (id, server_id, name, image_path, created_at) VALUES (?, ?, ?, ?, ?)"
		args = []interface{}{id, s.d.ServerID, name, imagePath, now}
	}
	res, err := s.d.ExecContext(ctx, query, args...)
	if err != nil {
		if s.d.isUniqueViolation(err) {
			return nil, ErrConflict
		}
		return nil, fmt.Errorf("insert emoji: %w", err)
	}
	finalID := s.d.idFromResult(res, id)
	return &model.Emoji{
		ID:        finalID,
		Name:      name,
		ImagePath: imagePath,
		ImageURL:  s.imageURL(imagePath),
		CreatedAt: now,
	}, nil
}

func (s *emojiStore) Get(ctx context.Context, id string) (*model.Emoji, error) {
	filt, args := s.d.serverFilter()
	args = append(args, id)
	e, err := scanEmoji(
		s.d.QueryRowContext(ctx, "SELECT id, name, image_path, created_at FROM emojis WHERE "+filt+"id = ?", args...),
		s.resolveURL,
	)
	if err == sql.ErrNoRows {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query emoji: %w", err)
	}
	return e, nil
}

func (s *emojiStore) Delete(ctx context.Context, id string) error {
	filt, args := s.d.serverFilter()
	args = append(args, id)
	res, err := s.d.ExecContext(ctx, "DELETE FROM emojis WHERE "+filt+"id = ?", args...)
	if err != nil {
		return fmt.Errorf("delete emoji: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
