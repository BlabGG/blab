package app

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"

	"github.com/dlett/blab/server/internal/cache"
	"github.com/dlett/blab/server/internal/handler"
	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/push"
	"github.com/dlett/blab/server/internal/storage"
	"github.com/dlett/blab/server/internal/store"
	"github.com/dlett/blab/server/pkg/lifecycle"
	"github.com/dlett/blab/server/pkg/lkservice"
	"github.com/dlett/blab/server/pkg/observability"
)

const (
	// lastSeenDebounceInterval controls how often a user's last-seen timestamp
	// is updated (at most once per interval per user).
	lastSeenDebounceInterval = 1 * time.Minute

	// sessionCleanupInterval controls how often expired sessions are purged.
	sessionCleanupInterval = 1 * time.Hour

	// Rate limiter settings: (requests-per-second, burst).
	authRateLimit    = 5
	authRateBurst    = 10
	apiRateLimit     = 20
	apiRateBurst     = 40
	messageRateLimit = 5
	messageRateBurst = 10
)

type APNSConfig = push.APNSConfig

// Config holds settings that do not map to an external dependency.
type Config struct {
	DatabaseType     string // "sqlite" or "mysql"
	RateLimitEnabled bool
	VAPIDPublicKey   string
	VAPIDPrivateKey  string
	APNS             APNSConfig
	PublicURL        string
	Lifecycle        *lifecycle.State
}

// Deps contains all external dependencies needed to construct the blab HTTP handler.
type Deps struct {
	DB           StoreSet
	Storage      storage.Storage
	LK           *lkservice.Service
	RoomHub      hub.RoomBroadcaster
	GlobalHub    hub.GlobalBroadcaster
	LinkCache    cache.Cache
	SessionCache cache.Cache
	Config       Config
}

// StoreSet groups all store implementations so callers can provide them as a unit.
type StoreSet struct {
	Room             store.RoomStore
	User             store.UserStore
	Session          store.SessionStore
	Message          store.MessageStore
	VolumePrefs      store.VolumePrefsStore
	ReadPosition     store.ReadPositionStore
	Mention          store.MentionStore
	Reaction         store.ReactionStore
	Conversation     store.ConversationStore
	ServerSettings   store.ServerSettingsStore
	PushSubscription store.PushSubscriptionStore
	Role             store.RoleStore
	Category         store.CategoryStore
	Emoji            store.EmojiStore

	// DeleteExpiredSessions is called periodically to clean up expired sessions.
	DeleteExpiredSessions func() (int64, error)
}

// CleanupFunc should be called when the server is shutting down.
type CleanupFunc func()

