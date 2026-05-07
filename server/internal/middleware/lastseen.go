package middleware

import (
	"context"
	"sync"
	"time"

	"github.com/dlett/blab/server/internal/store"
)

// LastSeenDebouncer wraps a UserStore and ensures TouchLastSeen is called
// at most once per user per interval, reducing DB write pressure.
type LastSeenDebouncer struct {
	users    store.UserStore
	interval time.Duration
	mu       sync.Mutex
	seen     map[string]time.Time
}

func NewLastSeenDebouncer(users store.UserStore, interval time.Duration) *LastSeenDebouncer {
	return &LastSeenDebouncer{
		users:    users,
		interval: interval,
		seen:     make(map[string]time.Time),
	}
}

// Touch updates the user's last_seen_at only if it hasn't been updated
// within the debounce interval.
func (d *LastSeenDebouncer) Touch(userID string) {
	now := time.Now()

	d.mu.Lock()
	last, ok := d.seen[userID]
	if ok && now.Sub(last) < d.interval {
		d.mu.Unlock()
		return
	}
	d.seen[userID] = now
	d.mu.Unlock()

	d.users.TouchLastSeen(context.Background(), userID)
}
