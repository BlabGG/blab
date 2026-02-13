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
	conns map[*Conn]struct{}
}

// NewGlobal creates a new GlobalHub.
func NewGlobal() *GlobalHub {
	return &GlobalHub{conns: make(map[*Conn]struct{})}
}

// Add registers a connection.
func (g *GlobalHub) Add(c *Conn) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.conns[c] = struct{}{}
}

// Remove unregisters a connection.
func (g *GlobalHub) Remove(c *Conn) {
	g.mu.Lock()
	defer g.mu.Unlock()
	delete(g.conns, c)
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
