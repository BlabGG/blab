package store

import (
	"testing"

	"github.com/dlett/blab/server/internal/model"
)

func TestMessageCreate(t *testing.T) {
	db := setupTestDB(t)
	us := NewUserStore(db, func(k string) string { return "/" + k })
	ms := NewMessageStore(db)
	rs := NewRoomStore(db)

	u, _ := us.Create(testCtx, "msguser", "hash")
	room, _ := rs.Create(testCtx, "general", "text", "")

	msg, err := ms.Create(testCtx, room.ID, u.ID, "hello world")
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

func TestMessageCreateWithAttachments(t *testing.T) {
	db := setupTestDB(t)
	us := NewUserStore(db, func(k string) string { return "/" + k })
	ms := NewMessageStore(db, func(k string) string { return "/files/" + k })
	rs := NewRoomStore(db)

	u, _ := us.Create(testCtx, "attachuser", "hash")
	room, _ := rs.Create(testCtx, "media", "text", "")

	msg, err := ms.CreateWithAttachments(testCtx, room.ID, u.ID, "see this", []model.MessageAttachmentInput{
		{
			FileName:    "photo.png",
			ContentType: "image/png",
			SizeBytes:   1234,
			Kind:        "image",
			StorageKey:  "message-attachments/room_1/photo.png",
		},
	})
	if err != nil {
		t.Fatalf("create message with attachments: %v", err)
	}
	if len(msg.Attachments) != 1 {
		t.Fatalf("want 1 attachment, got %d", len(msg.Attachments))
	}
	if msg.Attachments[0].ID != "att_1" {
		t.Errorf("want attachment id att_1, got %s", msg.Attachments[0].ID)
	}
	if msg.Attachments[0].URL != "/files/message-attachments/room_1/photo.png" {
		t.Errorf("unexpected attachment url %q", msg.Attachments[0].URL)
	}

	listed, err := ms.List(testCtx, room.ID, "", 10)
	if err != nil {
		t.Fatalf("list messages: %v", err)
	}
	if len(listed) != 1 || len(listed[0].Attachments) != 1 {
		t.Fatalf("listed attachments = %#v", listed)
	}

	got, err := ms.Get(testCtx, msg.ID)
	if err != nil {
		t.Fatalf("get message: %v", err)
	}
	if len(got.Attachments) != 1 || got.Attachments[0].FileName != "photo.png" {
		t.Fatalf("got attachments = %#v", got.Attachments)
	}
}

func TestMessageListPagination(t *testing.T) {
	db := setupTestDB(t)
	us := NewUserStore(db, func(k string) string { return "/" + k })
	ms := NewMessageStore(db)
	rs := NewRoomStore(db)

	u, _ := us.Create(testCtx, "pageuser", "hash")
	room, _ := rs.Create(testCtx, "chat", "text", "")

	// Create 5 messages
	for i := 0; i < 5; i++ {
		ms.Create(testCtx, room.ID, u.ID, "msg content")
	}

	// List without cursor (latest first)
	msgs, err := ms.List(testCtx, room.ID, "", 3)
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
	msgs2, err := ms.List(testCtx, room.ID, "msg_3", 10)
	if err != nil {
		t.Fatalf("list with cursor: %v", err)
	}
	if len(msgs2) != 2 {
		t.Fatalf("want 2 messages before msg_3, got %d", len(msgs2))
	}
}

func TestMessageListPaginationSameTimestamp(t *testing.T) {
	db := setupTestDB(t)
	us := NewUserStore(db, func(k string) string { return "/" + k })
	ms := NewMessageStore(db)
	rs := NewRoomStore(db)

	u, _ := us.Create(testCtx, "sameclock", "hash")
	room, _ := rs.Create(testCtx, "chat", "text", "")

	for i := 0; i < 5; i++ {
		if _, err := ms.Create(testCtx, room.ID, u.ID, "msg content"); err != nil {
			t.Fatalf("create message %d: %v", i, err)
		}
	}
	if _, err := db.Exec("UPDATE messages SET created_at = ?", "2026-01-01 00:00:00"); err != nil {
		t.Fatalf("pin timestamps: %v", err)
	}

	msgs, err := ms.List(testCtx, room.ID, "msg_3", 10)
	if err != nil {
		t.Fatalf("list with cursor: %v", err)
	}
	if len(msgs) != 2 {
		t.Fatalf("want 2 messages before msg_3, got %d", len(msgs))
	}
	if msgs[0].ID != "msg_2" || msgs[1].ID != "msg_1" {
		t.Fatalf("want msg_2,msg_1 before msg_3, got %s,%s", msgs[0].ID, msgs[1].ID)
	}
}

func TestMessageLatestIDs(t *testing.T) {
	db := setupTestDB(t)
	us := NewUserStore(db, func(k string) string { return "/" + k })
	ms := NewMessageStore(db)
	rs := NewRoomStore(db)

	u, _ := us.Create(testCtx, "latestuser", "hash")
	room1, _ := rs.Create(testCtx, "room1", "text", "")
	room2, _ := rs.Create(testCtx, "room2", "text", "")

	ms.Create(testCtx, room1.ID, u.ID, "first")
	ms.Create(testCtx, room1.ID, u.ID, "second")
	ms.Create(testCtx, room2.ID, u.ID, "only")

	latest, err := ms.LatestIDs(testCtx, []string{room1.ID, room2.ID})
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
	ms := NewMessageStore(db)
	rs := NewRoomStore(db)

	room, _ := rs.Create(testCtx, "empty", "text", "")
	msgs, err := ms.List(testCtx, room.ID, "", 50)
	if err != nil {
		t.Fatalf("list empty: %v", err)
	}
	if len(msgs) != 0 {
		t.Errorf("want 0 messages, got %d", len(msgs))
	}
}
