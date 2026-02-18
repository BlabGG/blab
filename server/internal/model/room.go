package model

import "time"

type Room struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Type         string    `json:"type"`
	Position     int       `json:"position"`
	AudioQuality string    `json:"audioQuality"`
	CategoryID   string    `json:"categoryId"`
	CreatedAt    time.Time `json:"createdAt"`
}
