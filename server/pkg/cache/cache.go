package cache

import (
	"github.com/redis/go-redis/v9"

	icache "github.com/dlett/blab/server/internal/cache"
)

type (
	Cache = icache.Cache
	Redis = icache.Redis
)

func NewRedis(rdb *redis.Client, prefix string) *Redis {
	return icache.NewRedis(rdb, prefix)
}
