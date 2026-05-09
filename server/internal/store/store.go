package store

import (
	"context"
	"errors"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

var ErrNotFound = errors.New("not found")
var ErrConflict = errors.New("conflict")

type RoomStore interface {
	Create(ctx context.Context, name string, roomType string, categoryID string) (*model.Room, error)
	List(ctx context.Context) ([]*model.Room, error)
	Get(ctx context.Context, id string) (*model.Room, error)
	Update(ctx context.Context, id, name, audioQuality, categoryID string) (*model.Room, error)
	Delete(ctx context.Context, id string) error
	Reorder(ctx context.Context, ids []string) error
}

type CategoryStore interface {
	Create(ctx context.Context, name string) (*model.Category, error)
	List(ctx context.Context) ([]*model.Category, error)
	Get(ctx context.Context, id string) (*model.Category, error)
	Update(ctx context.Context, id, name string) (*model.Category, error)
	Delete(ctx context.Context, id string) error
	Reorder(ctx context.Context, ids []string) error
	HasRooms(ctx context.Context, id string) (bool, error)
}

type MessageStore interface {
	Create(ctx context.Context, roomID, userID, content string) (*model.Message, error)
	CreateWithAttachments(ctx context.Context, roomID, userID, content string, attachments []model.MessageAttachmentInput) (*model.Message, error)
	List(ctx context.Context, roomID string, before string, limit int) ([]*model.Message, error)
	LatestIDs(ctx context.Context, roomIDs []string) (map[string]string, error)
	Get(ctx context.Context, id string) (*model.Message, error)
	Delete(ctx context.Context, id string) error
}

type UserStore interface {
	Create(ctx context.Context, username, passwordHash string) (*model.User, error)
	GetByUsername(ctx context.Context, username string) (*model.User, string, error) // user + passwordHash
	GetByID(ctx context.Context, id string) (*model.User, error)
	GetByIDs(ctx context.Context, ids []string) ([]*model.User, error)
	TouchLastSeen(ctx context.Context, userID string) error
	ListAll(ctx context.Context) ([]*model.User, error)
	ListPaginated(ctx context.Context, limit, offset int) ([]*model.User, int, error) // users, total, err
	SetAvatarPath(ctx context.Context, userID, avatarPath string) (previousAvatarPath string, err error)
	SetNameplate(ctx context.Context, userID, nameplate string) error
}

type SessionStore interface {
	CreateSession(ctx context.Context, userID string, token string, expiresAt time.Time) error
	GetSession(ctx context.Context, token string) (*model.User, error) // validates expiry
	DeleteSession(ctx context.Context, token string) error
}

type VolumePref struct {
	TargetUsername string
	Volume         int
}

type VolumePrefsStore interface {
	Set(ctx context.Context, userID, targetUsername string, volume int) error
	List(ctx context.Context, userID string) ([]VolumePref, error)
}

type ReadPosition struct {
	RoomID        string
	LastReadMsgID string
}

type ReadPositionStore interface {
	Set(ctx context.Context, userID, roomID, lastReadMsgID string, lastReadSeq int) error
	List(ctx context.Context, userID string) ([]ReadPosition, error)
}

type MentionStore interface {
	Create(ctx context.Context, messageID, userID, roomID string, messageSeq int) error
	CountUnreadByRoom(ctx context.Context, userID string) (map[string]int, error)
}

type ReactionStore interface {
	Toggle(ctx context.Context, messageID, userID, emoji string) (added bool, err error)
	ListForMessages(ctx context.Context, messageIDs []string) (map[string][]model.Reaction, error)
}

type ConversationStore interface {
	FindOrCreate(ctx context.Context, memberIDs []string) (roomID string, created bool, err error)
	ListForUser(ctx context.Context, userID string) ([]*model.Room, error)
	GetMembers(ctx context.Context, roomID string) ([]string, error)
	GetMembersForRooms(ctx context.Context, roomIDs []string) (map[string][]string, error)
	IsMember(ctx context.Context, roomID, userID string) (bool, error)
	AddMembers(ctx context.Context, roomID string, userIDs []string) error
}

type ServerSettingsStore interface {
	Get(ctx context.Context) (*model.ServerSettings, error)
	Update(ctx context.Context, settings *model.ServerSettings) error
	SetServerBannerPath(ctx context.Context, path string) error
	SetServerIconPath(ctx context.Context, path string) error
}

type PushSubscription struct {
	ID              int64
	UserID          string
	Endpoint        string
	KeyP256dh       string
	KeyAuth         string
	Platform        string
	DeviceToken     string
	APNSEnvironment string
}

type PushSubscriptionStore interface {
	SaveWeb(ctx context.Context, userID, endpoint, keyP256dh, keyAuth string) error
	SaveAPNS(ctx context.Context, userID, token, environment string) error
	Delete(ctx context.Context, endpoint string) error
	DeleteAPNS(ctx context.Context, token, environment string) error
	ListForUser(ctx context.Context, userID string) ([]PushSubscription, error)
	ListForUsers(ctx context.Context, userIDs []string) ([]PushSubscription, error)
}

type RoleStore interface {
	Create(ctx context.Context, name, color, icon string, position int, displaySeparately, mentionable bool, perms model.RolePermissions) (*model.Role, error)
	Get(ctx context.Context, id string) (*model.Role, error)
	List(ctx context.Context) ([]*model.Role, error)
	Update(ctx context.Context, role *model.Role) error
	Delete(ctx context.Context, id string) error
	Reorder(ctx context.Context, ids []string) error
	AddMember(ctx context.Context, roleID, userID string) error
	RemoveMember(ctx context.Context, roleID, userID string) error
	GetMembers(ctx context.Context, roleID string) ([]string, error)
	GetRolesForUser(ctx context.Context, userID string) ([]*model.UserRole, error)
	GetRolesForUsers(ctx context.Context, userIDs []string) (map[string][]*model.UserRole, error)
	UserHasPermission(ctx context.Context, userID string, permission string) (bool, error)
	GetByName(ctx context.Context, name string) (*model.Role, error)
	MemberCount(ctx context.Context, roleID string) (int, error)
}

type EmojiStore interface {
	List(ctx context.Context) ([]*model.Emoji, error)
	Create(ctx context.Context, name, imagePath string) (*model.Emoji, error)
	Get(ctx context.Context, id string) (*model.Emoji, error)
	Delete(ctx context.Context, id string) error
}
