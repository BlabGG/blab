package main

import (
	"context"
	"database/sql"
	"embed"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	_ "github.com/go-sql-driver/mysql"
	"github.com/golang-migrate/migrate/v4"
	mysqlmigrate "github.com/golang-migrate/migrate/v4/database/mysql"
	"github.com/golang-migrate/migrate/v4/database/sqlite3"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	_ "github.com/mattn/go-sqlite3"

	"github.com/redis/go-redis/v9"

	"blab/server/internal/cache"
	"blab/server/internal/config"
	"blab/server/internal/handler"
	"blab/server/internal/hub"
	authmw "blab/server/internal/middleware"
	"blab/server/internal/push"
	"blab/server/internal/storage"
	"blab/server/internal/store"
	"blab/server/pkg/lkservice"
)

//go:embed migrations
var migrationsFS embed.FS

//go:embed mysql_migrations
var mysqlMigrationsFS embed.FS

func parseLogLevel(s string) slog.Level {
	switch s {
	case "debug":
		return slog.LevelDebug
	case "warn":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func main() {
	cfg := config.Load()

	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{
		Level: parseLogLevel(cfg.LogLevel),
	})))

	var db *sql.DB
	var err error
	switch cfg.DatabaseType {
	case "mysql":
		dsn := fmt.Sprintf("%s:%s@tcp(%s:%s)/%s?parseTime=true&multiStatements=true",
			cfg.MySQLUser, cfg.MySQLPassword, cfg.MySQLHost, cfg.MySQLPort, cfg.MySQLDatabase)
		db, err = sql.Open("mysql", dsn)
		if err != nil {
			slog.Error("failed to open mysql", "error", err); os.Exit(1)
		}
		db.SetMaxOpenConns(25)
		db.SetMaxIdleConns(10)
		db.SetConnMaxLifetime(5 * time.Minute)
		if err := runMySQLMigrations(db); err != nil {
			slog.Error("mysql migrations failed", "error", err); os.Exit(1)
		}
		slog.Info("database backend", "type", "mysql")
	default:
		db, err = sql.Open("sqlite3", cfg.DatabasePath+"?_journal_mode=WAL&_busy_timeout=5000")
		if err != nil {
			slog.Error("failed to open database", "error", err); os.Exit(1)
		}
		db.SetMaxOpenConns(1)
		db.SetMaxIdleConns(1)
		db.SetConnMaxLifetime(0)
		if err := runMigrations(db); err != nil {
			slog.Error("migrations failed", "error", err); os.Exit(1)
		}
		slog.Info("database backend", "type", "sqlite")
	}
	defer db.Close()

	// Initialise file storage backend.
	var fileStorage storage.Storage
	switch cfg.StorageType {
	case "s3":
		fileStorage = storage.NewS3(storage.S3Config{
			Bucket:    cfg.S3Bucket,
			Region:    cfg.S3Region,
			AccessKey: cfg.S3AccessKey,
			SecretKey: cfg.S3SecretKey,
			Endpoint:  cfg.S3Endpoint,
			CDNUrl:    cfg.S3CDNUrl,
		})
		slog.Info("storage backend", "type", "s3")
	default:
		uploadDir := filepath.Join("uploads")
		if err := handler.EnsureDir(filepath.Join(uploadDir, "avatars")); err != nil {
			slog.Error("failed to create upload dir", "error", err); os.Exit(1)
		}
		fileStorage = storage.NewLocal(uploadDir, "/api/files")
		slog.Info("storage backend", "type", "local")
	}

	lk := lkservice.New(cfg.LiveKitHost, cfg.LiveKitAPIKey, cfg.LiveKitSecret, cfg.LiveKitWSURL)

	var (
		roomStore             store.RoomStore
		userStore             store.UserStore
		sessionStore          store.SessionStore
		messageStore          store.MessageStore
		volumePrefsStore      store.VolumePrefsStore
		readPositionStore     store.ReadPositionStore
		mentionStore          store.MentionStore
		reactionStore         store.ReactionStore
		conversationStore     store.ConversationStore
		serverSettingsStore   store.ServerSettingsStore
		pushSubscriptionStore store.PushSubscriptionStore
		roleStore             store.RoleStore
		categoryStore         store.CategoryStore
		deleteExpiredSessions func() (int64, error)
	)

	switch cfg.DatabaseType {
	case "mysql":
		mu := store.NewMySQLUserStore(db, fileStorage.URL)
		roomStore = store.NewMySQLRoomStore(db)
		userStore = mu
		sessionStore = mu
		messageStore = store.NewMySQLMessageStore(db)
		volumePrefsStore = store.NewMySQLVolumePrefsStore(db)
		readPositionStore = store.NewMySQLReadPositionStore(db)
		mentionStore = store.NewMySQLMentionStore(db)
		reactionStore = store.NewMySQLReactionStore(db)
		conversationStore = store.NewMySQLConversationStore(db)
		serverSettingsStore = store.NewMySQLServerSettingsStore(db)
		pushSubscriptionStore = store.NewMySQLPushSubscriptionStore(db)
		roleStore = store.NewMySQLRoleStore(db)
		categoryStore = store.NewMySQLCategoryStore(db)
		deleteExpiredSessions = mu.DeleteExpiredSessions
	default:
		su := store.NewSQLiteUserStore(db, fileStorage.URL)
		roomStore = store.NewSQLiteRoomStore(db)
		userStore = su
		sessionStore = su
		messageStore = store.NewSQLiteMessageStore(db)
		volumePrefsStore = store.NewSQLiteVolumePrefsStore(db)
		readPositionStore = store.NewSQLiteReadPositionStore(db)
		mentionStore = store.NewSQLiteMentionStore(db)
		reactionStore = store.NewSQLiteReactionStore(db)
		conversationStore = store.NewSQLiteConversationStore(db)
		serverSettingsStore = store.NewSQLiteServerSettingsStore(db)
		pushSubscriptionStore = store.NewSQLitePushSubscriptionStore(db)
		roleStore = store.NewSQLiteRoleStore(db)
		categoryStore = store.NewSQLiteCategoryStore(db)
		deleteExpiredSessions = su.DeleteExpiredSessions
	}

	go func() {
		ticker := time.NewTicker(1 * time.Hour)
		defer ticker.Stop()
		for range ticker.C {
			n, err := deleteExpiredSessions()
			if err != nil {
				slog.Warn("cleanup expired sessions", "error", err)
			} else if n > 0 {
				slog.Info("cleaned up expired sessions", "count", n)
			}
		}
	}()

	// Initialise pub/sub and cache backends.
	var (
		chatHub      hub.RoomBroadcaster
		globalHub    hub.GlobalBroadcaster
		linkCache    cache.Cache
		sessionCache cache.Cache
		closeHubs    func() // called on shutdown for Redis subscriber goroutines
	)
	switch cfg.PubSubType {
	case "redis":
		opts, err := redis.ParseURL(cfg.RedisURL)
		if err != nil {
			slog.Error("failed to parse REDIS_URL", "error", err); os.Exit(1)
		}
		rdb := redis.NewClient(opts)
		if err := rdb.Ping(context.Background()).Err(); err != nil {
			slog.Error("redis ping failed", "error", err); os.Exit(1)
		}
		rr := hub.NewRedisRoom(rdb)
		rg := hub.NewRedisGlobal(rdb)
		chatHub = rr
		globalHub = rg
		linkCache = cache.NewRedis(rdb, "blab:linkpreview:")
		sessionCache = cache.NewRedis(rdb, "blab:session:")
		closeHubs = func() { rr.Close(); rg.Close(); rdb.Close() }
		slog.Info("pub/sub backend", "type", "redis")
	default:
		chatHub = hub.New()
		globalHub = hub.NewGlobal()
		linkCache = cache.NewMemory(1000)
		sessionCache = cache.NewMemory(1000)
		closeHubs = func() {}
		slog.Info("pub/sub backend", "type", "memory")
	}

	sessionStore = store.NewCachedSessionStore(sessionStore, sessionCache)

	lastSeenDebouncer := authmw.NewLastSeenDebouncer(userStore, 1*time.Minute)

	pushSender := push.NewSender(pushSubscriptionStore, globalHub, cfg.VAPIDPublicKey, cfg.VAPIDPrivateKey)
	roomHandler := handler.NewRoomHandler(roomStore, userStore, roleStore, lk, globalHub)
	messageHandler := handler.NewMessageHandler(roomStore, messageStore, userStore, mentionStore, reactionStore, conversationStore, roleStore, chatHub, globalHub, pushSender)
	conversationHandler := handler.NewConversationHandler(conversationStore, roomStore, userStore, globalHub)
	mentionHandler := handler.NewMentionHandler(mentionStore)
	eventsHandler := handler.NewEventsHandler(globalHub)
	voiceStatusHandler := handler.NewVoiceStatusHandler(globalHub, roomStore)
	tokenHandler := handler.NewTokenHandler(lk)
	authHandler := handler.NewAuthHandler(userStore, sessionStore, serverSettingsStore, messageStore, roleStore, globalHub, chatHub)
	serverSettingsHandler := handler.NewServerSettingsHandler(serverSettingsStore, roleStore, globalHub)
	roleHandler := handler.NewRoleHandler(roleStore, globalHub)
	categoryHandler := handler.NewCategoryHandler(categoryStore, roomStore, roleStore, globalHub)
	avatarHandler := handler.NewAvatarHandler(userStore, fileStorage, globalHub)
	volumePrefsHandler := handler.NewVolumePrefsHandler(volumePrefsStore)
	readPositionHandler := handler.NewReadPositionHandler(readPositionStore, roomStore, messageStore, conversationStore)
	linkPreviewHandler := handler.NewLinkPreviewHandler(linkCache)
	pushHandler := handler.NewPushHandler(pushSubscriptionStore, cfg.VAPIDPublicKey)

	r := chi.NewRouter()

	r.Use(authmw.RequestID)
	r.Use(authmw.SlogLogger)
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowOriginFunc: func(r *http.Request, origin string) bool {
			return true
		},
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type", "Authorization"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.Get("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok"}`))
	})

	r.Get("/api/server-info", func(w http.ResponseWriter, r *http.Request) {
		settings, err := serverSettingsStore.Get()
		name := "Blab"
		if err == nil && settings.ServerName != "" {
			name = settings.ServerName
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"name": name})
	})

	// Rate limiters: auth endpoints are strict (5/s burst 10), general API is lenient (20/s burst 40).
	// Disable with RATE_LIMIT=false for testing.
	noop := func(next http.Handler) http.Handler { return next }
	authLimit, apiLimit, msgLimit := noop, noop, noop
	if cfg.RateLimitEnabled {
		authLimit = authmw.NewRateLimiter(5, 10).Handler
		apiLimit = authmw.NewRateLimiter(20, 40).Handler
		msgLimit = authmw.NewRateLimiter(5, 10).Handler
	}

	r.Route("/api/auth", func(r chi.Router) {
		r.With(authLimit).Post("/signup", authHandler.Signup)
		r.With(authLimit).Post("/login", authHandler.Login)
		r.Post("/logout", authHandler.Logout)
		r.With(authmw.RequireAuth(sessionStore, userStore, authmw.WithLastSeenDebouncer(lastSeenDebouncer))).Get("/me", authHandler.Me)
		r.With(authmw.RequireAuth(sessionStore, userStore, authmw.WithLastSeenDebouncer(lastSeenDebouncer))).Post("/token-exchange", authHandler.TokenExchange)
	})

	if ls, ok := fileStorage.(*storage.Local); ok {
		r.Get("/api/files/*", handler.ServeFiles("/api/files/", ls.BaseDir()))
	}

	r.Group(func(r chi.Router) {
		r.Use(authmw.RequireAuth(sessionStore, userStore, authmw.WithLastSeenDebouncer(lastSeenDebouncer)))
		r.Use(apiLimit)
		r.Use(maxBodySize(1 << 20)) // 1MB default

		r.Get("/api/events", eventsHandler.HandleWebSocket)

		r.With(maxBodySize(6<<20)).Post("/api/avatar", avatarHandler.Upload)
		r.Delete("/api/avatar", avatarHandler.Delete)

		r.Route("/api/rooms", func(r chi.Router) {
			r.Get("/", roomHandler.List)
			r.Post("/", roomHandler.Create)
			r.Put("/order", roomHandler.Reorder)
			r.Get("/{roomID}", roomHandler.Get)
			r.Patch("/{roomID}", roomHandler.Update)
			r.Delete("/{roomID}", roomHandler.Delete)
			r.Get("/{roomID}/participants", roomHandler.ListParticipants)
			r.Get("/{roomID}/messages", messageHandler.ListMessages)
			r.With(msgLimit).Post("/{roomID}/messages", messageHandler.SendMessage)
			r.Put("/{roomID}/messages/{messageID}/reactions", messageHandler.ToggleReaction)
			r.Delete("/{roomID}/messages/{messageID}", messageHandler.DeleteMessage)
			r.Get("/{roomID}/ws", messageHandler.HandleRoomWebSocket)
			r.Post("/{roomID}/voice-join", voiceStatusHandler.Join)
			r.Post("/{roomID}/voice-leave", voiceStatusHandler.Leave)
			r.Post("/{roomID}/voice-track-status", voiceStatusHandler.TrackStatus)
			r.Put("/{roomID}/read-position", readPositionHandler.MarkRead)
		})

		r.Post("/api/token", tokenHandler.Create)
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
	})

	srv := &http.Server{Addr: ":" + cfg.Port, Handler: r}

	done := make(chan os.Signal, 1)
	signal.Notify(done, os.Interrupt, syscall.SIGTERM)

	go func() {
		slog.Info("server starting", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("server failed", "error", err); os.Exit(1)
		}
	}()

	<-done
	slog.Info("shutting down")

	closeHubs()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		slog.Error("shutdown error", "error", err)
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

func runMigrations(db *sql.DB) error {
	srcDriver, err := iofs.New(migrationsFS, "migrations")
	if err != nil {
		return err
	}

	dbDriver, err := sqlite3.WithInstance(db, &sqlite3.Config{})
	if err != nil {
		return err
	}

	m, err := migrate.NewWithInstance("iofs", srcDriver, "sqlite3", dbDriver)
	if err != nil {
		return err
	}

	if err := m.Up(); err != nil && err != migrate.ErrNoChange {
		return err
	}
	return nil
}

func runMySQLMigrations(db *sql.DB) error {
	srcDriver, err := iofs.New(mysqlMigrationsFS, "mysql_migrations")
	if err != nil {
		return err
	}

	dbDriver, err := mysqlmigrate.WithInstance(db, &mysqlmigrate.Config{})
	if err != nil {
		return err
	}

	m, err := migrate.NewWithInstance("iofs", srcDriver, "mysql", dbDriver)
	if err != nil {
		return err
	}

	if err := m.Up(); err != nil && err != migrate.ErrNoChange {
		return err
	}
	return nil
}
