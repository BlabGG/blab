package handler

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
)

type EventsHandler struct {
	globalHub hub.GlobalBroadcaster
}

func NewEventsHandler(g hub.GlobalBroadcaster) *EventsHandler {
	return &EventsHandler{globalHub: g}
}

func (h *EventsHandler) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		slog.Error("global events websocket upgrade", "error", err)
		return
	}

	wsSetReadDeadline(ws)

	conn := hub.WrapConn(ws)
	userID := ""
	if user := authmw.UserFromContext(r.Context()); user != nil {
		userID = user.ID
	}
	h.globalHub.Add(conn, userID)

	// Ping ticker: sends pings to detect dead connections.
	go func() {
		ticker := time.NewTicker(wsPingPeriod)
		defer ticker.Stop()
		for range ticker.C {
			if err := conn.WritePing(); err != nil {
				return
			}
		}
	}()

	// Read pump: blocks until client disconnects or read deadline expires.
	go func() {
		defer func() {
			h.globalHub.Remove(conn)
			conn.Close()
		}()
		for {
			if _, _, err := ws.ReadMessage(); err != nil {
				return
			}
		}
	}()
}
