package handler

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/gif"
	"image/jpeg"
	"image/png"
	"math"
	"net/http"
	"path"
	"strings"

	"golang.org/x/image/draw"
	"golang.org/x/image/webp"

	"github.com/dlett/blab/server/internal/storage"
)

type imageResizeMode int

const (
	imageResizeCover imageResizeMode = iota
	imageResizeFitWidth
)

const maxUploadedRasterDimension = 4096

var errUploadedImageTooLarge = errors.New("image too large")

type imageVariantSpec struct {
	Name    string
	Width   int
	Height  int
	Mode    imageResizeMode
	Quality float32
}

type encodedImageVariant struct {
	Key         string
	Data        []byte
	ContentType string
}

type encodedImageVariantSet struct {
	Variants   []encodedImageVariant
	DefaultKey string
}

var (
	avatarVariantSpecs = []imageVariantSpec{
		{Name: "64", Width: 64, Height: 64, Mode: imageResizeCover, Quality: 82},
		{Name: "128", Width: 128, Height: 128, Mode: imageResizeCover, Quality: 84},
		{Name: "256", Width: 256, Height: 256, Mode: imageResizeCover, Quality: 86},
	}
	serverIconVariantSpecs = []imageVariantSpec{
		{Name: "64", Width: 64, Height: 64, Mode: imageResizeCover, Quality: 82},
		{Name: "128", Width: 128, Height: 128, Mode: imageResizeCover, Quality: 84},
		{Name: "256", Width: 256, Height: 256, Mode: imageResizeCover, Quality: 86},
	}
	serverBannerVariantSpecs = []imageVariantSpec{
		{Name: "320", Width: 320, Mode: imageResizeFitWidth, Quality: 78},
		{Name: "640", Width: 640, Mode: imageResizeFitWidth, Quality: 80},
		{Name: "960", Width: 960, Mode: imageResizeFitWidth, Quality: 82},
		{Name: "1280", Width: 1280, Mode: imageResizeFitWidth, Quality: 84},
	}
	emojiVariantSpecs = []imageVariantSpec{
		{Name: "64", Width: 64, Height: 64, Mode: imageResizeFitWidth, Quality: 82},
	}
	knownVariantNames = []string{
		"64.jpg", "64.png", "128.jpg", "128.png", "256.jpg", "256.png",
		"320.jpg", "320.png", "640.jpg", "640.png", "960.jpg", "960.png", "1280.jpg", "1280.png",
		"original.gif", "original.svg", "original.webp",
	}
)

func decodeUploadedRasterImage(data []byte, declaredType string, maxDimension int) (image.Image, string, error) {
	contentType := detectRasterImageContentType(data, declaredType)
	if err := validateUploadedRasterDimensions(data, contentType, maxDimension); err != nil {
		return nil, contentType, err
	}

	switch contentType {
	case "image/jpeg":
		img, err := jpeg.Decode(bytes.NewReader(data))
		return img, contentType, err
	case "image/png":
		img, err := png.Decode(bytes.NewReader(data))
		return img, contentType, err
	case "image/gif":
		img, err := gif.Decode(bytes.NewReader(data))
		return img, contentType, err
	case "image/webp":
		img, err := webp.Decode(bytes.NewReader(data))
		return img, contentType, err
	default:
		return nil, "", fmt.Errorf("unsupported image type")
	}
}

func validateUploadedRasterDimensions(data []byte, contentType string, maxDimension int) error {
	config, err := decodeUploadedRasterConfig(data, contentType)
	if err != nil {
		return err
	}
	if maxDimension <= 0 {
		maxDimension = maxUploadedRasterDimension
	}
	if config.Width > maxDimension || config.Height > maxDimension {
		return errUploadedImageTooLarge
	}
	return nil
}

