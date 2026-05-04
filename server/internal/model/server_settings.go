package model

type ServerSettings struct {
	ServerName       string `json:"serverName"`
	SystemChannelID  string `json:"systemChannelId"`
	ServerBannerURL  string `json:"serverBannerUrl,omitempty"`
	ServerBannerPath string `json:"-"`
}
