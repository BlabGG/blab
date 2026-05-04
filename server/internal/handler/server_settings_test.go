package handler

import "testing"

func TestDetectBannerTypePrefersRasterMagicOverEmbeddedSVG(t *testing.T) {
	data := append([]byte{
		0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n',
		0x00, 0x00, 0x00, 0x0d, 'I', 'H', 'D', 'R',
		0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x02, 0x00, 0x00, 0x00,
	}, []byte(`image/svg+xml <svg xmlns="http://www.w3.org/2000/svg"></svg>`)...)

	contentType, ext, ok := detectBannerType(data, "image/svg+xml", "banner.svg")
	if !ok {
		t.Fatal("expected PNG to be accepted")
	}
	if contentType != "image/png" || ext != ".png" {
		t.Fatalf("expected PNG detection, got contentType=%q ext=%q", contentType, ext)
	}
}

func TestDetectBannerTypeAcceptsSVGWithXMLDeclaration(t *testing.T) {
	data := []byte(`<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9"></svg>`)

	contentType, ext, ok := detectBannerType(data, "image/svg+xml", "banner.svg")
	if !ok {
		t.Fatal("expected SVG to be accepted")
	}
	if contentType != "image/svg+xml" || ext != ".svg" {
		t.Fatalf("expected SVG detection, got contentType=%q ext=%q", contentType, ext)
	}
}
