package store

import "testing"

func TestReadPositionSetOnlyAdvances(t *testing.T) {
	db := setupTestDB(t)
	store := NewReadPositionStore(db)

	if err := store.Set(testCtx, "user_1", "room_1", "msg_10", 10); err != nil {
		t.Fatalf("set initial read position: %v", err)
	}
	if err := store.Set(testCtx, "user_1", "room_1", "msg_5", 5); err != nil {
		t.Fatalf("set older read position: %v", err)
	}

	positions, err := store.List(testCtx, "user_1")
	if err != nil {
		t.Fatalf("list read positions: %v", err)
	}
	if len(positions) != 1 {
		t.Fatalf("expected 1 read position, got %d", len(positions))
	}
	if positions[0].LastReadMsgID != "msg_10" {
		t.Fatalf("expected stale write to be ignored, got %q", positions[0].LastReadMsgID)
	}

	if err := store.Set(testCtx, "user_1", "room_1", "msg_12", 12); err != nil {
		t.Fatalf("set newer read position: %v", err)
	}

	positions, err = store.List(testCtx, "user_1")
	if err != nil {
		t.Fatalf("list read positions after advance: %v", err)
	}
	if positions[0].LastReadMsgID != "msg_12" {
		t.Fatalf("expected newer write to advance, got %q", positions[0].LastReadMsgID)
	}
}

func TestReadPositionKeyIncludesServerID(t *testing.T) {
	db := setupTestDB(t)
	serverOne := NewReadPositionStore(db)
	serverTwoDB := &DB{DB: db.DB, Dialect: db.Dialect, ServerID: 2}
	serverTwo := NewReadPositionStore(serverTwoDB)

	if err := serverOne.Set(testCtx, "user_1", "room_1", "msg_10", 10); err != nil {
		t.Fatalf("set server one read position: %v", err)
	}
	if err := serverTwo.Set(testCtx, "user_1", "room_1", "msg_20", 20); err != nil {
		t.Fatalf("set server two read position: %v", err)
	}

	serverOnePositions, err := serverOne.List(testCtx, "user_1")
	if err != nil {
		t.Fatalf("list server one read positions: %v", err)
	}
	serverTwoPositions, err := serverTwo.List(testCtx, "user_1")
	if err != nil {
		t.Fatalf("list server two read positions: %v", err)
	}

	if len(serverOnePositions) != 1 || serverOnePositions[0].LastReadMsgID != "msg_10" {
		t.Fatalf("expected server one to keep msg_10, got %#v", serverOnePositions)
	}
	if len(serverTwoPositions) != 1 || serverTwoPositions[0].LastReadMsgID != "msg_20" {
		t.Fatalf("expected server two to keep msg_20, got %#v", serverTwoPositions)
	}
}
