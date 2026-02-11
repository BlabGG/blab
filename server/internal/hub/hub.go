package hub

import (
	"encoding/json"
	"sync"

	"github.com/gorilla/websocket"

	"banter/server/internal/model"
)

// Conn wraps a websocket.Conn with a mutex to serialize writes.
type Conn struct {
	*websocket.Conn
	mu sync.Mutex
}

// WrapConn creates a Conn from a raw websocket connection.
func WrapConn(ws *websocket.Conn) *Conn {
	return &Conn{Conn: ws}
}

func (c *Conn) writeMessage(msgType int, data []byte) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.Conn.WriteMessage(msgType, data)
}

// Hub manages per-room WebSocket connections and broadcasts.
type Hub struct {
	mu    sync.RWMutex
	rooms map[string]map[*Conn]struct{}
}

// New creates a new Hub.
func New() *Hub {
	return &Hub{rooms: make(map[string]map[*Conn]struct{})}
}

// Subscribe adds a connection to a room.
func (h *Hub) Subscribe(roomID string, c *Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.rooms[roomID] == nil {
		h.rooms[roomID] = make(map[*Conn]struct{})
	}
	h.rooms[roomID][c] = struct{}{}
}

// Unsubscribe removes a connection from a room. Cleans up the room entry if empty.
func (h *Hub) Unsubscribe(roomID string, c *Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	conns := h.rooms[roomID]
	if conns == nil {
		return
	}
	delete(conns, c)
	if len(conns) == 0 {
		delete(h.rooms, roomID)
	}
}

// Broadcast sends a message to all connections in a room.
// JSON-marshals once, snapshots conn set under RLock, writes outside the lock.
func (h *Hub) Broadcast(roomID string, msg *model.Message) {
	data, err := json.Marshal(msg)
	if err != nil {
		return
	}

	h.mu.RLock()
	conns := make([]*Conn, 0, len(h.rooms[roomID]))
	for c := range h.rooms[roomID] {
		conns = append(conns, c)
	}
	h.mu.RUnlock()

	for _, c := range conns {
		if err := c.writeMessage(websocket.TextMessage, data); err != nil {
			c.Close()
		}
	}
}
