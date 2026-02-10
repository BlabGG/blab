package main

import (
	"log"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"harmony/server/internal/config"
	"harmony/server/internal/handler"
	"harmony/server/internal/store"
	"harmony/server/pkg/lkservice"
)

func main() {
	cfg := config.Load()

	lk := lkservice.New(cfg.LiveKitHost, cfg.LiveKitAPIKey, cfg.LiveKitSecret, cfg.LiveKitWSURL)
	roomStore := store.NewRoomStore()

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

	log.Printf("Harmony server starting on :%s", cfg.Port)
	if err := http.ListenAndServe(":"+cfg.Port, r); err != nil {
		log.Fatal(err)
	}
}
