package cache

import (
	"context"
	"time"
)

// Cache is a simple key-value byte cache with TTL support.
type Cache interface {
	Get(ctx context.Context, key string) ([]byte, bool)
	Set(ctx context.Context, key string, value []byte, ttl time.Duration)
}
