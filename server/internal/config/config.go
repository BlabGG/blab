package config

import (
	"bufio"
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
	loadEnvFiles(".env", "server/.env")

	origins := getEnv("CORS_ORIGINS", "http://localhost:5173")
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

func loadEnvFiles(paths ...string) {
	for _, path := range paths {
		loadEnvFile(path)
	}
}

func loadEnvFile(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) != 2 {
			continue
		}
		key := strings.TrimSpace(parts[0])
		if key == "" {
			continue
		}
		if _, exists := os.LookupEnv(key); exists {
			// Respect explicit process env vars over file values.
			continue
		}
		val := strings.TrimSpace(parts[1])
		if len(val) >= 2 {
			if (val[0] == '"' && val[len(val)-1] == '"') || (val[0] == '\'' && val[len(val)-1] == '\'') {
				val = val[1 : len(val)-1]
			}
		}
		_ = os.Setenv(key, val)
	}
}
