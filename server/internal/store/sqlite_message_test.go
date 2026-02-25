package store

import (
	"testing"
)

func TestMessageCreate(t *testing.T) {
	db := setupTestDB(t)
	us := NewSQLiteUserStore(db, func(k string) string { return "/" + k })
	ms := NewSQLiteMessageStore(db)
	rs := NewSQLiteRoomStore(db)

	u, _ := us.Create("msguser", "hash")
	room, _ := rs.Create("general", "text", "")

	msg, err := ms.Create(room.ID, u.ID, "hello world")
	if err != nil {
		t.Fatalf("create message: %v", err)
	}
	if msg.ID != "msg_1" {
		t.Errorf("want id msg_1, got %s", msg.ID)
	}
	if msg.Username != "msguser" {
		t.Errorf("want username msguser, got %s", msg.Username)
	}
	if msg.Content != "hello world" {
		t.Errorf("want content hello world, got %s", msg.Content)
	}
}

func TestMessageListPagination(t *testing.T) {
	db := setupTestDB(t)
	us := NewSQLiteUserStore(db, func(k string) string { return "/" + k })
	ms := NewSQLiteMessageStore(db)
	rs := NewSQLiteRoomStore(db)

	u, _ := us.Create("pageuser", "hash")
	room, _ := rs.Create("chat", "text", "")

	// Create 5 messages
	for i := 0; i < 5; i++ {
		ms.Create(room.ID, u.ID, "msg content")
	}

	// List without cursor (latest first)
	msgs, err := ms.List(room.ID, "", 3)
	if err != nil {
		t.Fatalf("list messages: %v", err)
	}
	if len(msgs) != 3 {
		t.Fatalf("want 3 messages, got %d", len(msgs))
	}
	// Should be newest first
	if msgs[0].ID != "msg_5" {
		t.Errorf("want first msg_5, got %s", msgs[0].ID)
	}

	// List with cursor (before msg_3)
	msgs2, err := ms.List(room.ID, "msg_3", 10)
	if err != nil {
		t.Fatalf("list with cursor: %v", err)
	}
	if len(msgs2) != 2 {
		t.Fatalf("want 2 messages before msg_3, got %d", len(msgs2))
	}
}

func TestMessageLatestIDs(t *testing.T) {
	db := setupTestDB(t)
	us := NewSQLiteUserStore(db, func(k string) string { return "/" + k })
	ms := NewSQLiteMessageStore(db)
	rs := NewSQLiteRoomStore(db)

	u, _ := us.Create("latestuser", "hash")
	room1, _ := rs.Create("room1", "text", "")
	room2, _ := rs.Create("room2", "text", "")

	ms.Create(room1.ID, u.ID, "first")
	ms.Create(room1.ID, u.ID, "second")
	ms.Create(room2.ID, u.ID, "only")

	latest, err := ms.LatestIDs([]string{room1.ID, room2.ID})
	if err != nil {
		t.Fatalf("latest ids: %v", err)
	}
	if latest[room1.ID] != "msg_2" {
		t.Errorf("want msg_2 for room1, got %s", latest[room1.ID])
	}
	if latest[room2.ID] != "msg_3" {
		t.Errorf("want msg_3 for room2, got %s", latest[room2.ID])
	}
}

func TestMessageListEmpty(t *testing.T) {
	db := setupTestDB(t)
	ms := NewSQLiteMessageStore(db)
	rs := NewSQLiteRoomStore(db)

	room, _ := rs.Create("empty", "text", "")
	msgs, err := ms.List(room.ID, "", 50)
	if err != nil {
		t.Fatalf("list empty: %v", err)
	}
	if len(msgs) != 0 {
		t.Errorf("want 0 messages, got %d", len(msgs))
	}
}
