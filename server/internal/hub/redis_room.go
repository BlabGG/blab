package hub

import (
	"context"
	"encoding/json"
	"log/slog"
	"strings"

	"github.com/redis/go-redis/v9"
)

const roomChannelPrefix = "blab:room:"

// RedisRoomBroadcaster wraps a local Hub and publishes room events to Redis
// so that all server instances receive every broadcast.
type RedisRoomBroadcaster struct {
	local  *Hub
	rdb    *redis.Client
	ctx    context.Context
	cancel context.CancelFunc
}

// NewRedisRoom creates a RedisRoomBroadcaster. It starts a background
// goroutine that subscribes to blab:room:* and fans messages out to local
// connections.
func NewRedisRoom(rdb *redis.Client) *RedisRoomBroadcaster {
	ctx, cancel := context.WithCancel(context.Background())
	r := &RedisRoomBroadcaster{
		local:  New(),
		rdb:    rdb,
		ctx:    ctx,
		cancel: cancel,
	}
	go r.subscribeLoop()
	return r
}

func (r *RedisRoomBroadcaster) Subscribe(roomID string, c *Conn) {
	r.local.Subscribe(roomID, c)
}

func (r *RedisRoomBroadcaster) Unsubscribe(roomID string, c *Conn) {
	r.local.Unsubscribe(roomID, c)
}

func (r *RedisRoomBroadcaster) BroadcastEvent(roomID string, event RoomEvent) {
	data, err := json.Marshal(event)
	if err != nil {
		return
	}
	if err := r.rdb.Publish(r.ctx, roomChannelPrefix+roomID, data).Err(); err != nil {
		slog.Warn("redis room publish", "room_id", roomID, "error", err)
		// Fall back to local broadcast so the originating instance still works.
		r.local.BroadcastEvent(roomID, event)
	}
}

func (r *RedisRoomBroadcaster) Broadcast(roomID string, msg interface{}) {
	r.BroadcastEvent(roomID, RoomEvent{Type: "new_message", Payload: msg})
}

// Close cancels the subscriber goroutine.
func (r *RedisRoomBroadcaster) Close() {
	r.cancel()
}

func (r *RedisRoomBroadcaster) subscribeLoop() {
	pubsub := r.rdb.PSubscribe(r.ctx, roomChannelPrefix+"*")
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
			roomID := strings.TrimPrefix(msg.Channel, roomChannelPrefix)
			var event RoomEvent
			if err := json.Unmarshal([]byte(msg.Payload), &event); err != nil {
				slog.Warn("redis room unmarshal", "error", err)
				continue
			}
			r.local.BroadcastEvent(roomID, event)
		}
	}
}
