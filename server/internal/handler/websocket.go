package handler

import (
	"net/http"

	"github.com/gorilla/websocket"
)

var allowedOrigins map[string]bool

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return allowedOrigins[r.Header.Get("Origin")]
	},
}

// InitWebSocket configures the allowed origins for WebSocket connections.
func InitWebSocket(origins []string) {
	allowedOrigins = make(map[string]bool, len(origins))
	for _, o := range origins {
		allowedOrigins[o] = true
	}
}
