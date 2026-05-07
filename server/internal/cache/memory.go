package cache

import (
	"context"
	"sync"
	"time"

	"github.com/dlett/blab/server/pkg/observability"
)

type memoryEntry struct {
	data      []byte
	expiresAt time.Time
}

// Memory is an in-memory Cache with a fixed maximum number of entries.
type Memory struct {
	mu         sync.RWMutex
	entries    map[string]memoryEntry
	maxEntries int
}

// NewMemory creates a Memory cache that holds at most maxEntries items.
// A background goroutine evicts expired entries every 10 minutes.
func NewMemory(maxEntries int) *Memory {
	m := &Memory{
		entries:    make(map[string]memoryEntry),
		maxEntries: maxEntries,
	}
	go m.evictLoop()
	return m
}

func (m *Memory) Get(ctx context.Context, key string) ([]byte, bool) {
	_, span := observability.StartSpan(ctx, "cache.get", "memory GET")
	defer observability.FinishSpan(span, nil)

	m.mu.RLock()
	entry, ok := m.entries[key]
	m.mu.RUnlock()
	if !ok || time.Now().After(entry.expiresAt) {
		return nil, false
	}
	return entry.data, true
}

func (m *Memory) Set(ctx context.Context, key string, value []byte, ttl time.Duration) {
	_, span := observability.StartSpan(ctx, "cache.set", "memory SET")
	defer observability.FinishSpan(span, nil)

	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.entries) >= m.maxEntries {
		// Evict the entry with the earliest expiresAt.
		var oldestKey string
		var oldestTime time.Time
		for k, v := range m.entries {
			if oldestKey == "" || v.expiresAt.Before(oldestTime) {
				oldestKey = k
				oldestTime = v.expiresAt
			}
		}
		delete(m.entries, oldestKey)
	}
	m.entries[key] = memoryEntry{data: value, expiresAt: time.Now().Add(ttl)}
}

func (m *Memory) evictLoop() {
	ticker := time.NewTicker(10 * time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		now := time.Now()
		m.mu.Lock()
		for k, v := range m.entries {
			if now.After(v.expiresAt) {
				delete(m.entries, k)
			}
		}
		m.mu.Unlock()
	}
}
