package cache

import (
	"context"
	"time"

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

func (r *Redis) Get(key string) ([]byte, bool) {
	val, err := r.rdb.Get(context.Background(), r.prefix+key).Bytes()
	if err != nil {
		return nil, false
	}
	return val, true
}

func (r *Redis) Set(key string, value []byte, ttl time.Duration) {
	r.rdb.Set(context.Background(), r.prefix+key, value, ttl)
}
