package config

import "os"

type Config struct {
	Port            string
	LiveKitHost     string
	LiveKitAPIKey   string
	LiveKitSecret   string
	LiveKitWSURL    string
	DatabasePath    string
}

func Load() *Config {
	return &Config{
		Port:          getEnv("PORT", "8081"),
		LiveKitHost:   getEnv("LIVEKIT_HOST", "http://localhost:7880"),
		LiveKitAPIKey: getEnv("LIVEKIT_API_KEY", "devkey"),
		LiveKitSecret: getEnv("LIVEKIT_API_SECRET", "secret"),
		LiveKitWSURL:  getEnv("LIVEKIT_WS_URL", "ws://localhost:7880"),
		DatabasePath:  getEnv("DATABASE_PATH", "banter.db"),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
