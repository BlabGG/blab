package hub

// RoomBroadcaster manages per-room WebSocket subscriptions and broadcasts.
type RoomBroadcaster interface {
	Subscribe(roomID string, c *Conn)
	Unsubscribe(roomID string, c *Conn)
	BroadcastEvent(roomID string, event RoomEvent)
	Broadcast(roomID string, msg interface{})
}

// GlobalBroadcaster manages global WebSocket connections for server-wide events.
type GlobalBroadcaster interface {
	Add(c *Conn, userID string)
	Remove(c *Conn)
	IsOnline(userID string) bool
	Broadcast(event Event)
}

// Compile-time interface assertions.
var (
	_ RoomBroadcaster   = (*Hub)(nil)
	_ GlobalBroadcaster = (*GlobalHub)(nil)
)
