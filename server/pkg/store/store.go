package store

import (
	"database/sql"

	istore "github.com/dlett/blab/server/internal/store"
)

// Type aliases so external consumers can reference these types.
type (
	DB                    = istore.DB
	RoomStore             = istore.RoomStore
	UserStore             = istore.UserStore
	SessionStore          = istore.SessionStore
	MessageStore          = istore.MessageStore
	VolumePrefsStore      = istore.VolumePrefsStore
	ReadPositionStore     = istore.ReadPositionStore
	MentionStore          = istore.MentionStore
	ReactionStore         = istore.ReactionStore
	ConversationStore     = istore.ConversationStore
	ServerSettingsStore   = istore.ServerSettingsStore
	PushSubscriptionStore = istore.PushSubscriptionStore
	RoleStore             = istore.RoleStore
	CategoryStore         = istore.CategoryStore
	CachedSessionStore    = istore.CachedSessionStore
	EmojiStore            = istore.EmojiStore
)

func NewMySQLDB(db *sql.DB, serverID int64) *DB { return istore.NewMySQLDB(db, serverID) }

func NewRoomStore(d *DB) RoomStore { return istore.NewRoomStore(d) }
func NewMessageStore(d *DB, resolveURL ...func(string) string) MessageStore {
	return istore.NewMessageStore(d, resolveURL...)
}
func NewVolumePrefsStore(d *DB) VolumePrefsStore   { return istore.NewVolumePrefsStore(d) }
func NewReadPositionStore(d *DB) ReadPositionStore { return istore.NewReadPositionStore(d) }
func NewMentionStore(d *DB) MentionStore           { return istore.NewMentionStore(d) }
func NewReactionStore(d *DB) ReactionStore         { return istore.NewReactionStore(d) }
func NewConversationStore(d *DB) ConversationStore { return istore.NewConversationStore(d) }
func NewServerSettingsStore(d *DB, resolveURL ...func(string) string) ServerSettingsStore {
	return istore.NewServerSettingsStore(d, resolveURL...)
}
func NewPushSubscriptionStore(d *DB) PushSubscriptionStore {
	return istore.NewPushSubscriptionStore(d)
}
func NewRoleStore(d *DB) RoleStore         { return istore.NewRoleStore(d) }
func NewCategoryStore(d *DB) CategoryStore { return istore.NewCategoryStore(d) }
func NewEmojiStore(d *DB, resolveURL func(string) string) EmojiStore {
	return istore.NewEmojiStore(d, resolveURL)
}

// UserStoreBundle groups the UserStore, SessionStore, and session cleanup
// function together since they are all backed by the same internal type.
type UserStoreBundle struct {
	User                  UserStore
	Session               SessionStore
	DeleteExpiredSessions func() (int64, error)
	// ResolveURL is the URL resolver for the store (same as storage.URL).
	ResolveURL func(string) string
}

// NewUserStore creates a user store and returns it bundled with the SessionStore
// and DeleteExpiredSessions implementations that share the same backing store.
func NewUserStore(d *DB, resolveURL func(string) string) UserStoreBundle {
	u := istore.NewUserStore(d, resolveURL)
	return UserStoreBundle{
		User:                  u,
		Session:               u,
		DeleteExpiredSessions: u.DeleteExpiredSessions,
		ResolveURL:            resolveURL,
	}
}
