package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"golang.org/x/net/html"

	"github.com/dlett/blab/server/internal/cache"
	"github.com/dlett/blab/server/pkg/observability"
)

type LinkPreviewHandler struct {
	cache cache.Cache
}

type linkPreviewData struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Image       string `json:"image"`
}

func NewLinkPreviewHandler(c cache.Cache) *LinkPreviewHandler {
	return &LinkPreviewHandler{cache: c}
}

func (h *LinkPreviewHandler) GetPreview(w http.ResponseWriter, r *http.Request) {
	rawURL := r.URL.Query().Get("url")
	if rawURL == "" {
		writeError(w, http.StatusBadRequest, "url parameter is required")
		return
	}

	parsed, err := url.Parse(rawURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		writeError(w, http.StatusBadRequest, "invalid url: must be http or https")
		return
	}

	// Check cache
	if data, ok := h.cache.Get(r.Context(), rawURL); ok {
		w.Header().Set("Content-Type", "application/json")
		w.Write(data)
		return
	}

	// SSRF protection: resolve DNS and reject private IPs
	host := parsed.Hostname()
	if err := validateHost(host); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	data, err := fetchOGData(r.Context(), rawURL)
	if err != nil {
		writeError(w, http.StatusBadGateway, "failed to fetch preview")
		return
	}

	// Cache the result
	if encoded, err := json.Marshal(data); err == nil {
		h.cache.Set(r.Context(), rawURL, encoded, 1*time.Hour)
	}

	writeJSON(w, http.StatusOK, data)
}

func validateHost(host string) error {
	ips, err := net.LookupIP(host)
	if err != nil {
		return fmt.Errorf("cannot resolve host")
	}
	for _, ip := range ips {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
			return fmt.Errorf("url points to a private or reserved address")
		}
	}
	return nil
}

func fetchOGData(parent context.Context, rawURL string) (linkPreviewData, error) {
	ctx, cancel := context.WithTimeout(parent, 5*time.Second)
	defer cancel()

	client := &http.Client{
		Timeout:   5 * time.Second,
		Transport: observability.HTTPTransport(nil),
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return fmt.Errorf("too many redirects")
			}
			// Validate each redirect target against SSRF
			host := req.URL.Hostname()
			if err := validateHost(host); err != nil {
				return err
			}
			return nil
		},
	}

	req, err := http.NewRequestWithContext(ctx, "GET", rawURL, nil)
	if err != nil {
		return linkPreviewData{}, err
	}
	req.Header.Set("User-Agent", "BlabBot/1.0 (link-preview)")
	req.Header.Set("Accept", "text/html")

	resp, err := client.Do(req)
	if err != nil {
		return linkPreviewData{}, err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return linkPreviewData{}, fmt.Errorf("upstream returned %d", resp.StatusCode)
	}

	// Limit response body to 512KB
	limited := io.LimitReader(resp.Body, 512*1024)
	return parseOGTags(limited)
}

func parseOGTags(r io.Reader) (linkPreviewData, error) {
	tokenizer := html.NewTokenizer(r)

	var data linkPreviewData
	var fallbackTitle string
	var fallbackDesc string
	var inTitle bool

	for {
		tt := tokenizer.Next()
		switch tt {
		case html.ErrorToken:
			// EOF or error — return what we have
			if data.Title == "" {
				data.Title = fallbackTitle
			}
			if data.Description == "" {
				data.Description = fallbackDesc
			}
			return data, nil

		case html.StartTagToken, html.SelfClosingTagToken:
			tn, hasAttr := tokenizer.TagName()
			tagName := string(tn)

			if tagName == "body" {
				// Stop parsing once we hit <body>
				if data.Title == "" {
					data.Title = fallbackTitle
				}
				if data.Description == "" {
					data.Description = fallbackDesc
				}
				return data, nil
			}

			if tagName == "title" {
				inTitle = true
				continue
			}

			if tagName == "meta" && hasAttr {
				attrs := readAttrs(tokenizer)
				prop := attrs["property"]
				name := attrs["name"]
				content := attrs["content"]

				switch prop {
				case "og:title":
					data.Title = content
				case "og:description":
					data.Description = content
				case "og:image":
					data.Image = content
				}

				if name == "description" && fallbackDesc == "" {
					fallbackDesc = content
				}
			}

		case html.EndTagToken:
			tn, _ := tokenizer.TagName()
			if string(tn) == "title" {
				inTitle = false
			}

		case html.TextToken:
			if inTitle && fallbackTitle == "" {
				fallbackTitle = strings.TrimSpace(tokenizer.Token().Data)
			}
		}
	}
}

func readAttrs(tokenizer *html.Tokenizer) map[string]string {
	attrs := make(map[string]string)
	for {
		key, val, more := tokenizer.TagAttr()
		if len(key) > 0 {
			attrs[string(key)] = string(val)
		}
		if !more {
			break
		}
	}
	return attrs
}
