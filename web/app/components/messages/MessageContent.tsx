import { useState } from "react";
import type { User, Role } from "../../types";
import LinkPreview from "./LinkPreview";
import UserPopover from "../shared/UserPopover";
import { getUserDisplayRole } from "../../utils/roleDisplay";

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg)(\?[^\s]*)?$/i;
const MAX_EMBEDS = 5;

function getYouTubeVideoId(url: string): { id: string; start?: number } | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "").replace(/^m\./, "");
    let id: string | null = null;

    if (host === "youtube.com") {
      if (u.pathname === "/watch") {
        id = u.searchParams.get("v");
      } else if (u.pathname.startsWith("/embed/")) {
        id = u.pathname.split("/embed/")[1]?.split("/")[0] || null;
      }
    } else if (host === "youtu.be") {
      id = u.pathname.slice(1).split("/")[0] || null;
    }

    if (!id || !/^[\w-]{11}$/.test(id)) return null;

    const t = u.searchParams.get("t") ?? u.searchParams.get("start");
    const start = t ? parseInt(t, 10) : undefined;
    return { id, start: start && !isNaN(start) ? start : undefined };
  } catch {
    return null;
  }
}

interface Segment {
  type: "text" | "url" | "mention";
  value: string;
}

function parseContent(content: string, validUsernames: Set<string>): Segment[] {
  const COMBINED = /(?:https?:\/\/[^\s<>'")\]]+)|(?:@(\w+))/g;

  const segments: Segment[] = [];
  let lastIndex = 0;

  for (const match of content.matchAll(COMBINED)) {
    const index = match.index!;
    if (index > lastIndex) {
      segments.push({ type: "text", value: content.slice(lastIndex, index) });
    }
    if (match[1]) {
      const username = match[1];
      if (validUsernames.has(username)) {
        segments.push({ type: "mention", value: username });
      } else {
        segments.push({ type: "text", value: match[0] });
      }
    } else {
      segments.push({ type: "url", value: match[0] });
    }
    lastIndex = index + match[0].length;
  }

  if (lastIndex < content.length) {
    segments.push({ type: "text", value: content.slice(lastIndex) });
  }

  return segments;
}

interface Props {
  content: string;
  users?: User[];
  roles?: Role[];
  currentUserId?: string;
  onSendMessage?: (user: User) => void;
}

export default function MessageContent({ content, users = [], roles = [], currentUserId, onSendMessage }: Props) {
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);
  const validUsernames = new Set(users.map((u) => u.username));
  const mentionableRoleNames = new Set(roles.filter((r) => r.mentionable).map((r) => r.name));
  const allValidNames = new Set([...validUsernames, ...mentionableRoleNames]);
  const segments = parseContent(content, allValidNames);
  const urls = segments.filter((s) => s.type === "url").map((s) => s.value);
  const youtubeData = urls.map((u) => ({ url: u, yt: getYouTubeVideoId(u) }));
  const youtubeUrls = youtubeData.filter((d) => d.yt !== null);
  const imageUrls = urls.filter(
    (u) => !getYouTubeVideoId(u) && IMAGE_EXT.test(u)
  );
  const linkUrls = urls.filter(
    (u) => !getYouTubeVideoId(u) && !IMAGE_EXT.test(u)
  );
  const embedCount = Math.min(
    imageUrls.length + youtubeUrls.length + linkUrls.length,
    MAX_EMBEDS
  );
  let embeddedSoFar = 0;

  const handleMentionClick = (e: React.MouseEvent, username: string) => {
    const user = users.find((u) => u.username === username);
    if (user) {
      setPopover({ user, x: e.clientX, y: e.clientY });
    }
  };

  const getMentionColor = (name: string): string | undefined => {
    const role = roles.find((r) => r.name === name);
    if (role && role.color) return role.color;
    const user = users.find((u) => u.username === name);
    if (user) {
      const display = getUserDisplayRole(user);
      return display.color;
    }
    return undefined;
  };

  return (
    <div className="message-content" style={styles.wrapper}>
      <div style={styles.text}>
        {segments.map((seg, i) =>
          seg.type === "text" ? (
            <span key={i}>{seg.value}</span>
          ) : seg.type === "mention" ? (
            <button
              key={i}
              type="button"
              style={{
                ...styles.mention,
                ...(getMentionColor(seg.value) ? {
                  color: getMentionColor(seg.value),
                  backgroundColor: `${getMentionColor(seg.value)}22`,
                } : {}),
              }}
              aria-label={`View profile for ${seg.value}`}
              onClick={(e) => handleMentionClick(e, seg.value)}
            >
              @{seg.value}
            </button>
          ) : (
            <a
              key={i}
              href={seg.value}
              target="_blank"
              rel="noopener noreferrer"
              style={styles.link}
            >
              {seg.value}
            </a>
          )
        )}
      </div>
      {popover && (
        <UserPopover
          user={popover.user}
          x={popover.x}
          y={popover.y}
          onClose={() => setPopover(null)}
          currentUserId={currentUserId}
          onSendMessage={onSendMessage}
        />
      )}
      {imageUrls.map((url, i) => {
        if (embeddedSoFar >= embedCount) return null;
        embeddedSoFar++;
        return (
          <a key={`img-${i}`} href={url} target="_blank" rel="noopener noreferrer">
            <img src={url} alt="" style={styles.image} loading="lazy" />
          </a>
        );
      })}
      {youtubeUrls.map(({ yt }, i) => {
        if (embeddedSoFar >= embedCount) return null;
        embeddedSoFar++;
        const src =
          `https://www.youtube-nocookie.com/embed/${yt!.id}` +
          (yt!.start ? `?start=${yt!.start}` : "");
        return (
          <div key={`yt-${i}`} style={styles.youtubeContainer}>
            <iframe
              src={src}
              style={styles.youtubeIframe}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        );
      })}
      {linkUrls.map((url, i) => {
        if (embeddedSoFar >= embedCount) return null;
        embeddedSoFar++;
        return <LinkPreview key={`lp-${i}`} url={url} />;
      })}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    marginTop: "2px",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  text: {
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
  },
  link: {
    color: "var(--accent)",
    textDecoration: "none",
  },
  mention: {
    border: "none",
    display: "inline",
    fontFamily: "inherit",
    fontSize: "inherit",
    lineHeight: "inherit",
    color: "var(--accent)",
    fontWeight: 600,
    cursor: "pointer",
    borderRadius: "var(--radius-sm)",
    padding: "0 2px",
    backgroundColor: "var(--state-mention-bg)",
  },
  youtubeContainer: {
    maxWidth: "min(480px, 100%)",
    marginTop: "6px",
    aspectRatio: "16 / 9",
    borderRadius: "var(--radius)",
    overflow: "hidden",
  },
  youtubeIframe: {
    width: "100%",
    height: "100%",
    border: "none",
  },
  image: {
    maxWidth: "min(400px, 100%)",
    maxHeight: 300,
    borderRadius: "var(--radius)",
    marginTop: "6px",
    display: "block",
  },
};
