package handler

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"
	"unicode"

	"github.com/dlett/blab/server/internal/model"
)

const (
	messageAttachmentMaxFiles        = 5
	messageAttachmentMaxFileBytes    = 50 << 20
	messageAttachmentMaxTotalBytes   = 100 << 20
	messageAttachmentMultipartMemory = 8 << 20
)

type sendMessagePayload struct {
	Content     string
	Attachments []model.MessageAttachmentInput
	StorageKeys []string
}

func (h *MessageHandler) parseSendMessagePayload(w http.ResponseWriter, r *http.Request, roomID, userID string) (sendMessagePayload, bool) {
	contentType := strings.ToLower(r.Header.Get("Content-Type"))
	if strings.HasPrefix(contentType, "multipart/form-data") {
		return h.parseMultipartSendMessagePayload(w, r, roomID, userID)
	}

	var req struct {
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return sendMessagePayload{}, false
	}
	content := strings.TrimSpace(req.Content)
	if len(content) == 0 || len(content) > messageContentMaxLen {
		writeError(w, http.StatusBadRequest, "content must be 1-2000 characters")
		return sendMessagePayload{}, false
	}
	return sendMessagePayload{Content: content}, true
}

func (h *MessageHandler) parseMultipartSendMessagePayload(w http.ResponseWriter, r *http.Request, roomID, userID string) (sendMessagePayload, bool) {
	if err := r.ParseMultipartForm(messageAttachmentMultipartMemory); err != nil {
		writeError(w, http.StatusBadRequest, "upload too large")
		return sendMessagePayload{}, false
	}

	payload := sendMessagePayload{
		Content: strings.TrimSpace(r.FormValue("content")),
	}
	if len(payload.Content) > messageContentMaxLen {
		writeError(w, http.StatusBadRequest, "content must be 2000 characters or fewer")
		return sendMessagePayload{}, false
	}

	headers := r.MultipartForm.File["attachments"]
	if len(headers) == 0 {
		headers = r.MultipartForm.File["attachment"]
	}
	if len(headers) > messageAttachmentMaxFiles {
		writeError(w, http.StatusBadRequest, "too many attachments (max 5)")
		return sendMessagePayload{}, false
	}
	if len(payload.Content) == 0 && len(headers) == 0 {
		writeError(w, http.StatusBadRequest, "message must include content or an attachment")
		return sendMessagePayload{}, false
	}

	var totalBytes int64
	for i, header := range headers {
		file, err := header.Open()
		if err != nil {
			h.deleteSavedAttachmentKeys(r.Context(), payload.StorageKeys)
			writeError(w, http.StatusBadRequest, "failed to read attachment")
			return sendMessagePayload{}, false
		}
		data, readErr := io.ReadAll(io.LimitReader(file, messageAttachmentMaxFileBytes+1))
		closeErr := file.Close()
		if readErr != nil || closeErr != nil {
			h.deleteSavedAttachmentKeys(r.Context(), payload.StorageKeys)
			writeError(w, http.StatusBadRequest, "failed to read attachment")
			return sendMessagePayload{}, false
		}
		if len(data) == 0 {
			h.deleteSavedAttachmentKeys(r.Context(), payload.StorageKeys)
			writeError(w, http.StatusBadRequest, "empty attachment")
			return sendMessagePayload{}, false
		}
		if int64(len(data)) > messageAttachmentMaxFileBytes {
			h.deleteSavedAttachmentKeys(r.Context(), payload.StorageKeys)
			writeError(w, http.StatusBadRequest, "attachment too large (max 50MB)")
			return sendMessagePayload{}, false
		}
		totalBytes += int64(len(data))
		if totalBytes > messageAttachmentMaxTotalBytes {
			h.deleteSavedAttachmentKeys(r.Context(), payload.StorageKeys)
			writeError(w, http.StatusBadRequest, "attachments too large (max 100MB total)")
			return sendMessagePayload{}, false
		}

		fileName := displayAttachmentFileName(header.Filename)
		detectedType := detectAttachmentContentType(data, header.Header.Get("Content-Type"), fileName)
		key := messageAttachmentStorageKey(roomID, userID, fileName, i)
		if err := h.storage.Save(r.Context(), key, data, detectedType); err != nil {
			h.deleteSavedAttachmentKeys(r.Context(), payload.StorageKeys)
			slog.Error("message attachment upload: storage save", "error", err)
			writeError(w, http.StatusInternalServerError, "internal server error")
			return sendMessagePayload{}, false
		}
		payload.StorageKeys = append(payload.StorageKeys, key)
		payload.Attachments = append(payload.Attachments, model.MessageAttachmentInput{
			FileName:    fileName,
			ContentType: detectedType,
			SizeBytes:   int64(len(data)),
			Kind:        attachmentKind(detectedType),
			StorageKey:  key,
		})
	}

	return payload, true
}

