package hub

import (
	"encoding/json"
	"sync"

	"github.com/gorilla/websocket"
)

// Event is the envelope sent over the global events WebSocket.
type Event struct {
	Type    string      `json:"type"`
	Payload interface{} `json:"payload"`
}

// GlobalHub manages a flat set of WebSocket connections for broadcasting
// global events (room changes, voice status, new messages).
type GlobalHub struct {
	mu    sync.RWMutex
	conns map[*Conn]string // conn → userID
}

// NewGlobal creates a new GlobalHub.
func NewGlobal() *GlobalHub {
	return &GlobalHub{conns: make(map[*Conn]string)}
}

// Add registers a connection with its user ID.
func (g *GlobalHub) Add(c *Conn, userID string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.conns[c] = userID
}

// Remove unregisters a connection.
func (g *GlobalHub) Remove(c *Conn) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.conns, c)
}

// IsOnline returns true if the given user ID has at least one active connection.
func (g *GlobalHub) IsOnline(userID string) bool {
	g.mu.RLock()
	defer g.mu.RUnlock()
	for _, uid := range g.conns {
		if uid == userID {
			return true
		}
	}
	return false
}

// Broadcast JSON-marshals the event once, snapshots connections under RLock,
// then writes outside the lock. Dead connections are removed and closed.
func (g *GlobalHub) Broadcast(event Event) {
	data, err := json.Marshal(event)
	if err != nil {
		return
	}

	g.mu.RLock()
	conns := make([]*Conn, 0, len(g.conns))
	for c := range g.conns {
		conns = append(conns, c)
	}
	g.mu.RUnlock()

	for _, c := range conns {
		if err := c.writeMessage(websocket.TextMessage, data); err != nil {
			g.Remove(c)
			c.Close()
		}
	}
}
