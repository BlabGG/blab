package store

import (
	"testing"
	"time"
)

func TestUserCreate(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	u, err := s.Create("alice", "hash123")
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	if u.Username != "alice" {
		t.Errorf("want username alice, got %s", u.Username)
	}
	if u.ID != "user_1" {
		t.Errorf("want id user_1, got %s", u.ID)
	}
}

func TestUserGetByID(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	created, _ := s.Create("bob", "hash")
	got, err := s.GetByID(created.ID)
	if err != nil {
		t.Fatalf("get by id: %v", err)
	}
	if got.Username != "bob" {
		t.Errorf("want username bob, got %s", got.Username)
	}
}

func TestUserGetByUsername(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	s.Create("charlie", "secrethash")
	u, hash, err := s.GetByUsername("charlie")
	if err != nil {
		t.Fatalf("get by username: %v", err)
	}
	if u.Username != "charlie" {
		t.Errorf("want username charlie, got %s", u.Username)
	}
	if hash != "secrethash" {
		t.Errorf("want hash secrethash, got %s", hash)
	}
}

func TestSetAvatarPathReturnsPreviousPath(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	u, err := s.Create("avataruser", "hash")
	if err != nil {
		t.Fatalf("create user: %v", err)
	}
	previous, err := s.SetAvatarPath(u.ID, "avatars/user_1/1/128.jpg")
	if err != nil {
		t.Fatalf("set initial avatar path: %v", err)
	}
	if previous != "" {
		t.Fatalf("initial previous path = %q, want empty", previous)
	}
	previous, err = s.SetAvatarPath(u.ID, "avatars/user_1/2/128.jpg")
	if err != nil {
		t.Fatalf("replace avatar path: %v", err)
	}
	if got, want := previous, "avatars/user_1/1/128.jpg"; got != want {
		t.Fatalf("previous path = %q, want %q", got, want)
	}
	got, err := s.GetByID(u.ID)
	if err != nil {
		t.Fatalf("get user: %v", err)
	}
	if got.AvatarPath != "avatars/user_1/2/128.jpg" {
		t.Fatalf("persisted avatar path = %q", got.AvatarPath)
	}
}

func TestUserDuplicateUsername(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	s.Create("dup", "hash1")
	_, err := s.Create("dup", "hash2")
	if err != ErrConflict {
		t.Errorf("want ErrConflict, got %v", err)
	}
}

func TestSessionLifecycle(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := s.Create("sessuser", "hash")

	// Create session
	token := "test-token-123"
	expires := time.Now().Add(1 * time.Hour)
	if err := s.CreateSession(u.ID, token, expires); err != nil {
		t.Fatalf("create session: %v", err)
	}

	// Get session
	got, err := s.GetSession(token)
	if err != nil {
		t.Fatalf("get session: %v", err)
	}
	if got.ID != u.ID {
		t.Errorf("want user id %s, got %s", u.ID, got.ID)
	}

	// Delete session
	if err := s.DeleteSession(token); err != nil {
		t.Fatalf("delete session: %v", err)
	}
	_, err = s.GetSession(token)
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound after delete, got %v", err)
	}
}

func TestExpiredSessionNotReturned(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := s.Create("expuser", "hash")
	token := "expired-token"
	expires := time.Now().Add(-1 * time.Hour) // already expired
	s.CreateSession(u.ID, token, expires)

	_, err := s.GetSession(token)
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound for expired session, got %v", err)
	}
}

func TestDeleteExpiredSessions(t *testing.T) {
	db := setupTestDB(t)
	s := NewUserStore(db, func(k string) string { return "/" + k })

	u, _ := s.Create("cleanuser", "hash")

	// Create expired and valid sessions
	s.CreateSession(u.ID, "expired1", time.Now().Add(-2*time.Hour))
	s.CreateSession(u.ID, "expired2", time.Now().Add(-1*time.Hour))
	s.CreateSession(u.ID, "valid1", time.Now().Add(1*time.Hour))

	n, err := s.DeleteExpiredSessions()
	if err != nil {
		t.Fatalf("delete expired: %v", err)
	}
	if n != 2 {
		t.Errorf("want 2 deleted, got %d", n)
	}

	// Valid session should still work
	_, err = s.GetSession("valid1")
	if err != nil {
		t.Errorf("valid session should still exist: %v", err)
	}
}
