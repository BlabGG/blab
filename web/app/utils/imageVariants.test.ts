import { describe, expect, it } from "vitest";
import { fixedImageVariantAttrs, imageVariantUrl, responsiveImageVariantAttrs } from "./imageVariants";

describe("image variant helpers", () => {
  it("builds sibling variant URLs for generated media", () => {
    expect(imageVariantUrl("https://chat.blab.gg/api/files/avatars/1/128.jpg", 64))
      .toBe("https://chat.blab.gg/api/files/avatars/1/64.jpg");
  });

  it("preserves query strings and hashes", () => {
    expect(imageVariantUrl("/api/files/server-banners/server_1/640.png?v=1#top", 1280))
      .toBe("/api/files/server-banners/server_1/1280.png?v=1#top");
  });

  it("does not rewrite arbitrary external images", () => {
    expect(imageVariantUrl("https://example.com/photos/640.jpg", 320)).toBeNull();
  });

  it("returns fixed-size srcset attrs when variants are available", () => {
    expect(fixedImageVariantAttrs("/api/files/server-icons/server_1/128.jpg", 40, [64, 128, 256]))
      .toEqual({
        src: "/api/files/server-icons/server_1/128.jpg",
        srcSet: [
          "/api/files/server-icons/server_1/64.jpg 64w",
          "/api/files/server-icons/server_1/128.jpg 128w",
          "/api/files/server-icons/server_1/256.jpg 256w",
        ].join(", "),
        sizes: "40px",
      });
  });

  it("falls back cleanly for legacy media", () => {
    expect(responsiveImageVariantAttrs("/api/files/server-icons/server_1.png", [64, 128], "40px"))
      .toEqual({ src: "/api/files/server-icons/server_1.png" });
  });
});
