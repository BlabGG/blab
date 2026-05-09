package storage

import (
	"path"
	"strings"
)

const (
	CacheControlImmutableMedia = "public, max-age=31536000, immutable"
	CacheControlMutableMedia   = "public, max-age=3600"
)

// CacheControlForKey returns the public cache policy for uploaded media keys.
func CacheControlForKey(key string) string {
	if isImmutableMediaKey(key) {
		return CacheControlImmutableMedia
	}
	return CacheControlMutableMedia
}

func isImmutableMediaKey(key string) bool {
	key = cleanCacheKey(key)
	if key == "" {
		return false
	}
	parts := strings.Split(key, "/")
	if len(parts) < 3 {
		return false
	}

	switch parts[0] {
	case "avatars":
		return len(parts) >= 4 && hasFingerprintSegment(parts[2])
	case "message-attachments":
		return len(parts) >= 5 && hasFingerprintSegment(parts[3])
	case "emojis", "server-banners", "server-icons":
		return hasFingerprintSegment(parts[1])
	default:
		return false
	}
}

func cleanCacheKey(key string) string {
	key = strings.TrimSpace(strings.TrimLeft(key, "/"))
	if key == "" || strings.Contains(key, "\x00") {
		return ""
	}
	cleaned := strings.TrimLeft(path.Clean("/"+key), "/")
	if cleaned == "." {
		return ""
	}
	return cleaned
}

func hasFingerprintSegment(segment string) bool {
	if isLongDecimal(segment) {
		return true
	}
	for _, sep := range []string{"_", "-"} {
		if i := strings.LastIndex(segment, sep); i >= 0 && isLongDecimal(segment[i+1:]) {
			return true
		}
	}
	return isHexDigest(strings.ReplaceAll(segment, "-", ""))
}

func isLongDecimal(value string) bool {
	if len(value) < 12 {
		return false
	}
	for _, r := range value {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func isHexDigest(value string) bool {
	if len(value) < 16 {
		return false
	}
	for _, r := range value {
		if (r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F') {
			continue
		}
		return false
	}
	return true
}