func (h *MessageHandler) deleteSavedAttachmentKeys(ctx context.Context, keys []string) {
	for _, key := range keys {
		if key == "" {
			continue
		}
		if err := h.storage.Delete(ctx, key); err != nil {
			slog.Warn("delete saved message attachment", "key", key, "error", err)
		}
	}
}

func detectAttachmentContentType(data []byte, declaredType, fileName string) string {
	if detected := detectPreviewableAttachmentContentType(data); detected != "" {
		return detected
	}
	declared := normalizeContentType(declaredType)
	if declared != "" && declared != "application/octet-stream" {
		return previewableAttachmentContentType(declared)
	}
	if extType := normalizeContentType(mime.TypeByExtension(path.Ext(fileName))); extType != "" {
		return previewableAttachmentContentType(extType)
	}
	detected := normalizeContentType(http.DetectContentType(data))
	if detected != "" {
		return previewableAttachmentContentType(detected)
	}
	return "application/octet-stream"
}

func detectPreviewableAttachmentContentType(data []byte) string {
	switch http.DetectContentType(data) {
	case "image/jpeg":
		return "image/jpeg"
	case "image/png":
		return "image/png"
	case "image/gif":
		return "image/gif"
	case "image/webp":
		return "image/webp"
	case "video/mp4":
		return "video/mp4"
	}
	if len(data) >= 12 {
		if string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP" {
			return "image/webp"
		}
		if string(data[4:8]) == "ftyp" {
			switch strings.ToLower(strings.TrimSpace(string(data[8:12]))) {
			case "heic", "heix", "hevc", "hevx":
				return "image/heic"
			case "mif1", "msf1":
				return "image/heif"
			case "avif", "avis":
				return "image/avif"
			case "mp41", "mp42", "isom", "iso2", "m4v":
				return "video/mp4"
			case "qt":
				return "video/quicktime"
			}
		}
	}
	return ""
}

func previewableAttachmentContentType(contentType string) string {
	if strings.HasPrefix(contentType, "image/") || strings.HasPrefix(contentType, "video/") {
		return contentType
	}
	return "application/octet-stream"
}

func normalizeContentType(value string) string {
	value = strings.TrimSpace(strings.ToLower(value))
	if value == "" {
		return ""
	}
	if i := strings.Index(value, ";"); i >= 0 {
		value = strings.TrimSpace(value[:i])
	}
	return value
}

func attachmentKind(contentType string) string {
	switch {
	case strings.HasPrefix(contentType, "image/"):
		return "image"
	case strings.HasPrefix(contentType, "video/"):
		return "video"
	default:
		return "file"
	}
}

func attachmentPreviewText(attachments []model.MessageAttachment) string {
	if len(attachments) == 0 {
		return ""
	}
	if len(attachments) > 1 {
		return fmt.Sprintf("shared %d attachments", len(attachments))
	}
	attachment := attachments[0]
	switch attachment.Kind {
	case "image":
		return "shared an image: " + attachment.FileName
	case "video":
		return "shared a video: " + attachment.FileName
	default:
		return "shared a file: " + attachment.FileName
	}
}

func displayAttachmentFileName(raw string) string {
	name := strings.TrimSpace(strings.ReplaceAll(raw, "\\", "/"))
	name = path.Base(name)
	if name == "." || name == "/" || name == "" {
		name = "attachment"
	}
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, name)
	name = strings.TrimSpace(name)
	if name == "" {
		return "attachment"
	}
	runes := []rune(name)
	if len(runes) > 180 {
		ext := path.Ext(name)
		baseRunes := []rune(strings.TrimSuffix(name, ext))
		extRunes := []rune(ext)
		keep := 180 - len(extRunes)
		if keep < 1 {
			keep = 180
			extRunes = nil
		}
		if len(baseRunes) > keep {
			baseRunes = baseRunes[:keep]
		}
		name = string(baseRunes) + string(extRunes)
	}
	return name
}

func messageAttachmentStorageKey(roomID, userID, fileName string, index int) string {
	storedName := storageAttachmentFileName(fileName)
	return path.Join(
		"message-attachments",
		storagePathSegment(roomID),
		storagePathSegment(userID),
		fmt.Sprintf("%d", time.Now().UnixNano()),
		fmt.Sprintf("%d-%s", index, storedName),
	)
}

func storagePathSegment(value string) string {
	value = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '_' || r == '-' {
			return r
		}
		return '-'
	}, value)
	value = strings.Trim(value, "-_")
	if value == "" {
		return "unknown"
	}
	return value
}

func storageAttachmentFileName(fileName string) string {
	fileName = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '.' || r == '_' || r == '-' {
			return r
		}
		return '-'
	}, fileName)
	fileName = strings.Trim(fileName, ".-_")
	if fileName == "" {
		return "attachment"
	}
	if len(fileName) > 160 {
		ext := path.Ext(fileName)
		base := strings.TrimSuffix(fileName, ext)
		keep := 160 - len(ext)
		if keep < 1 {
			return fileName[:160]
		}
		if len(base) > keep {
			base = base[:keep]
		}
		fileName = base + ext
	}
	return fileName
}
