package model

import "time"

type Reaction struct {
	Emoji   string   `json:"emoji"`
	Count   int      `json:"count"`
	UserIDs []string `json:"userIds"`
}

type MessageAttachment struct {
	ID          string    `json:"id"`
	MessageID   string    `json:"messageId"`
	FileName    string    `json:"fileName"`
	ContentType string    `json:"contentType"`
	SizeBytes   int64     `json:"sizeBytes"`
	Kind        string    `json:"kind"`
	URL         string    `json:"url"`
	StorageKey  string    `json:"-"`
	CreatedAt   time.Time `json:"createdAt"`
}

type MessageAttachmentInput struct {
	FileName    string
	ContentType string
	SizeBytes   int64
	Kind        string
	StorageKey  string
}

type Message struct {
	ID          string              `json:"id"`
	RoomID      string              `json:"roomId"`
	UserID      string              `json:"userId"`
	Username    string              `json:"username"`
	Content     string              `json:"content"`
	CreatedAt   time.Time           `json:"createdAt"`
	Mentions    []string            `json:"mentions,omitempty"`
	Reactions   []Reaction          `json:"reactions,omitempty"`
	Attachments []MessageAttachment `json:"attachments,omitempty"`
}
