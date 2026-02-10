package store

import (
	"errors"

	"banter/server/internal/model"
)

var ErrNotFound = errors.New("not found")

type RoomStore interface {
	Create(name string) (*model.Room, error)
	List() ([]*model.Room, error)
	Get(id string) (*model.Room, error)
	Delete(id string) error
}