func decodeUploadedRasterConfig(data []byte, contentType string) (image.Config, error) {
	switch contentType {
	case "image/jpeg":
		return jpeg.DecodeConfig(bytes.NewReader(data))
	case "image/png":
		return png.DecodeConfig(bytes.NewReader(data))
	case "image/gif":
		return gif.DecodeConfig(bytes.NewReader(data))
	case "image/webp":
		config, err := webp.DecodeConfig(bytes.NewReader(data))
		if err == nil {
			return config, nil
		}
		if config, ok := parseWebPCanvasConfig(data); ok {
			return config, nil
		}
		return image.Config{}, err
	default:
		return image.Config{}, fmt.Errorf("unsupported image type")
	}
}

func detectRasterImageContentType(data []byte, declaredType string) string {
	switch http.DetectContentType(data) {
	case "image/jpeg":
		return "image/jpeg"
	case "image/png":
		return "image/png"
	case "image/gif":
		return "image/gif"
	case "image/webp":
		return "image/webp"
	}
	if len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP" {
		return "image/webp"
	}
	normalized := strings.ToLower(strings.TrimSpace(strings.Split(declaredType, ";")[0]))
	if normalized == "image/webp" {
		return "image/webp"
	}
	return ""
}

func shouldStoreOriginalUpload(contentType string, data []byte) bool {
	switch contentType {
	case "image/svg+xml", "image/gif":
		return true
	case "image/webp":
		return isAnimatedWebP(data)
	default:
		return false
	}
}

func isAnimatedWebP(data []byte) bool {
	if !isWebP(data) {
		return false
	}
	return walkWebPChunks(data, func(chunkType string, payload []byte) bool {
		if chunkType == "ANIM" || chunkType == "ANMF" {
			return true
		}
		return chunkType == "VP8X" && len(payload) >= 1 && payload[0]&0x02 != 0
	})
}

func parseWebPCanvasConfig(data []byte) (image.Config, bool) {
	var config image.Config
	if !isWebP(data) {
		return config, false
	}
	ok := walkWebPChunks(data, func(chunkType string, payload []byte) bool {
		if chunkType != "VP8X" || len(payload) < 10 {
			return false
		}
		config.Width = int(readUint24LE(payload[4:7])) + 1
		config.Height = int(readUint24LE(payload[7:10])) + 1
		return true
	})
	return config, ok
}

func isWebP(data []byte) bool {
	return len(data) >= 12 && string(data[0:4]) == "RIFF" && string(data[8:12]) == "WEBP"
}

func walkWebPChunks(data []byte, visit func(chunkType string, payload []byte) bool) bool {
	if !isWebP(data) {
		return false
	}
	for offset := 12; offset+8 <= len(data); {
		chunkType := string(data[offset : offset+4])
		chunkSize := int(binary.LittleEndian.Uint32(data[offset+4 : offset+8]))
		payloadStart := offset + 8
		payloadEnd := payloadStart + chunkSize
		if chunkSize < 0 || payloadEnd > len(data) {
			return false
		}
		if visit(chunkType, data[payloadStart:payloadEnd]) {
			return true
		}
		offset = payloadEnd
		if chunkSize%2 == 1 {
			offset++
		}
	}
	return false
}

func readUint24LE(data []byte) uint32 {
	return uint32(data[0]) | uint32(data[1])<<8 | uint32(data[2])<<16
}

func buildOptimizedImageVariants(baseKey string, src image.Image, specs []imageVariantSpec, defaultName string) (encodedImageVariantSet, error) {
	variants := make([]encodedImageVariant, 0, len(specs))
	var defaultKey string
	for _, spec := range specs {
		resized := resizeForVariant(src, spec)
		data, contentType, ext, err := encodeOptimizedImage(resized, int(spec.Quality))
		if err != nil {
			return encodedImageVariantSet{}, err
		}
		key := path.Join(baseKey, spec.Name+ext)
		if spec.Name == defaultName {
			defaultKey = key
		}
		variants = append(variants, encodedImageVariant{
			Key:         key,
			Data:        data,
			ContentType: contentType,
		})
	}
	if defaultKey == "" && len(variants) > 0 {
		defaultKey = variants[0].Key
	}
	return encodedImageVariantSet{Variants: variants, DefaultKey: defaultKey}, nil
}

