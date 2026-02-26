package store

import (
	"database/sql"
	"fmt"
	"strings"

	"github.com/dlett/blab/server/internal/model"
)

type SQLiteReactionStore struct {
	db *sql.DB
}

func NewSQLiteReactionStore(db *sql.DB) *SQLiteReactionStore {
	return &SQLiteReactionStore{db: db}
}

func (s *SQLiteReactionStore) Toggle(messageID, userID, emoji string) (bool, error) {
	res, err := s.db.Exec(
		`DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`,
		messageID, userID, emoji,
	)
	if err != nil {
		return false, fmt.Errorf("delete reaction: %w", err)
	}
	n, _ := res.RowsAffected()
	if n > 0 {
		return false, nil
	}
	_, err = s.db.Exec(
		`INSERT INTO reactions (message_id, user_id, emoji) VALUES (?, ?, ?)`,
		messageID, userID, emoji,
	)
	if err != nil {
		return false, fmt.Errorf("insert reaction: %w", err)
	}
	return true, nil
}

func (s *SQLiteReactionStore) ListForMessages(messageIDs []string) (map[string][]model.Reaction, error) {
	if len(messageIDs) == 0 {
		return nil, nil
	}

	placeholders := make([]string, len(messageIDs))
	args := make([]interface{}, len(messageIDs))
	for i, id := range messageIDs {
		placeholders[i] = "?"
		args[i] = id
	}

	query := `SELECT message_id, emoji, user_id FROM reactions
		WHERE message_id IN (` + strings.Join(placeholders, ",") + `)
		ORDER BY message_id, emoji, created_at`

	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("list reactions: %w", err)
	}
	defer rows.Close()

	// Group by (message_id, emoji)
	type key struct {
		msgID, emoji string
	}
	grouped := make(map[key][]string)
	order := make(map[string][]string) // msgID -> ordered unique emojis

	for rows.Next() {
		var msgID, emoji, userID string
		if err := rows.Scan(&msgID, &emoji, &userID); err != nil {
			return nil, fmt.Errorf("scan reaction: %w", err)
		}
		k := key{msgID, emoji}
		if _, exists := grouped[k]; !exists {
			order[msgID] = append(order[msgID], emoji)
		}
		grouped[k] = append(grouped[k], userID)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate reactions: %w", err)
	}

	result := make(map[string][]model.Reaction, len(order))
	for msgID, emojis := range order {
		for _, emoji := range emojis {
			userIDs := grouped[key{msgID, emoji}]
			result[msgID] = append(result[msgID], model.Reaction{
				Emoji:   emoji,
				Count:   len(userIDs),
				UserIDs: userIDs,
			})
		}
	}
	return result, nil
}