// New wires up all handlers and returns the blab HTTP handler. The returned
// CleanupFunc stops background goroutines (session cleanup ticker). The
// caller is responsible for managing the HTTP server lifecycle.
func New(deps Deps) (http.Handler, CleanupFunc, error) {
	lifecycleState := deps.Config.Lifecycle
	if lifecycleState == nil {
		lifecycleState = lifecycle.New("")
	}

	sessionStore := store.NewCachedSessionStore(deps.DB.Session, deps.SessionCache)

	lastSeenDebouncer := authmw.NewLastSeenDebouncer(deps.DB.User, lastSeenDebounceInterval)

	pushSender := push.NewSender(
		deps.DB.PushSubscription,
		deps.DB.Room,
		deps.DB.Message,
		deps.DB.ReadPosition,
		deps.DB.Mention,
		deps.DB.Conversation,
		deps.Config.VAPIDPublicKey,
		deps.Config.VAPIDPrivateKey,
		deps.Config.APNS,
	)
	roomHandler := handler.NewRoomHandler(deps.DB.Room, deps.DB.User, deps.DB.Role, deps.LK, deps.GlobalHub)
	messageHandler := handler.NewMessageHandler(deps.DB.Room, deps.DB.Message, deps.DB.User, deps.DB.Mention, deps.DB.Reaction, deps.DB.Conversation, deps.DB.Role, deps.Storage, deps.RoomHub, deps.GlobalHub, pushSender, deps.Config.PublicURL, lifecycleState)
	conversationHandler := handler.NewConversationHandler(deps.DB.Conversation, deps.DB.Room, deps.DB.User, deps.GlobalHub)
	mentionHandler := handler.NewMentionHandler(deps.DB.Mention)
	eventsHandler := handler.NewEventsHandler(deps.GlobalHub, lifecycleState)
	voiceStatusHandler := handler.NewVoiceStatusHandler(deps.GlobalHub, deps.DB.Room, lifecycleState)
	tokenHandler := handler.NewTokenHandler(deps.LK)
	authHandler := handler.NewAuthHandler(deps.DB.User, sessionStore, deps.DB.ServerSettings, deps.DB.Message, deps.DB.Role, deps.DB.ReadPosition, deps.DB.Room, deps.GlobalHub, deps.RoomHub)
	serverSettingsHandler := handler.NewServerSettingsHandler(deps.DB.ServerSettings, deps.DB.Role, deps.Storage, deps.GlobalHub)
	roleHandler := handler.NewRoleHandler(deps.DB.Role, deps.GlobalHub)
	categoryHandler := handler.NewCategoryHandler(deps.DB.Category, deps.DB.Room, deps.DB.Role, deps.GlobalHub)
	avatarHandler := handler.NewAvatarHandler(deps.DB.User, deps.Storage, deps.GlobalHub)
	emojiHandler := handler.NewEmojiHandler(deps.DB.Emoji, deps.DB.Role, deps.Storage, deps.GlobalHub)
	volumePrefsHandler := handler.NewVolumePrefsHandler(deps.DB.VolumePrefs)
	readPositionHandler := handler.NewReadPositionHandler(deps.DB.ReadPosition, deps.DB.Room, deps.DB.Message, deps.DB.Conversation, pushSender)
	linkPreviewHandler := handler.NewLinkPreviewHandler(deps.LinkCache)
	pushHandler := handler.NewPushHandler(deps.DB.PushSubscription, deps.Config.VAPIDPublicKey, deps.Config.APNS.Enabled())

	// Start session cleanup ticker.
	sessionDone := make(chan struct{})
	go func() {
		ticker := time.NewTicker(sessionCleanupInterval)
		defer ticker.Stop()
		for {
			select {
			case <-sessionDone:
				return
			case <-ticker.C:
				if deps.DB.DeleteExpiredSessions != nil {
					n, err := deps.DB.DeleteExpiredSessions()
					if err != nil {
						slog.Warn("session cleanup failed", "error", err)
					} else if n > 0 {
						slog.Info("expired sessions cleaned up", "count", n)
					}
				}
			}
		}
	}()

	r := chi.NewRouter()

	r.Use(authmw.RequestID)
	r.Use(observability.SentryHTTP)
	r.Use(authmw.SlogLogger)
	r.Use(observability.Recoverer)
	r.Use(lifecycleState.TrackHTTP)
	r.Use(cors.Handler(corsOptions()))

	r.Get(lifecycle.PathHealth, lifecycleState.HealthHandler)
	r.Get(lifecycle.PathReady, lifecycleState.ReadyHandler)
	r.Get(lifecycle.PathInstanceState, lifecycleState.StateHandler)
	r.Post(lifecycle.PathInstanceDrain, lifecycleState.DrainHandler)
	r.Post(lifecycle.PathInstanceReady, lifecycleState.UndrainHandler)

	r.Get("/api/server-info", func(w http.ResponseWriter, r *http.Request) {
		settings, err := deps.DB.ServerSettings.Get(r.Context())
		name := "Blab"
		iconURL := ""
		if err == nil {
			if settings.ServerName != "" {
				name = settings.ServerName
			}
			iconURL = settings.ServerIconURL
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"name": name, "serverIconUrl": iconURL})
	})

	noop := func(next http.Handler) http.Handler { return next }
	authLimit, apiLimit, msgLimit := noop, noop, noop
	if deps.Config.RateLimitEnabled {
		authLimit = authmw.NewRateLimiter(authRateLimit, authRateBurst).Handler
		apiLimit = authmw.NewRateLimiter(apiRateLimit, apiRateBurst).Handler
		msgLimit = authmw.NewRateLimiter(messageRateLimit, messageRateBurst).Handler
	}
	drainGuard := lifecycleState.RejectWhenDraining

	r.Route("/api/auth", func(r chi.Router) {
		r.With(drainGuard, authLimit).Post("/signup", authHandler.Signup)
		r.With(drainGuard, authLimit).Post("/login", authHandler.Login)
		r.Post("/logout", authHandler.Logout)
		r.With(authmw.RequireAuth(sessionStore, deps.DB.User, authmw.WithLastSeenDebouncer(lastSeenDebouncer))).Get("/me", authHandler.Me)
		r.With(drainGuard, authmw.RequireAuth(sessionStore, deps.DB.User, authmw.WithLastSeenDebouncer(lastSeenDebouncer))).Post("/token-exchange", authHandler.TokenExchange)
	})

	if ls, ok := deps.Storage.(*storage.Local); ok {
		r.Get("/api/files/*", handler.ServeFiles("/api/files/", ls.BaseDir()))
	}

	r.Group(func(r chi.Router) {
		r.Use(authmw.RequireAuth(sessionStore, deps.DB.User, authmw.WithLastSeenDebouncer(lastSeenDebouncer)))
		r.Use(apiLimit)
		r.Use(maxBodySize(105 << 20)) // Allows bounded message media uploads; narrower routes keep their smaller caps.

		r.With(drainGuard).Get("/api/events", eventsHandler.HandleWebSocket)

		r.With(maxBodySize(6<<20)).Post("/api/avatar", avatarHandler.Upload)
		r.Delete("/api/avatar", avatarHandler.Delete)
		r.Get("/api/emojis", emojiHandler.List)
		r.With(maxBodySize(6<<20)).Post("/api/emojis", emojiHandler.Upload)
		r.Delete("/api/emojis/{emojiID}", emojiHandler.Delete)

		r.Route("/api/rooms", func(r chi.Router) {
			r.Get("/", roomHandler.List)
			r.Post("/", roomHandler.Create)
			r.Put("/order", roomHandler.Reorder)
			r.Get("/{roomID}", roomHandler.Get)
			r.Patch("/{roomID}", roomHandler.Update)
			r.Delete("/{roomID}", roomHandler.Delete)
			r.Get("/{roomID}/participants", roomHandler.ListParticipants)
			r.Get("/{roomID}/messages", messageHandler.ListMessages)
			r.With(msgLimit, maxBodySize(105<<20)).Post("/{roomID}/messages", messageHandler.SendMessage)
			r.Put("/{roomID}/messages/{messageID}/reactions", messageHandler.ToggleReaction)
			r.Delete("/{roomID}/messages/{messageID}", messageHandler.DeleteMessage)
			r.With(drainGuard).Get("/{roomID}/ws", messageHandler.HandleRoomWebSocket)
			r.With(drainGuard).Post("/{roomID}/voice-join", voiceStatusHandler.Join)
			r.Post("/{roomID}/voice-leave", voiceStatusHandler.Leave)
			r.Post("/{roomID}/voice-track-status", voiceStatusHandler.TrackStatus)
			r.Put("/{roomID}/read-position", readPositionHandler.MarkRead)
		})

		r.With(drainGuard).Post("/api/token", tokenHandler.Create)
		r.Get("/api/users", authHandler.ListUsers)
		r.Put("/api/users/me/nameplate", authHandler.UpdateNameplate)

		r.Get("/api/volume-prefs", volumePrefsHandler.List)
		r.Put("/api/volume-prefs", volumePrefsHandler.Set)

		r.Get("/api/conversations", conversationHandler.List)
		r.Post("/api/conversations", conversationHandler.FindOrCreate)
		r.Post("/api/conversations/{roomID}/members", conversationHandler.AddMembers)

		r.Get("/api/read-positions", readPositionHandler.List)

		r.Get("/api/mention-counts", mentionHandler.List)

		r.Get("/api/link-preview", linkPreviewHandler.GetPreview)

		r.Get("/api/server-settings", serverSettingsHandler.Get)
		r.Patch("/api/server-settings", serverSettingsHandler.Update)
		r.With(maxBodySize(11<<20)).Post("/api/server-settings/banner", serverSettingsHandler.UploadBanner)
		r.Delete("/api/server-settings/banner", serverSettingsHandler.DeleteBanner)
		r.With(maxBodySize(11<<20)).Post("/api/server-settings/icon", serverSettingsHandler.UploadIcon)
		r.Delete("/api/server-settings/icon", serverSettingsHandler.DeleteIcon)

		r.Route("/api/roles", func(r chi.Router) {
			r.Get("/", roleHandler.List)
			r.Post("/", roleHandler.Create)
			r.Put("/order", roleHandler.Reorder)
			r.Get("/{roleID}", roleHandler.Get)
			r.Patch("/{roleID}", roleHandler.Update)
			r.Delete("/{roleID}", roleHandler.Delete)
			r.Get("/{roleID}/members", roleHandler.ListMembers)
			r.Post("/{roleID}/members", roleHandler.AddMember)
			r.Delete("/{roleID}/members/{userID}", roleHandler.RemoveMember)
		})

		r.Route("/api/categories", func(r chi.Router) {
			r.Get("/", categoryHandler.List)
			r.Post("/", categoryHandler.Create)
			r.Put("/order", categoryHandler.Reorder)
			r.Patch("/{categoryID}", categoryHandler.Update)
			r.Delete("/{categoryID}", categoryHandler.Delete)
		})

		r.Get("/api/push/vapid-key", pushHandler.GetVAPIDKey)
		r.Post("/api/push/subscribe", pushHandler.Subscribe)
		r.Delete("/api/push/subscribe", pushHandler.Unsubscribe)
		r.Post("/api/push/apns-token", pushHandler.RegisterAPNSToken)
		r.Delete("/api/push/apns-token", pushHandler.UnregisterAPNSToken)
	})

	cleanup := func() {
		close(sessionDone)
	}

	return r, cleanup, nil
}

func corsOptions() cors.Options {
	return cors.Options{
		AllowOriginFunc: func(r *http.Request, origin string) bool {
			return true
		},
		AllowedMethods: []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders: []string{
			"Accept",
			"Authorization",
			"Baggage",
			"Content-Type",
			"Sentry-Trace",
			"Traceparent",
		},
		AllowCredentials: true,
		MaxAge:           300,
	}
}

func maxBodySize(maxBytes int64) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Body != nil {
				r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
			}
			next.ServeHTTP(w, r)
		})
	}
}
