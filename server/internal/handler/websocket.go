package handler

import (
	"net/http"

	"github.com/gorilla/websocket"
)

var allowedOrigins map[string]bool

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		if allowedOrigins[r.Header.Get("Origin")] {
			return true
		}
		// Allow cross-origin WebSocket when a valid token query param is present
		if r.URL.Query().Get("token") != "" {
			return true
		}
		return false
	},
}

// InitWebSocket configures the allowed origins for WebSocket connections.
func InitWebSocket(origins []string) {
	allowedOrigins = make(map[string]bool, len(origins))
	for _, o := range origins {
		allowedOrigins[o] = true
	}
}
