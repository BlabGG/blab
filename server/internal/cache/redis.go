package cache

import (
	"context"
	"errors"
	"time"

	"github.com/dlett/blab/server/pkg/observability"
	"github.com/redis/go-redis/v9"
)

// Redis is a Cache backed by a Redis instance.
type Redis struct {
	rdb    *redis.Client
	prefix string
}

// NewRedis creates a Redis-backed cache. Keys are stored under the given prefix.
func NewRedis(rdb *redis.Client, prefix string) *Redis {
	return &Redis{rdb: rdb, prefix: prefix}
}

func (r *Redis) Get(ctx context.Context, key string) ([]byte, bool) {
	spanCtx, span := observability.StartSpan(ctx, "cache.get", "redis GET")
	val, err := r.rdb.Get(spanCtx, r.prefix+key).Bytes()
	spanErr := err
	if errors.Is(err, redis.Nil) {
		spanErr = nil
	}
	observability.FinishSpan(span, spanErr)
	if err != nil {
		return nil, false
	}
	return val, true
}

func (r *Redis) Set(ctx context.Context, key string, value []byte, ttl time.Duration) {
	spanCtx, span := observability.StartSpan(ctx, "cache.set", "redis SET")
	err := r.rdb.Set(spanCtx, r.prefix+key, value, ttl).Err()
	observability.FinishSpan(span, err)
}
