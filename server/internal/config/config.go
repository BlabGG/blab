package config

import (
	"bufio"
	"os"
	"strconv"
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
	APNSKeyID       string
	APNSTeamID      string
	APNSBundleID    string
	APNSPrivateKey  string
	APNSEnvironment string
	PublicURL       string

	DatabaseType  string // "sqlite" (default) or "mysql"
	MySQLHost     string
	MySQLPort     string
	MySQLUser     string
	MySQLPassword string
	MySQLDatabase string

	PubSubType     string // "memory" (default) or "redis"
	RedisURL       string // e.g. "redis://localhost:6379"
	RedisKeyPrefix string // prefix for all Redis keys, default "blab:"

	LogLevel         string // "debug", "info", "warn", "error"
	RateLimitEnabled bool

	SentryDSN                     string
	SentryEnvironment             string
	SentryRelease                 string
	SentryServerName              string
	SentryDebug                   bool
	SentryEnableLogs              bool
	SentryEnableTracing           bool
	SentryTracesSampleRate        float64
	SentryEnableMetrics           bool
	SentrySendDefaultPII          bool
	SentryTracePropagationTargets []string

	StorageType string // "local" (default) or "s3"
	S3Bucket    string
	S3Region    string
	S3AccessKey string
	S3SecretKey string
	S3Endpoint  string // optional, for S3-compatible services (MinIO, R2, etc.)
	S3CDNUrl    string // optional, custom base URL for public access
	S3KeyPrefix string // optional, prefix for all S3 object keys

	LiveKitRoomPrefix string // optional, prefix for LiveKit room names

	ServerID int64 // server_id for shared-database multi-tenancy, default 1
}

func Load() *Config {
	loadEnvFiles(".env", "server/.env")

	return &Config{
		Port:            getEnv("PORT", "8081"),
		LiveKitHost:     getEnv("LIVEKIT_HOST", "http://localhost:7880"),
		LiveKitAPIKey:   getEnv("LIVEKIT_API_KEY", ""),
		LiveKitSecret:   getEnv("LIVEKIT_API_SECRET", ""),
		LiveKitWSURL:    getEnv("LIVEKIT_WS_URL", "ws://localhost:7880"),
		DatabasePath:    getEnv("DATABASE_PATH", "blab.db"),
		VAPIDPublicKey:  getEnv("VAPID_PUBLIC_KEY", ""),
		VAPIDPrivateKey: getEnv("VAPID_PRIVATE_KEY", ""),
		APNSKeyID:       getEnv("APNS_KEY_ID", ""),
		APNSTeamID:      getEnv("APNS_TEAM_ID", ""),
		APNSBundleID:    getEnv("APNS_BUNDLE_ID", ""),
		APNSPrivateKey:  getEnv("APNS_PRIVATE_KEY", ""),
		APNSEnvironment: getEnv("APNS_ENVIRONMENT", "production"),
		PublicURL:       getEnv("PUBLIC_URL", ""),

		DatabaseType:  getEnv("DATABASE_TYPE", "sqlite"),
		MySQLHost:     getEnv("MYSQL_HOST", "localhost"),
		MySQLPort:     getEnv("MYSQL_PORT", "3306"),
		MySQLUser:     getEnv("MYSQL_USER", ""),
		MySQLPassword: getEnv("MYSQL_PASSWORD", ""),
		MySQLDatabase: getEnv("MYSQL_DATABASE", "blab"),

		LogLevel:         getEnv("LOG_LEVEL", "info"),
		RateLimitEnabled: getEnv("RATE_LIMIT", "true") == "true",

		SentryDSN:                     firstEnv("SENTRY_SERVER_DSN", "SENTRY_DSN"),
		SentryEnvironment:             getEnv("SENTRY_ENVIRONMENT", "development"),
		SentryRelease:                 getEnv("SENTRY_RELEASE", ""),
		SentryServerName:              getEnv("SENTRY_SERVER_NAME", ""),
		SentryDebug:                   getEnvBool("SENTRY_DEBUG", false),
		SentryEnableLogs:              getEnvBool("SENTRY_LOGS_ENABLED", true),
		SentryEnableTracing:           getEnvBool("SENTRY_TRACING_ENABLED", true),
		SentryTracesSampleRate:        getEnvFloat("SENTRY_TRACES_SAMPLE_RATE", 0.2),
		SentryEnableMetrics:           getEnvBool("SENTRY_METRICS_ENABLED", true),
		SentrySendDefaultPII:          getEnvBool("SENTRY_SEND_DEFAULT_PII", false),
		SentryTracePropagationTargets: splitCSV(getEnv("SENTRY_TRACE_TARGETS", "")),

		PubSubType:     getEnv("PUBSUB_TYPE", "memory"),
		RedisURL:       getEnv("REDIS_URL", ""),
		RedisKeyPrefix: getEnv("REDIS_KEY_PREFIX", "blab:"),

		StorageType: getEnv("STORAGE_TYPE", "local"),
		S3Bucket:    getEnv("S3_BUCKET", ""),
		S3Region:    getEnv("S3_REGION", ""),
		S3AccessKey: getEnv("S3_ACCESS_KEY", ""),
		S3SecretKey: getEnv("S3_SECRET_KEY", ""),
		S3Endpoint:  getEnv("S3_ENDPOINT", ""),
		S3CDNUrl:    getEnv("S3_CDN_URL", ""),
		S3KeyPrefix: getEnv("S3_KEY_PREFIX", ""),

		LiveKitRoomPrefix: getEnv("LIVEKIT_ROOM_PREFIX", ""),

		ServerID: getEnvInt64("SERVER_ID", 1),
	}
}

func getEnvInt64(key string, fallback int64) int64 {
	if v := os.Getenv(key); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			return n
		}
	}
	return fallback
}

func getEnvBool(key string, fallback bool) bool {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		switch strings.ToLower(v) {
		case "1", "true", "yes", "on":
			return true
		case "0", "false", "no", "off":
			return false
		}
	}
	return fallback
}

func getEnvFloat(key string, fallback float64) float64 {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		if n, err := strconv.ParseFloat(v, 64); err == nil {
			if n < 0 {
				return 0
			}
			if n > 1 {
				return 1
			}
			return n
		}
	}
	return fallback
}

func firstEnv(keys ...string) string {
	for _, key := range keys {
		if v := strings.TrimSpace(os.Getenv(key)); v != "" {
			return v
		}
	}
	return ""
}

func splitCSV(value string) []string {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	parts := strings.Split(value, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if v := strings.TrimSpace(part); v != "" {
			out = append(out, v)
		}
	}
	return out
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
