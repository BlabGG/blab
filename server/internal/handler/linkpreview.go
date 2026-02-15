package handler

import (
	"context"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/html"
)

const maxCacheEntries = 1000

type LinkPreviewHandler struct {
	mu    sync.RWMutex
	cache map[string]cacheEntry
}

type cacheEntry struct {
	data      linkPreviewData
	expiresAt time.Time
}

type linkPreviewData struct {
	Title       string `json:"title"`
	Description string `json:"description"`
	Image       string `json:"image"`
}

func NewLinkPreviewHandler() *LinkPreviewHandler {
	h := &LinkPreviewHandler{
		cache: make(map[string]cacheEntry),
	}
	go h.evictLoop()
	return h
}

func (h *LinkPreviewHandler) evictLoop() {
	ticker := time.NewTicker(10 * time.Minute)
	defer ticker.Stop()
	for range ticker.C {
		now := time.Now()
		h.mu.Lock()
		for k, v := range h.cache {
			if now.After(v.expiresAt) {
				delete(h.cache, k)
			}
		}
		h.mu.Unlock()
	}
}

func (h *LinkPreviewHandler) GetPreview(w http.ResponseWriter, r *http.Request) {
	rawURL := r.URL.Query().Get("url")
	if rawURL == "" {
		http.Error(w, `{"error":"url parameter is required"}`, http.StatusBadRequest)
		return
	}

	parsed, err := url.Parse(rawURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		http.Error(w, `{"error":"invalid url: must be http or https"}`, http.StatusBadRequest)
		return
	}

	// Check cache
	h.mu.RLock()
	entry, ok := h.cache[rawURL]
	h.mu.RUnlock()
	if ok && time.Now().Before(entry.expiresAt) {
		writeJSON(w, http.StatusOK, entry.data)
		return
	}

	// SSRF protection: resolve DNS and reject private IPs
	host := parsed.Hostname()
	if err := validateHost(host); err != nil {
		http.Error(w, fmt.Sprintf(`{"error":"%s"}`, err.Error()), http.StatusBadRequest)
		return
	}

	data, err := fetchOGData(rawURL)
	if err != nil {
		http.Error(w, `{"error":"failed to fetch preview"}`, http.StatusBadGateway)
		return
	}

	// Cache the result
	h.mu.Lock()
	if len(h.cache) >= maxCacheEntries {
		// Evict the entry with the earliest expiresAt
		var oldestKey string
		var oldestTime time.Time
		for k, v := range h.cache {
			if oldestKey == "" || v.expiresAt.Before(oldestTime) {
				oldestKey = k
				oldestTime = v.expiresAt
			}
		}
		delete(h.cache, oldestKey)
	}
	h.cache[rawURL] = cacheEntry{data: data, expiresAt: time.Now().Add(1 * time.Hour)}
	h.mu.Unlock()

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

func fetchOGData(rawURL string) (linkPreviewData, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	client := &http.Client{
		Timeout: 5 * time.Second,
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
	req.Header.Set("User-Agent", "BanterBot/1.0 (link-preview)")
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
