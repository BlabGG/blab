package cache

import (
	"github.com/redis/go-redis/v9"

	icache "github.com/dlett/blab/server/internal/cache"
)

type (
	Cache  = icache.Cache
	Redis  = icache.Redis
	Memory = icache.Memory
)

func NewRedis(rdb *redis.Client, prefix string) *Redis { return icache.NewRedis(rdb, prefix) }
func NewMemory(maxEntries int) *Memory                  { return icache.NewMemory(maxEntries) }
