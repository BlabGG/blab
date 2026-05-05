package store

import (
	"errors"
	"time"

	"github.com/dlett/blab/server/internal/model"
)

var ErrNotFound = errors.New("not found")
var ErrConflict = errors.New("conflict")

type RoomStore interface {
	Create(name string, roomType string, categoryID string) (*model.Room, error)
	List() ([]*model.Room, error)
	Get(id string) (*model.Room, error)
	Update(id, name, audioQuality, categoryID string) (*model.Room, error)
	Delete(id string) error
	Reorder(ids []string) error
}

type CategoryStore interface {
	Create(name string) (*model.Category, error)
	List() ([]*model.Category, error)
	Get(id string) (*model.Category, error)
	Update(id, name string) (*model.Category, error)
	Delete(id string) error
	Reorder(ids []string) error
	HasRooms(id string) (bool, error)
}

type MessageStore interface {
	Create(roomID, userID, content string) (*model.Message, error)
	List(roomID string, before string, limit int) ([]*model.Message, error)
	LatestIDs(roomIDs []string) (map[string]string, error)
	Get(id string) (*model.Message, error)
	Delete(id string) error
}

type UserStore interface {
	Create(username, passwordHash string) (*model.User, error)
	GetByUsername(username string) (*model.User, string, error) // user + passwordHash
	GetByID(id string) (*model.User, error)
	GetByIDs(ids []string) ([]*model.User, error)
	TouchLastSeen(userID string) error
	ListAll() ([]*model.User, error)
	ListPaginated(limit, offset int) ([]*model.User, int, error) // users, total, err
	SetAvatarPath(userID, avatarPath string) (previousAvatarPath string, err error)
	SetNameplate(userID, nameplate string) error
}

type SessionStore interface {
	CreateSession(userID string, token string, expiresAt time.Time) error
	GetSession(token string) (*model.User, error) // validates expiry
	DeleteSession(token string) error
}

type VolumePref struct {
	TargetUsername string
	Volume         int
}

type VolumePrefsStore interface {
	Set(userID, targetUsername string, volume int) error
	List(userID string) ([]VolumePref, error)
}

type ReadPosition struct {
	RoomID        string
	LastReadMsgID string
}

type ReadPositionStore interface {
	Set(userID, roomID, lastReadMsgID string, lastReadSeq int) error
	List(userID string) ([]ReadPosition, error)
}

type MentionStore interface {
	Create(messageID, userID, roomID string, messageSeq int) error
	CountUnreadByRoom(userID string) (map[string]int, error)
}

type ReactionStore interface {
	Toggle(messageID, userID, emoji string) (added bool, err error)
	ListForMessages(messageIDs []string) (map[string][]model.Reaction, error)
}

type ConversationStore interface {
	FindOrCreate(memberIDs []string) (roomID string, created bool, err error)
	ListForUser(userID string) ([]*model.Room, error)
	GetMembers(roomID string) ([]string, error)
	GetMembersForRooms(roomIDs []string) (map[string][]string, error)
	IsMember(roomID, userID string) (bool, error)
	AddMembers(roomID string, userIDs []string) error
}

type ServerSettingsStore interface {
	Get() (*model.ServerSettings, error)
	Update(settings *model.ServerSettings) error
	SetServerBannerPath(path string) error
	SetServerIconPath(path string) error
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
	SaveWeb(userID, endpoint, keyP256dh, keyAuth string) error
	SaveAPNS(userID, token, environment string) error
	Delete(endpoint string) error
	DeleteAPNS(token, environment string) error
	ListForUser(userID string) ([]PushSubscription, error)
	ListForUsers(userIDs []string) ([]PushSubscription, error)
}

type RoleStore interface {
	Create(name, color, icon string, position int, displaySeparately, mentionable bool, perms model.RolePermissions) (*model.Role, error)
	Get(id string) (*model.Role, error)
	List() ([]*model.Role, error)
	Update(role *model.Role) error
	Delete(id string) error
	Reorder(ids []string) error
	AddMember(roleID, userID string) error
	RemoveMember(roleID, userID string) error
	GetMembers(roleID string) ([]string, error)
	GetRolesForUser(userID string) ([]*model.UserRole, error)
	GetRolesForUsers(userIDs []string) (map[string][]*model.UserRole, error)
	UserHasPermission(userID string, permission string) (bool, error)
	GetByName(name string) (*model.Role, error)
	MemberCount(roleID string) (int, error)
}

type EmojiStore interface {
	List() ([]*model.Emoji, error)
	Create(name, imagePath string) (*model.Emoji, error)
	Get(id string) (*model.Emoji, error)
	Delete(id string) error
}
