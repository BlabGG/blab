import type { CSSProperties } from "react";
import type { Emoji } from "../../types";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";
import { resolveRoleIcon } from "../../utils/roleIcon";

interface Props {
  icon: string | null | undefined;
  emojis?: Emoji[];
  size?: number;
  style?: CSSProperties;
}

export default function RoleIcon({ icon, emojis = [], size = 16, style }: Props) {
  const resolved = resolveRoleIcon(icon, emojis);
  if (!resolved) return null;

  if (resolved.type === "custom") {
    return (
      <img
        {...fixedImageVariantAttrs(resolved.imageUrl, size, [64])}
        alt=""
        aria-hidden="true"
        title={resolved.value}
        loading="lazy"
        decoding="async"
        style={{
          width: size,
          height: size,
          objectFit: "contain",
          display: "inline-block",
          verticalAlign: "-0.15em",
          flexShrink: 0,
          ...style,
        }}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      title={resolved.value}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: size,
        height: size,
        fontSize: size,
        lineHeight: 1,
        verticalAlign: "-0.15em",
        flexShrink: 0,
        ...style,
      }}
    >
      {resolved.value}
    </span>
  );
}
