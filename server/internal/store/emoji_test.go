package store

import "testing"

func TestEmojiCreateAndList(t *testing.T) {
	db := setupTestDB(t)
	s := NewEmojiStore(db, func(key string) string { return "/files/" + key })

	created, err := s.Create(testCtx, "smile", "emojis/smile.png")
	if err != nil {
		t.Fatalf("create emoji: %v", err)
	}
	if created.ID != "emoji_1" {
		t.Fatalf("want id emoji_1, got %s", created.ID)
	}
	if created.ImageURL != "/files/emojis/smile.png" {
		t.Fatalf("want resolved URL, got %s", created.ImageURL)
	}

	_, err = s.Create(testCtx, "wave", "emojis/wave.png")
	if err != nil {
		t.Fatalf("create second emoji: %v", err)
	}

	list, err := s.List(testCtx)
	if err != nil {
		t.Fatalf("list emojis: %v", err)
	}
	if len(list) != 2 {
		t.Fatalf("want 2 emojis, got %d", len(list))
	}
	if list[0].Name != "smile" {
		t.Fatalf("want first emoji smile, got %s", list[0].Name)
	}
}

func TestEmojiCreateConflict(t *testing.T) {
	db := setupTestDB(t)
	s := NewEmojiStore(db, func(key string) string { return "/files/" + key })

	if _, err := s.Create(testCtx, "smile", "emojis/smile.png"); err != nil {
		t.Fatalf("create emoji: %v", err)
	}
	if _, err := s.Create(testCtx, "smile", "emojis/other.png"); err != ErrConflict {
		t.Fatalf("want ErrConflict, got %v", err)
	}
}

func TestEmojiGetAndDelete(t *testing.T) {
	db := setupTestDB(t)
	s := NewEmojiStore(db, func(key string) string { return "/files/" + key })

	created, err := s.Create(testCtx, "smile", "emojis/smile.png")
	if err != nil {
		t.Fatalf("create emoji: %v", err)
	}

	got, err := s.Get(testCtx, created.ID)
	if err != nil {
		t.Fatalf("get emoji: %v", err)
	}
	if got.Name != "smile" {
		t.Fatalf("want smile, got %s", got.Name)
	}

	if err := s.Delete(testCtx, created.ID); err != nil {
		t.Fatalf("delete emoji: %v", err)
	}
	if _, err := s.Get(testCtx, created.ID); err != ErrNotFound {
		t.Fatalf("want ErrNotFound after delete, got %v", err)
	}
}
