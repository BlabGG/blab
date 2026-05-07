package store

import (
	"testing"
)

func TestCategoryCreate(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	cat, err := s.Create(testCtx, "My Category")
	if err != nil {
		t.Fatalf("create category: %v", err)
	}
	if cat.ID != "cat_1" {
		t.Errorf("want id cat_1, got %s", cat.ID)
	}
	if cat.Name != "My Category" {
		t.Errorf("want name 'My Category', got %s", cat.Name)
	}
	if cat.IsSystem {
		t.Error("want isSystem false, got true")
	}
	if cat.Position < 0 {
		t.Errorf("want non-negative position, got %d", cat.Position)
	}
}

func TestCategoryList(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	// Insert categories with explicit positions
	db.Exec(`INSERT INTO category_seq (id, value) VALUES (1, 2) ON CONFLICT(id) DO UPDATE SET value = 2`)
	db.Exec(`INSERT INTO categories (id, name, position, is_system) VALUES ('cat_a', 'Alpha', 1, 0)`)
	db.Exec(`INSERT INTO categories (id, name, position, is_system) VALUES ('cat_b', 'Beta', 0, 0)`)

	cats, err := s.List(testCtx)
	if err != nil {
		t.Fatalf("list categories: %v", err)
	}
	if len(cats) != 2 {
		t.Fatalf("want 2 categories, got %d", len(cats))
	}
	// Ordered by position
	if cats[0].Name != "Beta" {
		t.Errorf("want first Beta (position 0), got %s", cats[0].Name)
	}
	if cats[1].Name != "Alpha" {
		t.Errorf("want second Alpha (position 1), got %s", cats[1].Name)
	}
}

func TestCategoryListEmpty(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	cats, err := s.List(testCtx)
	if err != nil {
		t.Fatalf("list empty: %v", err)
	}
	if len(cats) != 0 {
		t.Errorf("want 0 categories, got %d", len(cats))
	}
}

func TestCategoryGetNotFound(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	_, err := s.Get(testCtx, "cat_nonexistent")
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound, got %v", err)
	}
}

func TestCategoryUpdate(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	cat, _ := s.Create(testCtx, "Old Name")
	updated, err := s.Update(testCtx, cat.ID, "New Name")
	if err != nil {
		t.Fatalf("update category: %v", err)
	}
	if updated.Name != "New Name" {
		t.Errorf("want name 'New Name', got %s", updated.Name)
	}
	if updated.ID != cat.ID {
		t.Errorf("want id %s, got %s", cat.ID, updated.ID)
	}
}

func TestCategoryUpdateSystemCategory(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	// Insert a system category (like DMs) - it should still be renameable
	db.Exec(`INSERT INTO categories (id, name, position, is_system) VALUES ('cat_dm', 'Direct Messages', 2, 1)`)

	updated, err := s.Update(testCtx, "cat_dm", "DMs")
	if err != nil {
		t.Fatalf("update system category: %v", err)
	}
	if updated.Name != "DMs" {
		t.Errorf("want name 'DMs', got %s", updated.Name)
	}
	if !updated.IsSystem {
		t.Error("want isSystem true, got false")
	}
}

func TestCategoryDeleteEmpty(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	cat, _ := s.Create(testCtx, "To Delete")
	err := s.Delete(testCtx, cat.ID)
	if err != nil {
		t.Fatalf("delete empty category: %v", err)
	}
	_, err = s.Get(testCtx, cat.ID)
	if err != ErrNotFound {
		t.Errorf("want ErrNotFound after delete, got %v", err)
	}
}

func TestCategoryDeleteWithRooms(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)
	rs := NewRoomStore(db)

	cat, _ := s.Create(testCtx, "Has Rooms")
	_, err := rs.Create(testCtx, "general", "text", cat.ID)
	if err != nil {
		t.Fatalf("create room: %v", err)
	}

	err = s.Delete(testCtx, cat.ID)
	if err == nil {
		t.Fatal("expected error deleting category with rooms, got nil")
	}
	if err.Error() != "cannot delete a category that has channels" {
		t.Errorf("unexpected error: %v", err)
	}
}

