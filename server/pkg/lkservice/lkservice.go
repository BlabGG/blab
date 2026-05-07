package lkservice

import (
	"context"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"

	"github.com/dlett/blab/server/pkg/observability"
)

type Service struct {
	apiKey     string
	apiSecret  string
	wsURL      string
	roomPrefix string
	roomClient *lksdk.RoomServiceClient
}

func New(host, apiKey, apiSecret, wsURL, roomPrefix string) *Service {
	roomClient := lksdk.NewRoomServiceClient(host, apiKey, apiSecret)
	return &Service{
		apiKey:     apiKey,
		apiSecret:  apiSecret,
		wsURL:      wsURL,
		roomPrefix: roomPrefix,
		roomClient: roomClient,
	}
}

func (s *Service) WSURL() string {
	return s.wsURL
}

func (s *Service) CreateToken(roomName, identity string) (string, error) {
	at := auth.NewAccessToken(s.apiKey, s.apiSecret)
	canUpdateOwnMetadata := true
	grant := &auth.VideoGrant{
		RoomJoin:             true,
		Room:                 s.roomPrefix + roomName,
		CanUpdateOwnMetadata: &canUpdateOwnMetadata,
	}
	at.SetVideoGrant(grant).
		SetIdentity(identity).
		SetValidFor(24 * time.Hour)

	return at.ToJWT()
}

func (s *Service) CreateRoom(ctx context.Context, name string) (*livekit.Room, error) {
	var room *livekit.Room
	err := observability.WithSpan(ctx, "livekit.room.create", "create LiveKit room", func(ctx context.Context) error {
		var err error
		room, err = s.roomClient.CreateRoom(ctx, &livekit.CreateRoomRequest{
			Name: s.roomPrefix + name,
		})
		return err
	})
	return room, err
}

func (s *Service) DeleteRoom(ctx context.Context, name string) error {
	return observability.WithSpan(ctx, "livekit.room.delete", "delete LiveKit room", func(ctx context.Context) error {
		_, err := s.roomClient.DeleteRoom(ctx, &livekit.DeleteRoomRequest{
			Room: s.roomPrefix + name,
		})
		return err
	})
}

func (s *Service) ListParticipants(ctx context.Context, roomName string) ([]*livekit.ParticipantInfo, error) {
	var participants []*livekit.ParticipantInfo
	err := observability.WithSpan(ctx, "livekit.room.list_participants", "list LiveKit participants", func(ctx context.Context) error {
		res, err := s.roomClient.ListParticipants(ctx, &livekit.ListParticipantsRequest{
			Room: s.roomPrefix + roomName,
		})
		if err != nil {
			return err
		}
		participants = res.Participants
		return nil
	})
	return participants, err
}
