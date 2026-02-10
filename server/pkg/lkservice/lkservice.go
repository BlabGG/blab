package lkservice

import (
	"context"
	"time"

	"github.com/livekit/protocol/auth"
	"github.com/livekit/protocol/livekit"
	lksdk "github.com/livekit/server-sdk-go/v2"
)

type Service struct {
	apiKey    string
	apiSecret string
	wsURL     string
	roomClient *lksdk.RoomServiceClient
}

func New(host, apiKey, apiSecret, wsURL string) *Service {
	roomClient := lksdk.NewRoomServiceClient(host, apiKey, apiSecret)
	return &Service{
		apiKey:     apiKey,
		apiSecret:  apiSecret,
		wsURL:      wsURL,
		roomClient: roomClient,
	}
}

func (s *Service) WSURL() string {
	return s.wsURL
}

func (s *Service) CreateToken(roomName, identity string) (string, error) {
	at := auth.NewAccessToken(s.apiKey, s.apiSecret)
	grant := &auth.VideoGrant{
		RoomJoin: true,
		Room:     roomName,
	}
	at.SetVideoGrant(grant).
		SetIdentity(identity).
		SetValidFor(24 * time.Hour)

	return at.ToJWT()
}

func (s *Service) CreateRoom(ctx context.Context, name string) (*livekit.Room, error) {
	return s.roomClient.CreateRoom(ctx, &livekit.CreateRoomRequest{
		Name: name,
	})
}

func (s *Service) DeleteRoom(ctx context.Context, name string) error {
	_, err := s.roomClient.DeleteRoom(ctx, &livekit.DeleteRoomRequest{
		Room: name,
	})
	return err
}

func (s *Service) ListParticipants(ctx context.Context, roomName string) ([]*livekit.ParticipantInfo, error) {
	res, err := s.roomClient.ListParticipants(ctx, &livekit.ListParticipantsRequest{
		Room: roomName,
	})
	if err != nil {
		return nil, err
	}
	return res.Participants, nil
}
