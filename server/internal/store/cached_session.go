package store

import (
	"encoding/json"
	"time"

	"github.com/dlett/blab/server/internal/cache"
	"github.com/dlett/blab/server/internal/model"
)

const sessionCacheTTL = 5 * time.Minute

// CachedSessionStore wraps a SessionStore and caches GetSession results
// to reduce database load on the most-frequently-called query.
type CachedSessionStore struct {
	inner SessionStore
	cache cache.Cache
}

func NewCachedSessionStore(inner SessionStore, c cache.Cache) *CachedSessionStore {
	return &CachedSessionStore{inner: inner, cache: c}
}

func (s *CachedSessionStore) CreateSession(userID, token string, expiresAt time.Time) error {
	return s.inner.CreateSession(userID, token, expiresAt)
}

func (s *CachedSessionStore) GetSession(token string) (*model.User, error) {
	key := "session:" + token
	if data, ok := s.cache.Get(key); ok {
		var u model.User
		if err := json.Unmarshal(data, &u); err == nil {
			return &u, nil
		}
	}

	user, err := s.inner.GetSession(token)
	if err != nil {
		return nil, err
	}

	if data, err := json.Marshal(user); err == nil {
		s.cache.Set(key, data, sessionCacheTTL)
	}
	return user, nil
}

func (s *CachedSessionStore) DeleteSession(token string) error {
	// Expire the cache entry (1ns TTL = effectively immediate) then delete from DB.
	key := "session:" + token
	s.cache.Set(key, []byte{}, 1*time.Nanosecond)
	return s.inner.DeleteSession(token)
}
