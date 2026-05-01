package handler

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/model"
	"github.com/dlett/blab/server/pkg/lkservice"
)

func TestTokenUsesConfiguredLiveKitWSURL(t *testing.T) {
	lk := lkservice.New(
		"http://livekit-internal:7880",
		"devkey",
		"secret",
		"ws://livekit-public:7880",
		"",
	)
	h := NewTokenHandler(lk)

	req := httptest.NewRequest(http.MethodPost, "/api/token", bytes.NewBufferString(`{"roomName":"standup"}`))
	req.Host = "api.local:8081"
	req = req.WithContext(authmw.WithUser(req.Context(), &model.User{ID: "user_1", Username: "alice"}))
	rr := httptest.NewRecorder()

	h.Create(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rr.Code, rr.Body.String())
	}

	var body struct {
		WSURL string `json:"wsUrl"`
	}
	if err := json.NewDecoder(rr.Body).Decode(&body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body.WSURL != "ws://livekit-public:7880" {
		t.Fatalf("expected configured LiveKit ws URL, got %q", body.WSURL)
	}
}
