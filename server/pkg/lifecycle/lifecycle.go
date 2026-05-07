package lifecycle

import (
	"encoding/json"
	"net"
	"net/http"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	PathHealth        = "/api/health"
	PathReady         = "/api/ready"
	PathInstanceState = "/api/instance-state"
	PathInstanceDrain = "/api/instance-drain"
	PathInstanceReady = "/api/instance-ready"
)

// State tracks process-local readiness, drain state, and long-lived sessions.
type State struct {
	releaseID  string
	instanceID string
	startedAt  time.Time

	draining         atomic.Bool
	activeRequests   atomic.Int64
	activeWebSockets atomic.Int64

	mu            sync.RWMutex
	voiceSessions map[string]struct{}
}

type Snapshot struct {
	Ready               bool   `json:"ready"`
	Draining            bool   `json:"draining"`
	ActiveConnections   int64  `json:"active_connections"`
	ActiveWebSockets    int64  `json:"active_websockets"`
	ActiveVoiceSessions int    `json:"active_voice_sessions"`
	ReleaseID           string `json:"release_id"`
	InstanceID          string `json:"instance_id"`
	StartedAt           string `json:"started_at"`
}

func New(releaseID string) *State {
	releaseID = strings.TrimSpace(releaseID)
	if releaseID == "" {
		releaseID = firstEnv("SENTRY_RELEASE", "RELEASE_ID", "IMAGE_TAG")
	}
	if releaseID == "" {
		releaseID = "unknown"
	}

	instanceID := strings.TrimSpace(os.Getenv("INSTANCE_ID"))
	if instanceID == "" {
		if hostname, err := os.Hostname(); err == nil && hostname != "" {
			instanceID = hostname
		} else {
			instanceID = "unknown"
		}
	}

	return &State{
		releaseID:     releaseID,
		instanceID:    instanceID,
		startedAt:     time.Now().UTC(),
		voiceSessions: make(map[string]struct{}),
	}
}

func (s *State) Snapshot() Snapshot {
	if s == nil {
		return Snapshot{Ready: true}
	}

	s.mu.RLock()
	activeVoiceSessions := len(s.voiceSessions)
	s.mu.RUnlock()

	draining := s.draining.Load()
	return Snapshot{
		Ready:               !draining,
		Draining:            draining,
		ActiveConnections:   s.activeRequests.Load(),
		ActiveWebSockets:    s.activeWebSockets.Load(),
		ActiveVoiceSessions: activeVoiceSessions,
		ReleaseID:           s.releaseID,
		InstanceID:          s.instanceID,
		StartedAt:           s.startedAt.Format(time.RFC3339),
	}
}

func (s *State) IsDraining() bool {
	return s != nil && s.draining.Load()
}

func (s *State) SetDraining(draining bool) {
	if s == nil {
		return
	}
	s.draining.Store(draining)
}

func (s *State) TrackRequest() func() {
	if s == nil {
		return func() {}
	}
	s.activeRequests.Add(1)
	return func() {
		s.activeRequests.Add(-1)
	}
}

func (s *State) TrackWebSocket() func() {
	if s == nil {
		return func() {}
	}
	s.activeWebSockets.Add(1)
	return func() {
		s.activeWebSockets.Add(-1)
	}
}

func (s *State) TrackVoiceJoin(roomID, identity string) {
	if s == nil || roomID == "" || identity == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.voiceSessions[roomID+"\x00"+identity] = struct{}{}
}

func (s *State) TrackVoiceLeave(roomID, identity string) {
	if s == nil || roomID == "" || identity == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.voiceSessions, roomID+"\x00"+identity)
}

func (s *State) TrackHTTP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if shouldTrackRequest(r) {
			done := s.TrackRequest()
			defer done()
		}
		next.ServeHTTP(w, r)
	})
}

func (s *State) RejectWhenDraining(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if s.IsDraining() {
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Retry-After", "5")
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "instance is draining"})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *State) HealthHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":     "ok",
		"draining":   s.IsDraining(),
		"release_id": s.Snapshot().ReleaseID,
	})
}

func (s *State) ReadyHandler(w http.ResponseWriter, r *http.Request) {
	snapshot := s.Snapshot()
	w.Header().Set("Content-Type", "application/json")
	if snapshot.Draining {
		w.WriteHeader(http.StatusServiceUnavailable)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status": "draining",
			"ready":  false,
			"state":  snapshot,
		})
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status": "ok",
		"ready":  true,
		"state":  snapshot,
	})
}

func (s *State) StateHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(s.Snapshot())
}

func (s *State) DrainHandler(w http.ResponseWriter, r *http.Request) {
	s.transitionHandler(w, r, true)
}

func (s *State) UndrainHandler(w http.ResponseWriter, r *http.Request) {
	s.transitionHandler(w, r, false)
}

func (s *State) transitionHandler(w http.ResponseWriter, r *http.Request, draining bool) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !isLoopbackRemote(r.RemoteAddr) {
		http.Error(w, "forbidden", http.StatusForbidden)
		return
	}

	s.SetDraining(draining)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(s.Snapshot())
}

func shouldTrackRequest(r *http.Request) bool {
	switch r.URL.Path {
	case PathHealth, PathReady, PathInstanceState, PathInstanceDrain, PathInstanceReady:
		return false
	default:
		return true
	}
}

func isLoopbackRemote(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func firstEnv(keys ...string) string {
	for _, key := range keys {
		if value := strings.TrimSpace(os.Getenv(key)); value != "" {
			return value
		}
	}
	return ""
}
