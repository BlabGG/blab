package lkservice

import (
	"context"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"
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
	return s.roomClient.CreateRoom(ctx, &livekit.CreateRoomRequest{
		Name: s.roomPrefix + name,
	})
}

func (s *Service) DeleteRoom(ctx context.Context, name string) error {
	_, err := s.roomClient.DeleteRoom(ctx, &livekit.DeleteRoomRequest{
		Room: s.roomPrefix + name,
	})
	return err
}

func (s *Service) ListParticipants(ctx context.Context, roomName string) ([]*livekit.ParticipantInfo, error) {
	res, err := s.roomClient.ListParticipants(ctx, &livekit.ListParticipantsRequest{
		Room: s.roomPrefix + roomName,
	})
	if err != nil {
		return nil, err
	}
	return res.Participants, nil
}
