package model

import "time"

type Emoji struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	ImageURL  string    `json:"imageUrl"`
	ImagePath string    `json:"-"`
	CreatedAt time.Time `json:"createdAt"`
}
