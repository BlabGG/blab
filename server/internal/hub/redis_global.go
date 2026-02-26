package hub

import (
	"context"
	"encoding/json"
	"log/slog"

	"github.com/redis/go-redis/v9"
)

// RedisGlobalBroadcaster wraps a local GlobalHub and publishes global events
// to Redis so that all server instances receive every broadcast.
type RedisGlobalBroadcaster struct {
	local         *GlobalHub
	rdb           *redis.Client
	globalChannel string
	presenceKey   string
	ctx           context.Context
	cancel        context.CancelFunc
}

// NewRedisGlobal creates a RedisGlobalBroadcaster. keyPrefix is prepended to
// channel/key names (e.g. "blab:" → channel "blab:global", key "blab:presence").
// It starts a background goroutine that subscribes to the global channel and
// fans messages out to local connections.
func NewRedisGlobal(rdb *redis.Client, keyPrefix string) *RedisGlobalBroadcaster {
	ctx, cancel := context.WithCancel(context.Background())
	r := &RedisGlobalBroadcaster{
		local:         NewGlobal(),
		rdb:           rdb,
		globalChannel: keyPrefix + "global",
		presenceKey:   keyPrefix + "presence",
		ctx:           ctx,
		cancel:        cancel,
	}
	go r.subscribeLoop()
	return r
}

func (r *RedisGlobalBroadcaster) Add(c *Conn, userID string) {
	r.local.Add(c, userID)
	if userID != "" {
		r.rdb.SAdd(r.ctx, r.presenceKey, userID)
	}
}

func (r *RedisGlobalBroadcaster) Remove(c *Conn) {
	userID := r.local.UserIDFor(c)
	r.local.Remove(c)
	// Only remove from the Redis presence set if the user has no more local
	// connections (other instances may still have connections for this user).
	if userID != "" && !r.local.IsOnline(userID) {
		r.rdb.SRem(r.ctx, r.presenceKey, userID)
	}
}

func (r *RedisGlobalBroadcaster) IsOnline(userID string) bool {
	ok, err := r.rdb.SIsMember(r.ctx, r.presenceKey, userID).Result()
	if err != nil {
		// Fall back to local on Redis error.
		return r.local.IsOnline(userID)
	}
	return ok
}

func (r *RedisGlobalBroadcaster) Broadcast(event Event) {
	data, err := json.Marshal(event)
	if err != nil {
		return
	}
	if err := r.rdb.Publish(r.ctx, r.globalChannel, data).Err(); err != nil {
		slog.Warn("redis global publish", "error", err)
		// Fall back to local broadcast.
		r.local.Broadcast(event)
	}
}

// Close cancels the subscriber goroutine.
func (r *RedisGlobalBroadcaster) Close() {
	r.cancel()
}

func (r *RedisGlobalBroadcaster) subscribeLoop() {
	pubsub := r.rdb.Subscribe(r.ctx, r.globalChannel)
	defer pubsub.Close()

	ch := pubsub.Channel()
	for {
		select {
		case <-r.ctx.Done():
			return
		case msg, ok := <-ch:
			if !ok {
				return
			}
			var event Event
			if err := json.Unmarshal([]byte(msg.Payload), &event); err != nil {
				slog.Warn("redis global unmarshal", "error", err)
				continue
			}
			r.local.Broadcast(event)
		}
	}
}
