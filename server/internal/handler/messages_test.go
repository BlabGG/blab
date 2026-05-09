package handler

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/dlett/blab/server/internal/hub"
	authmw "github.com/dlett/blab/server/internal/middleware"
	"github.com/dlett/blab/server/internal/model"
)

type deleteMessageStore struct {
	msg       *model.Message
	deletedID string
}

func (s *deleteMessageStore) Create(context.Context, string, string, string) (*model.Message, error) {
	return nil, nil
}

func (s *deleteMessageStore) CreateWithAttachments(context.Context, string, string, string, []model.MessageAttachmentInput) (*model.Message, error) {
	return nil, nil
}

func (s *deleteMessageStore) List(context.Context, string, string, int) ([]*model.Message, error) {
	return nil, nil
}

func (s *deleteMessageStore) LatestIDs(context.Context, []string) (map[string]string, error) {
	return nil, nil
}

func (s *deleteMessageStore) Get(context.Context, string) (*model.Message, error) {
	return s.msg, nil
}

func (s *deleteMessageStore) Delete(_ context.Context, id string) error {
	s.deletedID = id
	return nil
}

type deleteRecordingStorage struct {
	keys []string
}

func (s *deleteRecordingStorage) Save(context.Context, string, []byte, string) error {
	return nil
}

func (s *deleteRecordingStorage) Delete(_ context.Context, key string) error {
	s.keys = append(s.keys, key)
	return nil
}

func (s *deleteRecordingStorage) URL(key string) string {
	return "/files/" + key
}

func TestDeleteMessageDeletesAttachmentsFromStorage(t *testing.T) {
	msgStore := &deleteMessageStore{
		msg: &model.Message{
			ID:        "msg_1",
			RoomID:    "room_1",
			UserID:    "user_1",
			Username:  "dana",
			Content:   "with files",
			CreatedAt: time.Now(),
			Attachments: []model.MessageAttachment{
				{ID: "att_1", StorageKey: "message-attachments/room_1/user_1/123/0-photo.png"},
				{ID: "att_2", StorageKey: "message-attachments/room_1/user_1/123/1-report.pdf"},
				{ID: "att_3"},
			},
		},
	}
	fileStorage := &deleteRecordingStorage{}
	h := &MessageHandler{
		messages:  msgStore,
		storage:   fileStorage,
		hub:       hub.New(),
		globalHub: hub.NewGlobal(),
	}

	req := httptest.NewRequest(http.MethodDelete, "/api/rooms/room_1/messages/msg_1", nil)
	routeCtx := chi.NewRouteContext()
	routeCtx.URLParams.Add("roomID", "room_1")
	routeCtx.URLParams.Add("messageID", "msg_1")
	ctx := context.WithValue(req.Context(), chi.RouteCtxKey, routeCtx)
	ctx = authmw.WithUser(ctx, &model.User{ID: "user_1", Username: "dana"})
	req = req.WithContext(ctx)
	rec := httptest.NewRecorder()

	h.DeleteMessage(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("status = %d, want %d; body %q", rec.Code, http.StatusNoContent, rec.Body.String())
	}
	if msgStore.deletedID != "msg_1" {
		t.Fatalf("deleted message id = %q, want msg_1", msgStore.deletedID)
	}
	wantKeys := []string{
		"message-attachments/room_1/user_1/123/0-photo.png",
		"message-attachments/room_1/user_1/123/1-report.pdf",
	}
	if len(fileStorage.keys) != len(wantKeys) {
		t.Fatalf("deleted storage keys = %#v, want %#v", fileStorage.keys, wantKeys)
	}
	for i, want := range wantKeys {
		if fileStorage.keys[i] != want {
			t.Fatalf("deleted storage keys = %#v, want %#v", fileStorage.keys, wantKeys)
		}
	}
}

func TestDetectAttachmentContentTypePrefersActualImageBytes(t *testing.T) {
	pngBytes := []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n', 0, 0, 0, 0}

	got := detectAttachmentContentType(pngBytes, "image/heic", "photo.heic")
	if got != "image/png" {
		t.Fatalf("content type = %q, want image/png", got)
	}
}

func TestDetectAttachmentContentTypeDetectsHEICBrand(t *testing.T) {
	heicBytes := []byte{0, 0, 0, 24, 'f', 't', 'y', 'p', 'h', 'e', 'i', 'c', 0, 0, 0, 0}

	got := detectAttachmentContentType(heicBytes, "", "photo")
	if got != "image/heic" {
		t.Fatalf("content type = %q, want image/heic", got)
	}
}
