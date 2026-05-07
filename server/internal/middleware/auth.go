package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/dlett/blab/server/internal/model"
	"github.com/dlett/blab/server/internal/store"
	"github.com/dlett/blab/server/pkg/observability"
)

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": message})
}

type contextKey string

const userKey contextKey = "user"

// ExtractToken returns the session token from the request by checking
// (in order): Authorization Bearer header, session cookie, ?token= query param.
func ExtractToken(r *http.Request) string {
	if auth := r.Header.Get("Authorization"); strings.HasPrefix(auth, "Bearer ") {
		return strings.TrimPrefix(auth, "Bearer ")
	}
	if cookie, err := r.Cookie("session"); err == nil {
		return cookie.Value
	}
	if tok := r.URL.Query().Get("token"); tok != "" {
		return tok
	}
	return ""
}

func RequireAuth(sessions store.SessionStore, users store.UserStore, opts ...AuthOption) func(http.Handler) http.Handler {
	cfg := authConfig{}
	for _, o := range opts {
		o(&cfg)
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			token := ExtractToken(r)
			if token == "" {
				writeError(w, http.StatusUnauthorized, "not authenticated")
				return
			}

			user, err := sessions.GetSession(r.Context(), token)
			if err != nil {
				writeError(w, http.StatusUnauthorized, "not authenticated")
				return
			}

			if cfg.lastSeen != nil {
				go cfg.lastSeen.Touch(user.ID)
			} else {
				go users.TouchLastSeen(context.Background(), user.ID)
			}

			ctx := context.WithValue(r.Context(), userKey, user)
			observability.SetUser(ctx, user.ID)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

type authConfig struct {
	lastSeen *LastSeenDebouncer
}

// AuthOption configures RequireAuth behaviour.
type AuthOption func(*authConfig)

// WithLastSeenDebouncer uses the given debouncer instead of calling
// TouchLastSeen on every request.
func WithLastSeenDebouncer(d *LastSeenDebouncer) AuthOption {
	return func(c *authConfig) { c.lastSeen = d }
}

func UserFromContext(ctx context.Context) *model.User {
	user, _ := ctx.Value(userKey).(*model.User)
	return user
}

// WithUser returns a new context carrying the given user. This is useful in
// tests to bypass the RequireAuth middleware.
func WithUser(ctx context.Context, user *model.User) context.Context {
	return context.WithValue(ctx, userKey, user)
}
