package hub

import (
	"github.com/redis/go-redis/v9"

	ihub "github.com/dlett/blab/server/internal/hub"
)

type (
	RoomBroadcaster        = ihub.RoomBroadcaster
	GlobalBroadcaster      = ihub.GlobalBroadcaster
	RedisRoomBroadcaster   = ihub.RedisRoomBroadcaster
	RedisGlobalBroadcaster = ihub.RedisGlobalBroadcaster
	Hub                    = ihub.Hub
	GlobalHub              = ihub.GlobalHub
)

func NewRedisRoom(rdb *redis.Client, keyPrefix string) *RedisRoomBroadcaster {
	return ihub.NewRedisRoom(rdb, keyPrefix)
}

func NewRedisGlobal(rdb *redis.Client, keyPrefix string) *RedisGlobalBroadcaster {
	return ihub.NewRedisGlobal(rdb, keyPrefix)
}

func New() *Hub             { return ihub.New() }
func NewGlobal() *GlobalHub { return ihub.NewGlobal() }
