package model

type ServerSettings struct {
	ServerName       string `json:"serverName"`
	SystemChannelID  string `json:"systemChannelId"`
	ServerBannerURL  string `json:"serverBannerUrl,omitempty"`
	ServerIconURL    string `json:"serverIconUrl,omitempty"`
	ServerBannerPath string `json:"-"`
	ServerIconPath   string `json:"-"`
}