func encodeOptimizedImage(img image.Image, quality int) ([]byte, string, string, error) {
	var buf bytes.Buffer
	if hasTransparency(img) {
		enc := png.Encoder{CompressionLevel: png.BestCompression}
		if err := enc.Encode(&buf, img); err != nil {
			return nil, "", "", err
		}
		return buf.Bytes(), "image/png", ".png", nil
	}
	if quality <= 0 {
		quality = 82
	}
	if err := jpeg.Encode(&buf, img, &jpeg.Options{Quality: quality}); err != nil {
		return nil, "", "", err
	}
	return buf.Bytes(), "image/jpeg", ".jpg", nil
}

func hasTransparency(img image.Image) bool {
	bounds := img.Bounds()
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			_, _, _, a := img.At(x, y).RGBA()
			if a != 0xffff {
				return true
			}
		}
	}
	return false
}

func resizeForVariant(src image.Image, spec imageVariantSpec) image.Image {
	bounds := src.Bounds()
	if bounds.Dx() <= 0 || bounds.Dy() <= 0 {
		return image.NewRGBA(image.Rect(0, 0, max(spec.Width, 1), max(spec.Height, 1)))
	}

	switch spec.Mode {
	case imageResizeCover:
		crop := centerCrop(bounds, spec.Width, spec.Height)
		dst := image.NewRGBA(image.Rect(0, 0, spec.Width, spec.Height))
		draw.CatmullRom.Scale(dst, dst.Bounds(), src, crop, draw.Over, nil)
		return dst
	case imageResizeFitWidth:
		width := spec.Width
		if width <= 0 {
			width = bounds.Dx()
		}
		if bounds.Dx() < width {
			width = bounds.Dx()
		}
		height := int(math.Round(float64(bounds.Dy()) * float64(width) / float64(bounds.Dx())))
		if spec.Height > 0 && height > spec.Height {
			height = spec.Height
			width = int(math.Round(float64(bounds.Dx()) * float64(height) / float64(bounds.Dy())))
		}
		width = max(width, 1)
		height = max(height, 1)
		dst := image.NewRGBA(image.Rect(0, 0, width, height))
		draw.CatmullRom.Scale(dst, dst.Bounds(), src, bounds, draw.Over, nil)
		return dst
	default:
		return src
	}
}

func centerCrop(bounds image.Rectangle, targetW, targetH int) image.Rectangle {
	if targetW <= 0 || targetH <= 0 {
		return bounds
	}
	sourceRatio := float64(bounds.Dx()) / float64(bounds.Dy())
	targetRatio := float64(targetW) / float64(targetH)

	if sourceRatio > targetRatio {
		width := int(math.Round(float64(bounds.Dy()) * targetRatio))
		x0 := bounds.Min.X + (bounds.Dx()-width)/2
		return image.Rect(x0, bounds.Min.Y, x0+width, bounds.Max.Y)
	}

	height := int(math.Round(float64(bounds.Dx()) / targetRatio))
	y0 := bounds.Min.Y + (bounds.Dy()-height)/2
	return image.Rect(bounds.Min.X, y0, bounds.Max.X, y0+height)
}

func saveImageVariants(ctx context.Context, st storage.Storage, variants []encodedImageVariant) error {
	saved := make([]string, 0, len(variants))
	for _, variant := range variants {
		if err := st.Save(ctx, variant.Key, variant.Data, variant.ContentType); err != nil {
			for _, key := range saved {
				_ = st.Delete(ctx, key)
			}
			return err
		}
		saved = append(saved, variant.Key)
	}
	return nil
}

func deleteImageFamily(ctx context.Context, st storage.Storage, primaryKey string) {
	if primaryKey == "" {
		return
	}
	_ = st.Delete(ctx, primaryKey)
	base := path.Base(primaryKey)
	if !isKnownVariantName(base) {
		return
	}
	dir := path.Dir(primaryKey)
	for _, name := range knownVariantNames {
		_ = st.Delete(ctx, path.Join(dir, name))
	}
}

func isKnownVariantName(name string) bool {
	for _, known := range knownVariantNames {
		if name == known {
			return true
		}
	}
	return false
}
