package store

import (
	"fmt"
	"sync"
	"time"

	"harmony/server/internal/model"
)

type RoomStore struct {
	mu    sync.RWMutex
	rooms map[string]*model.Room
	seq   int
}

func NewRoomStore() *RoomStore {
	return &RoomStore{
		rooms: make(map[string]*model.Room),
	}
}

func (s *RoomStore) Create(name string) *model.Room {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.seq++
	room := &model.Room{
		ID:        fmt.Sprintf("room_%d", s.seq),
		Name:      name,
		CreatedAt: time.Now(),
	}
	s.rooms[room.ID] = room
	return room
}

func (s *RoomStore) List() []*model.Room {
	s.mu.RLock()
	defer s.mu.RUnlock()

	rooms := make([]*model.Room, 0, len(s.rooms))
	for _, r := range s.rooms {
		rooms = append(rooms, r)
	}
	return rooms
}

func (s *RoomStore) Get(id string) (*model.Room, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	r, ok := s.rooms[id]
	return r, ok
}

func (s *RoomStore) Delete(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	if _, ok := s.rooms[id]; !ok {
		return false
	}
	delete(s.rooms, id)
	return true
}