func TestCategoryDeleteSystem(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	db.Exec(`INSERT INTO categories (id, name, position, is_system) VALUES ('cat_dm', 'Direct Messages', 2, 1)`)

	err := s.Delete(testCtx, "cat_dm")
	if err == nil {
		t.Fatal("expected error deleting system category, got nil")
	}
	if err.Error() != "cannot delete system category" {
		t.Errorf("want 'cannot delete system category', got %v", err)
	}
}

func TestCategoryReorder(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)

	c1, _ := s.Create(testCtx, "A")
	c2, _ := s.Create(testCtx, "B")

	if err := s.Reorder(testCtx, []string{c2.ID, c1.ID}); err != nil {
		t.Fatalf("reorder: %v", err)
	}

	cats, _ := s.List(testCtx)
	if cats[0].ID != c2.ID {
		t.Errorf("want first %s, got %s", c2.ID, cats[0].ID)
	}
	if cats[0].Position != 0 {
		t.Errorf("want position 0, got %d", cats[0].Position)
	}
	if cats[1].ID != c1.ID {
		t.Errorf("want second %s, got %s", c1.ID, cats[1].ID)
	}
}

func TestCategoryHasRooms(t *testing.T) {
	db := setupTestDB(t)
	s := NewCategoryStore(db)
	rs := NewRoomStore(db)

	cat, _ := s.Create(testCtx, "Test")

	has, err := s.HasRooms(testCtx, cat.ID)
	if err != nil {
		t.Fatalf("has rooms: %v", err)
	}
	if has {
		t.Error("want false when no rooms, got true")
	}

	rs.Create(testCtx, "channel", "text", cat.ID)

	has, err = s.HasRooms(testCtx, cat.ID)
	if err != nil {
		t.Fatalf("has rooms after create: %v", err)
	}
	if !has {
		t.Error("want true after room created, got false")
	}
}

func TestRoomCreateWithCategory(t *testing.T) {
	db := setupTestDB(t)
	cs := NewCategoryStore(db)
	rs := NewRoomStore(db)

	cat, _ := cs.Create(testCtx, "Text Channels")
	room, err := rs.Create(testCtx, "general", "text", cat.ID)
	if err != nil {
		t.Fatalf("create room with category: %v", err)
	}
	if room.CategoryID != cat.ID {
		t.Errorf("want categoryID %s, got %s", cat.ID, room.CategoryID)
	}

	got, err := rs.Get(testCtx, room.ID)
	if err != nil {
		t.Fatalf("get room: %v", err)
	}
	if got.CategoryID != cat.ID {
		t.Errorf("want categoryID %s, got %s", cat.ID, got.CategoryID)
	}
}

func TestRoomUpdateCategory(t *testing.T) {
	db := setupTestDB(t)
	cs := NewCategoryStore(db)
	rs := NewRoomStore(db)

	cat1, _ := cs.Create(testCtx, "Category 1")
	cat2, _ := cs.Create(testCtx, "Category 2")

	room, _ := rs.Create(testCtx, "general", "text", cat1.ID)

	updated, err := rs.Update(testCtx, room.ID, "general", "", cat2.ID)
	if err != nil {
		t.Fatalf("update room category: %v", err)
	}
	if updated.CategoryID != cat2.ID {
		t.Errorf("want categoryID %s, got %s", cat2.ID, updated.CategoryID)
	}
}

func TestRoomListIncludesCategoryID(t *testing.T) {
	db := setupTestDB(t)
	cs := NewCategoryStore(db)
	rs := NewRoomStore(db)

	cat, _ := cs.Create(testCtx, "Text Channels")
	rs.Create(testCtx, "general", "text", cat.ID)
	rs.Create(testCtx, "announcements", "text", cat.ID)

	rooms, err := rs.List(testCtx)
	if err != nil {
		t.Fatalf("list rooms: %v", err)
	}
	if len(rooms) != 2 {
		t.Fatalf("want 2 rooms, got %d", len(rooms))
	}
	for _, r := range rooms {
		if r.CategoryID != cat.ID {
			t.Errorf("want categoryID %s, got %s", cat.ID, r.CategoryID)
		}
	}
}
