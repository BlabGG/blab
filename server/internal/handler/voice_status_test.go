package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/model"
)

// stubRoomStore satisfies store.RoomStore for testing.
type stubRoomStore struct{}

func (s *stubRoomStore) Create(name, roomType, categoryID string) (*model.Room, error) {
	return nil, nil
}
func (s *stubRoomStore) List() ([]*model.Room, error) { return nil, nil }
func (s *stubRoomStore) Get(id string) (*model.Room, error) {
	return &model.Room{ID: id, Name: "test-room", Type: "voice", CreatedAt: time.Now()}, nil
}
func (s *stubRoomStore) Update(id, name, audioQuality, categoryID string) (*model.Room, error) {
	return nil, nil
}
func (s *stubRoomStore) Delete(id string) error    { return nil }
func (s *stubRoomStore) Reorder(ids []string) error { return nil }

// makeTrackStatusRequest creates and configures a request for the TrackStatus handler.
func makeTrackStatusRequest(t *testing.T, body map[string]interface{}) (*httptest.ResponseRecorder, *http.Request) {
	t.Helper()
	bodyBytes, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal body: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/rooms/room1/voice-track-status", bytes.NewReader(bodyBytes))
	req.Header.Set("Content-Type", "application/json")

	// Inject authenticated user
	ctx := authmw.WithUser(req.Context(), &model.User{ID: "u1", Username: "alice"})

	// Inject chi URL param
	rctx := chi.NewRouteContext()
	rctx.URLParams.Add("roomID", "room1")
	ctx = context.WithValue(ctx, chi.RouteCtxKey, rctx)

	req = req.WithContext(ctx)
	return httptest.NewRecorder(), req
}

func TestTrackStatus_AcceptsIsDeafened(t *testing.T) {
	g := hub.NewGlobal()
	h := NewVoiceStatusHandler(g, &stubRoomStore{})

	rr, req := makeTrackStatusRequest(t, map[string]interface{}{
		"identity":        "alice",
		"isMuted":         true,
		"isCameraOn":      false,
		"isScreenSharing": false,
		"isDeafened":      true,
	})

	h.TrackStatus(rr, req)

	if rr.Code != http.StatusNoContent {
		t.Errorf("expected 204, got %d: %s", rr.Code, rr.Body.String())
	}
}

func TestTrackStatus_AcceptsWithoutIsDeafened(t *testing.T) {
	g := hub.NewGlobal()
	h := NewVoiceStatusHandler(g, &stubRoomStore{})

	// Omit isDeafened — should still succeed (defaults to false)
	rr, req := makeTrackStatusRequest(t, map[string]interface{}{
		"identity":        "alice",
		"isMuted":         false,
		"isCameraOn":      true,
		"isScreenSharing": false,
	})

	h.TrackStatus(rr, req)

	if rr.Code != http.StatusNoContent {
		t.Errorf("expected 204, got %d: %s", rr.Code, rr.Body.String())
	}
}

func TestTrackStatus_RejectsMissingIdentity(t *testing.T) {
	g := hub.NewGlobal()
	h := NewVoiceStatusHandler(g, &stubRoomStore{})

	rr, req := makeTrackStatusRequest(t, map[string]interface{}{
		"isMuted":    true,
		"isDeafened": true,
	})

	h.TrackStatus(rr, req)

	if rr.Code != http.StatusBadRequest {
		t.Errorf("expected 400 for missing identity, got %d", rr.Code)
	}
}

func TestTrackStatus_RejectsUnauthenticated(t *testing.T) {
	g := hub.NewGlobal()
	h := NewVoiceStatusHandler(g, &stubRoomStore{})

	body, _ := json.Marshal(map[string]interface{}{
		"identity":   "alice",
		"isMuted":    true,
		"isDeafened": true,
	})

	req := httptest.NewRequest(http.MethodPost, "/rooms/room1/voice-track-status", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")

	// chi URL params without auth context
	rctx := chi.NewRouteContext()
	rctx.URLParams.Add("roomID", "room1")
	req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, rctx))

	rr := httptest.NewRecorder()
	h.TrackStatus(rr, req)

	if rr.Code != http.StatusUnauthorized {
		t.Errorf("expected 401 for unauthenticated request, got %d", rr.Code)
	}
}
