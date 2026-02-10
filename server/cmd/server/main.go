package main

import (
	"database/sql"
	"embed"
	"log"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/database/sqlite3"
	"github.com/golang-migrate/migrate/v4/source/iofs"
	_ "github.com/mattn/go-sqlite3"

	"banter/server/internal/config"
	"banter/server/internal/handler"
	"banter/server/internal/store"
	"banter/server/pkg/lkservice"
)

//go:embed migrations
var migrationsFS embed.FS

func main() {
	cfg := config.Load()

	db, err := sql.Open("sqlite3", cfg.DatabasePath+"?_journal_mode=WAL&_busy_timeout=5000")
	if err != nil {
		log.Fatalf("open database: %v", err)
	}
	defer db.Close()

	if err := runMigrations(db); err != nil {
		log.Fatalf("run migrations: %v", err)
	}

	lk := lkservice.New(cfg.LiveKitHost, cfg.LiveKitAPIKey, cfg.LiveKitSecret, cfg.LiveKitWSURL)
	roomStore := store.NewSQLiteRoomStore(db)

	roomHandler := handler.NewRoomHandler(roomStore, lk)
	tokenHandler := handler.NewTokenHandler(lk)

	r := chi.NewRouter()

	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{"*"},
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Content-Type"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Get("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok"}`))
	})

	r.Route("/api/rooms", func(r chi.Router) {
		r.Get("/", roomHandler.List)
		r.Post("/", roomHandler.Create)
		r.Get("/{roomID}", roomHandler.Get)
		r.Delete("/{roomID}", roomHandler.Delete)
		r.Get("/{roomID}/participants", roomHandler.ListParticipants)
	})

	r.Post("/api/token", tokenHandler.Create)

	log.Printf("Banter server starting on :%s", cfg.Port)
	if err := http.ListenAndServe(":"+cfg.Port, r); err != nil {
		log.Fatal(err)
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
