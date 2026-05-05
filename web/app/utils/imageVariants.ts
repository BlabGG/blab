const GENERATED_VARIANT_RE = /\/(?:64|128|256|320|640|960|1280)\.(?:jpe?g|png)$/i;
const GENERATED_MEDIA_PATH_RE = /\/(?:api\/files\/)?(?:avatars|server-icons|server-banners|emojis)\//;

type VariantImageAttrs = {
  src: string;
  srcSet?: string;
  sizes?: string;
};

function splitUrl(url: string) {
  const hashIndex = url.indexOf("#");
  const beforeHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : "";
  const queryIndex = beforeHash.indexOf("?");
  if (queryIndex < 0) {
    return { path: beforeHash, suffix: hash };
  }
  return {
    path: beforeHash.slice(0, queryIndex),
    suffix: beforeHash.slice(queryIndex) + hash,
  };
}

export function imageVariantUrl(url: string, width: number): string | null {
  const { path, suffix } = splitUrl(url);
  if (!GENERATED_MEDIA_PATH_RE.test(path)) return null;
  if (!GENERATED_VARIANT_RE.test(path)) return null;
  return path.replace(GENERATED_VARIANT_RE, (match) => {
    const ext = match.slice(match.lastIndexOf("."));
    return `/${width}${ext}`;
  }) + suffix;
}

export function imageVariantSrcSet(url: string, widths: readonly number[]): string | undefined {
  const candidates = widths
    .map((width) => {
      const variant = imageVariantUrl(url, width);
      return variant ? `${variant} ${width}w` : "";
    })
    .filter(Boolean);
  return candidates.length > 0 ? candidates.join(", ") : undefined;
}

export function fixedImageVariantAttrs(
  url: string,
  cssPixels: number,
  widths: readonly number[],
): VariantImageAttrs {
  const target = cssPixels * 2;
  const fallbackWidth = widths.find((width) => width >= target) ?? widths[widths.length - 1];
  const src = imageVariantUrl(url, fallbackWidth) ?? url;
  const srcSet = imageVariantSrcSet(url, widths);
  return {
    src,
    ...(srcSet ? { srcSet, sizes: `${Math.ceil(cssPixels)}px` } : {}),
  };
}

export function responsiveImageVariantAttrs(
  url: string,
  widths: readonly number[],
  sizes: string,
  fallbackWidth = widths[Math.floor(widths.length / 2)],
): VariantImageAttrs {
  const src = imageVariantUrl(url, fallbackWidth) ?? url;
  const srcSet = imageVariantSrcSet(url, widths);
  return {
    src,
    ...(srcSet ? { srcSet, sizes } : {}),
  };
}
