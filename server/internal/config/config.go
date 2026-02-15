package config

import (
	"os"
	"strings"
)

type Config struct {
	Port            string
	LiveKitHost     string
	LiveKitAPIKey   string
	LiveKitSecret   string
	LiveKitWSURL    string
	DatabasePath    string
	VAPIDPublicKey  string
	VAPIDPrivateKey string
	CORSOrigins     []string
}

func Load() *Config {
	origins := getEnv("CORS_ORIGINS", "https://chat.dlett.io,http://localhost:5173")
	var corsOrigins []string
	for _, o := range strings.Split(origins, ",") {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			corsOrigins = append(corsOrigins, trimmed)
		}
	}

	return &Config{
		Port:            getEnv("PORT", "8081"),
		LiveKitHost:     getEnv("LIVEKIT_HOST", "http://localhost:7880"),
		LiveKitAPIKey:   getEnv("LIVEKIT_API_KEY", "devkey"),
		LiveKitSecret:   getEnv("LIVEKIT_API_SECRET", "secret"),
		LiveKitWSURL:    getEnv("LIVEKIT_WS_URL", "ws://localhost:7880"),
		DatabasePath:    getEnv("DATABASE_PATH", "banter.db"),
		VAPIDPublicKey:  getEnv("VAPID_PUBLIC_KEY", ""),
		VAPIDPrivateKey: getEnv("VAPID_PRIVATE_KEY", ""),
		CORSOrigins:     corsOrigins,
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
