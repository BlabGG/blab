package cache

import "time"

// Cache is a simple key-value byte cache with TTL support.
type Cache interface {
	Get(key string) ([]byte, bool)
	Set(key string, value []byte, ttl time.Duration)
}
