package store

import (
	"fmt"
	"sort"
	"sync"
	"time"

	"banter/server/internal/model"
)

type MemoryRoomStore struct {
	mu    sync.RWMutex
	rooms map[string]*model.Room
	seq   int
}

func NewMemoryRoomStore() *MemoryRoomStore {
	return &MemoryRoomStore{
		rooms: make(map[string]*model.Room),
	}
}

func (s *MemoryRoomStore) Create(name string, roomType string) (*model.Room, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.seq++
	maxPos := 0
	for _, r := range s.rooms {
		if r.Position >= maxPos {
			maxPos = r.Position + 1
		}
	}
	room := &model.Room{
		ID:        fmt.Sprintf("room_%d", s.seq),
		Name:      name,
		Type:      roomType,
		Position:  maxPos,
		CreatedAt: time.Now(),
	}
	s.rooms[room.ID] = room
	return room, nil
}

func (s *MemoryRoomStore) List() ([]*model.Room, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	rooms := make([]*model.Room, 0, len(s.rooms))
	for _, r := range s.rooms {
		rooms = append(rooms, r)
	}
	sort.Slice(rooms, func(i, j int) bool {
		if rooms[i].Position != rooms[j].Position {
			return rooms[i].Position < rooms[j].Position
		}
		return rooms[i].CreatedAt.Before(rooms[j].CreatedAt)
	})
	return rooms, nil
}

func (s *MemoryRoomStore) Get(id string) (*model.Room, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	r, ok := s.rooms[id]
	if !ok {
		return nil, ErrNotFound
	}
	return r, nil
}

func (s *MemoryRoomStore) Update(id, name, audioQuality string) (*model.Room, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	r, ok := s.rooms[id]
	if !ok {
		return nil, ErrNotFound
	}
	r.Name = name
	r.AudioQuality = audioQuality
	return r, nil
}

func (s *MemoryRoomStore) Delete(id string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if _, ok := s.rooms[id]; !ok {
		return ErrNotFound
	}
	delete(s.rooms, id)
	return nil
}

func (s *MemoryRoomStore) Reorder(ids []string) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	for i, id := range ids {
		if r, ok := s.rooms[id]; ok {
			r.Position = i
		}
	}
	return nil
}
