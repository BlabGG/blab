package lifecycle

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestStateTracksRequestsExceptLifecycleEndpoints(t *testing.T) {
	state := New("test-release")

	handler := state.TrackHTTP(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := state.Snapshot().ActiveConnections
		want := int64(1)
		if r.URL.Path == PathInstanceState {
			want = 0
		}
		if got != want {
			t.Fatalf("active connections for %s: got %d, want %d", r.URL.Path, got, want)
		}
	}))

	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/api/rooms", nil))
	if got := state.Snapshot().ActiveConnections; got != 0 {
		t.Fatalf("active connections after request: got %d, want 0", got)
	}

	handler.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, PathInstanceState, nil))
}

func TestDrainAndUndrainRequireLocalPost(t *testing.T) {
	state := New("test-release")

	remoteReq := httptest.NewRequest(http.MethodPost, PathInstanceDrain, nil)
	remoteReq.RemoteAddr = "203.0.113.10:1234"
	remoteRes := httptest.NewRecorder()
	state.DrainHandler(remoteRes, remoteReq)
	if remoteRes.Code != http.StatusForbidden {
		t.Fatalf("remote drain status: got %d, want %d", remoteRes.Code, http.StatusForbidden)
	}
	if state.IsDraining() {
		t.Fatal("remote drain changed state")
	}

	localReq := httptest.NewRequest(http.MethodPost, PathInstanceDrain, nil)
	localReq.RemoteAddr = "127.0.0.1:1234"
	localRes := httptest.NewRecorder()
	state.DrainHandler(localRes, localReq)
	if localRes.Code != http.StatusOK {
		t.Fatalf("local drain status: got %d, want %d", localRes.Code, http.StatusOK)
	}
	if !state.IsDraining() {
		t.Fatal("local drain did not change state")
	}

	readyRes := httptest.NewRecorder()
	state.ReadyHandler(readyRes, httptest.NewRequest(http.MethodGet, PathReady, nil))
	if readyRes.Code != http.StatusServiceUnavailable {
		t.Fatalf("ready while draining: got %d, want %d", readyRes.Code, http.StatusServiceUnavailable)
	}

	undrainReq := httptest.NewRequest(http.MethodPost, PathInstanceReady, nil)
	undrainReq.RemoteAddr = "127.0.0.1:1234"
	undrainRes := httptest.NewRecorder()
	state.UndrainHandler(undrainRes, undrainReq)
	if undrainRes.Code != http.StatusOK {
		t.Fatalf("undrain status: got %d, want %d", undrainRes.Code, http.StatusOK)
	}
	if state.IsDraining() {
		t.Fatal("undrain did not clear drain state")
	}
}

func TestLongLivedSessionCounts(t *testing.T) {
	state := New("test-release")

	done := state.TrackWebSocket()
	state.TrackVoiceJoin("room-1", "alice")

	snapshot := state.Snapshot()
	if snapshot.ActiveWebSockets != 1 {
		t.Fatalf("active websockets: got %d, want 1", snapshot.ActiveWebSockets)
	}
	if snapshot.ActiveVoiceSessions != 1 {
		t.Fatalf("active voice sessions: got %d, want 1", snapshot.ActiveVoiceSessions)
	}

	done()
	state.TrackVoiceLeave("room-1", "alice")

	snapshot = state.Snapshot()
	if snapshot.ActiveWebSockets != 0 {
		t.Fatalf("active websockets after close: got %d, want 0", snapshot.ActiveWebSockets)
	}
	if snapshot.ActiveVoiceSessions != 0 {
		t.Fatalf("active voice sessions after leave: got %d, want 0", snapshot.ActiveVoiceSessions)
	}
}
