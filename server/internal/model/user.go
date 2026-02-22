package model

import "time"

type User struct {
	ID         string      `json:"id"`
	Username   string      `json:"username"`
	CreatedAt  time.Time   `json:"createdAt"`
	LastSeenAt *time.Time  `json:"lastSeenAt,omitempty"`
	AvatarURL  string      `json:"avatarUrl,omitempty"`
	Nameplate  string      `json:"nameplate,omitempty"`
	Roles      []*UserRole `json:"roles,omitempty"`
}
