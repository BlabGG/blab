import type { User } from "../types";
import { useActiveServer } from "../contexts/ActiveServerContext";

interface Props {
  user: User;
  size?: number;
}

export default function Avatar({ user, size = 32 }: Props) {
  const activeServer = useActiveServer();

  if (user.avatarUrl) {
    const src = activeServer?.serverUrl && user.avatarUrl.startsWith("/")
      ? activeServer.serverUrl + user.avatarUrl
      : user.avatarUrl;
    return (
      <img
        src={src}
        alt={user.username}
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
