package handler

import (
	"log"
	"net/http"

	"blab/server/internal/hub"
	authmw "blab/server/internal/middleware"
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
		log.Printf("global events websocket upgrade: %v", err)
		return
	}

	conn := hub.WrapConn(ws)
	userID := ""
	if user := authmw.UserFromContext(r.Context()); user != nil {
		userID = user.ID
	}
	h.globalHub.Add(conn, userID)

	// Read pump: blocks until client disconnects or error.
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
