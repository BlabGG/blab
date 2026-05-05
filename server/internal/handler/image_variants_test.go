package handler

import (
	"image"
	"image/color"
	"testing"
)

func TestBuildOptimizedImageVariantsUsesJPEGForOpaqueImages(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 400, 200))
	for y := 0; y < 200; y++ {
		for x := 0; x < 400; x++ {
			src.Set(x, y, color.RGBA{R: 40, G: 90, B: 140, A: 255})
		}
	}

	set, err := buildOptimizedImageVariants("avatars/u1/123", src, avatarVariantSpecs, "128")
	if err != nil {
		t.Fatalf("build variants: %v", err)
	}
	if got, want := len(set.Variants), 3; got != want {
		t.Fatalf("variant count = %d, want %d", got, want)
	}
	if got, want := set.DefaultKey, "avatars/u1/123/128.jpg"; got != want {
		t.Fatalf("default key = %q, want %q", got, want)
	}
	for _, variant := range set.Variants {
		if variant.ContentType != "image/jpeg" {
			t.Fatalf("content type = %q, want image/jpeg", variant.ContentType)
		}
		if len(variant.Data) == 0 {
			t.Fatal("variant data is empty")
		}
	}
}

func TestBuildOptimizedImageVariantsPreservesAlphaWithPNG(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 32, 32))
	src.Set(0, 0, color.RGBA{R: 255, A: 128})

	set, err := buildOptimizedImageVariants("emojis/wave_123", src, emojiVariantSpecs, "64")
	if err != nil {
		t.Fatalf("build variants: %v", err)
	}
	if got, want := set.DefaultKey, "emojis/wave_123/64.png"; got != want {
		t.Fatalf("default key = %q, want %q", got, want)
	}
	if got, want := set.Variants[0].ContentType, "image/png"; got != want {
		t.Fatalf("content type = %q, want %q", got, want)
	}
}
