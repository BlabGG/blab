package storage

import "testing"

func TestCacheControlForKeyUsesImmutableForFingerprintUploads(t *testing.T) {
	tests := []string{
		"avatars/user_1/1712345678901234567/128.jpg",
		"/avatars/user_1/0123456789abcdef0123456789abcdef/128.png",
		"emojis/wave_1712345678901234567/64.png",
		"server-banners/server_1712345678901234567/640.jpg",
		"server-icons/server-1712345678901234567/original.svg",
	}

	for _, key := range tests {
		if got := CacheControlForKey(key); got != CacheControlImmutableMedia {
			t.Fatalf("CacheControlForKey(%q) = %q, want %q", key, got, CacheControlImmutableMedia)
		}
	}
}

func TestCacheControlForKeyKeepsMutablePolicyForLegacyPaths(t *testing.T) {
	tests := []string{
		"avatars/user_1.png",
		"avatars/user_1/128.jpg",
		"emojis/wave/64.png",
		"server-banners/server-preview/640.jpg",
		"nameplates/volcanic-rift.svg",
	}

	for _, key := range tests {
		if got := CacheControlForKey(key); got != CacheControlMutableMedia {
			t.Fatalf("CacheControlForKey(%q) = %q, want %q", key, got, CacheControlMutableMedia)
		}
	}
}
