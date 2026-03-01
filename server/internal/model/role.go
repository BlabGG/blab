package model

import "time"

type Role struct {
	ID                string          `json:"id"`
	Name              string          `json:"name"`
	Color             string          `json:"color"`
	Icon              string          `json:"icon"`
	Position          int             `json:"position"`
	DisplaySeparately bool            `json:"displaySeparately"`
	Mentionable       bool            `json:"mentionable"`
	IsSystem          bool            `json:"isSystem"`
	IsEveryone        bool            `json:"isEveryone"`
	Permissions       RolePermissions `json:"permissions"`
	CreatedAt         time.Time       `json:"createdAt"`
}

type RolePermissions struct {
	ManageChannels       bool `json:"manageChannels"`
	ManageServerSettings bool `json:"manageServerSettings"`
	ManageRoles          bool `json:"manageRoles"`
	ManageMessages       bool `json:"manageMessages"`
	ManageEmojis         bool `json:"manageEmojis"`
}

type UserRole struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Color    string `json:"color"`
	Icon     string `json:"icon"`
	Position int    `json:"position"`
}
