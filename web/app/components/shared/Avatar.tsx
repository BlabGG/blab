import type { User } from "../../types";
import { useServerStore } from "../../stores/serverStore";
import { fixedImageVariantAttrs } from "../../utils/imageVariants";

interface Props {
  user: User;
  size?: number;
}

export default function Avatar({ user, size = 32 }: Props) {
  const serverUrl = useServerStore((s) => s.serverUrl);

  if (user.avatarUrl) {
    const src = serverUrl && user.avatarUrl.startsWith("/")
      ? serverUrl + user.avatarUrl
      : user.avatarUrl;
    const imageAttrs = fixedImageVariantAttrs(src, size, [64, 128, 256]);
    return (
      <img
        {...imageAttrs}
        alt={user.username}
        decoding="async"
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
        }}
      />
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: "var(--accent)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 700,
        fontSize: size * 0.44,
        flexShrink: 0,
      }}
    >
      {user.username.charAt(0).toUpperCase()}
    </div>
  );
}
