package main

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	_ "github.com/go-sql-driver/mysql"
	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/database/sqlite3"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	_ "github.com/mattn/go-sqlite3"

	"github.com/redis/go-redis/v9"

	"github.com/dlett/blab/server/internal/cache"
	"github.com/dlett/blab/server/internal/config"
	"github.com/dlett/blab/server/internal/handler"
	"github.com/dlett/blab/server/internal/hub"
	"github.com/dlett/blab/server/internal/push"
	"github.com/dlett/blab/server/internal/storage"
	"github.com/dlett/blab/server/internal/store"
	"github.com/dlett/blab/server/pkg/app"
	"github.com/dlett/blab/server/pkg/lkservice"
	blabmigrate "github.com/dlett/blab/server/pkg/migrate"
	"github.com/dlett/blab/server/pkg/observability"
)

//go:embed migrations
var migrationsFS embed.FS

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

	if err := observability.Init(context.Background(), observability.Config{
		ServiceName:             "blab-server",
		DSN:                     cfg.SentryDSN,
		Environment:             cfg.SentryEnvironment,
		Release:                 cfg.SentryRelease,
		ServerName:              cfg.SentryServerName,
		LogLevel:                parseLogLevel(cfg.LogLevel),
		Debug:                   cfg.SentryDebug,
		EnableLogs:              cfg.SentryEnableLogs,
		EnableTracing:           cfg.SentryEnableTracing,
		TracesSampleRate:        cfg.SentryTracesSampleRate,
		EnableMetrics:           cfg.SentryEnableMetrics,
		SendDefaultPII:          cfg.SentrySendDefaultPII,
		TracePropagationTargets: cfg.SentryTracePropagationTargets,
	}); err != nil {
		slog.Error("sentry initialization failed", "error", err)
	}
	defer observability.Flush(2 * time.Second)

	var db *sql.DB
	var err error
	switch cfg.DatabaseType {
	case "mysql":
		dsn := fmt.Sprintf("%s:%s@tcp(%s:%s)/%s?parseTime=true&multiStatements=true",
			cfg.MySQLUser, cfg.MySQLPassword, cfg.MySQLHost, cfg.MySQLPort, cfg.MySQLDatabase)
		db, err = sql.Open("mysql", dsn)
		if err != nil {
			slog.Error("failed to open mysql", "error", err)
			os.Exit(1)
		}
		db.SetMaxOpenConns(25)
		db.SetMaxIdleConns(10)
		db.SetConnMaxLifetime(5 * time.Minute)
		if err := blabmigrate.RunMySQL(db); err != nil {
			slog.Error("mysql migrations failed", "error", err)
			os.Exit(1)
		}
		slog.Info("database backend", "type", "mysql")
	default:
		db, err = sql.Open("sqlite3", cfg.DatabasePath+"?_journal_mode=WAL&_busy_timeout=5000")
		if err != nil {
			slog.Error("failed to open database", "error", err)
			os.Exit(1)
		}
		db.SetMaxOpenConns(1)
		db.SetMaxIdleConns(1)
		db.SetConnMaxLifetime(0)
		if err := runMigrations(db); err != nil {
			slog.Error("migrations failed", "error", err)
			os.Exit(1)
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
			KeyPrefix: cfg.S3KeyPrefix,
		})
		slog.Info("storage backend", "type", "s3")
	default:
		uploadDir := filepath.Join("uploads")
		if err := handler.EnsureDir(filepath.Join(uploadDir, "avatars")); err != nil {
			slog.Error("failed to create upload dir", "error", err)
			os.Exit(1)
		}
		if err := handler.EnsureDir(filepath.Join(uploadDir, "emojis")); err != nil {
			slog.Error("failed to create upload dir", "error", err)
			os.Exit(1)
		}
		if err := handler.EnsureDir(filepath.Join(uploadDir, "server-banners")); err != nil {
			slog.Error("failed to create upload dir", "error", err)
			os.Exit(1)
		}
		if err := handler.EnsureDir(filepath.Join(uploadDir, "server-icons")); err != nil {
			slog.Error("failed to create upload dir", "error", err)
			os.Exit(1)
		}
		if err := handler.EnsureDir(filepath.Join(uploadDir, "message-attachments")); err != nil {
			slog.Error("failed to create upload dir", "error", err)
			os.Exit(1)
		}
		fileStorage = storage.NewLocal(uploadDir, "/api/files")
		slog.Info("storage backend", "type", "local")
	}

	lk := lkservice.New(cfg.LiveKitHost, cfg.LiveKitAPIKey, cfg.LiveKitSecret, cfg.LiveKitWSURL, cfg.LiveKitRoomPrefix)

	// Build store set.
	var d *store.DB
	switch cfg.DatabaseType {
	case "mysql":
		d = store.NewMySQLDB(db, cfg.ServerID)
	default:
		d = store.NewSQLiteDB(db)
	}

	u := store.NewUserStore(d, fileStorage.URL)
	stores := app.StoreSet{
		Room:                  store.NewRoomStore(d),
		User:                  u,
		Session:               u,
		Message:               store.NewMessageStore(d, fileStorage.URL),
		VolumePrefs:           store.NewVolumePrefsStore(d),
		ReadPosition:          store.NewReadPositionStore(d),
		Mention:               store.NewMentionStore(d),
		Reaction:              store.NewReactionStore(d),
		Conversation:          store.NewConversationStore(d),
		ServerSettings:        store.NewServerSettingsStore(d, fileStorage.URL),
		PushSubscription:      store.NewPushSubscriptionStore(d),
		Role:                  store.NewRoleStore(d),
		Category:              store.NewCategoryStore(d),
		Emoji:                 store.NewEmojiStore(d, fileStorage.URL),
		DeleteExpiredSessions: u.DeleteExpiredSessions,
	}

	// Initialise pub/sub and cache backends.
	var (
		chatHub      hub.RoomBroadcaster
		globalHub    hub.GlobalBroadcaster
		linkCache    cache.Cache
		sessionCache cache.Cache
		closeHubs    func()
	)
	switch cfg.PubSubType {
	case "redis":
		opts, err := redis.ParseURL(cfg.RedisURL)
		if err != nil {
			slog.Error("failed to parse REDIS_URL", "error", err)
			os.Exit(1)
		}
		rdb := redis.NewClient(opts)
		if err := rdb.Ping(context.Background()).Err(); err != nil {
			slog.Error("redis ping failed", "error", err)
			os.Exit(1)
		}
		rr := hub.NewRedisRoom(rdb, cfg.RedisKeyPrefix)
		rg := hub.NewRedisGlobal(rdb, cfg.RedisKeyPrefix)
		chatHub = rr
		globalHub = rg
		linkCache = cache.NewRedis(rdb, cfg.RedisKeyPrefix+"linkpreview:")
		sessionCache = cache.NewRedis(rdb, cfg.RedisKeyPrefix+"session:")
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

	h, cleanup, err := app.New(app.Deps{
		DB:           stores,
		Storage:      fileStorage,
		LK:           lk,
		RoomHub:      chatHub,
		GlobalHub:    globalHub,
		LinkCache:    linkCache,
		SessionCache: sessionCache,
		Config: app.Config{
			DatabaseType:     cfg.DatabaseType,
			RateLimitEnabled: cfg.RateLimitEnabled,
			VAPIDPublicKey:   cfg.VAPIDPublicKey,
			VAPIDPrivateKey:  cfg.VAPIDPrivateKey,
			APNS: push.APNSConfig{
				KeyID:       cfg.APNSKeyID,
				TeamID:      cfg.APNSTeamID,
				BundleID:    cfg.APNSBundleID,
				PrivateKey:  cfg.APNSPrivateKey,
				Environment: cfg.APNSEnvironment,
			},
			PublicURL: cfg.PublicURL,
		},
	})
	if err != nil {
		slog.Error("failed to create app", "error", err)
		os.Exit(1)
	}
	defer cleanup()

	srv := &http.Server{Addr: ":" + cfg.Port, Handler: h}

	done := make(chan os.Signal, 1)
	signal.Notify(done, os.Interrupt, syscall.SIGTERM)

	go func() {
		slog.Info("server starting", "port", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			slog.Error("server failed", "error", err)
			os.Exit(1)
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
