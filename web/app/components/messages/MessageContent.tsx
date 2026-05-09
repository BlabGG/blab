import { memo, useCallback, useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import hljs from "highlight.js/lib/common";
import type { User, Role, Room, Emoji, MessageAttachment } from "../../types";
import LinkPreview from "./LinkPreview";
import UserPopover from "../shared/UserPopover";
import { getUserDisplayRole } from "../../utils/roleDisplay";
import { remarkMentions } from "../../utils/remarkMentions";
import { remarkCustomEmojis } from "../../utils/remarkCustomEmojis";
import { remarkLineBreaks } from "../../utils/remarkLineBreaks";
import { fixedImageVariantAttrs, responsiveImageVariantAttrs } from "../../utils/imageVariants";
import { HashtagIcon, SpeakerWaveIcon } from "@heroicons/react/24/outline";
import FileAttachmentPreview from "./FileAttachmentPreview";

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg)(\?[^\s]*)?$/i;
const URL_RE = /https?:\/\/[^\s<>'")\]]+/g;
const MAX_EMBEDS = 5;
const LANGUAGE_CLASS_RE = /(?:^|\s)language-([^\s]+)/;
const MARKDOWN_CODE_FENCE_RE = /^(?: {0,3})(`{3,}|~{3,})/m;
const CODE_HINT_RE = /(<\?php\b|<\/?[a-z][\w:-]*(?:\s|>|\/>)|\b(function|const|let|var|class|return|if|else|for|while|switch|import|export|from|async|await|try|catch|struct|func|package|type|interface|enum)\b|[$@#]?[A-Za-z_][\w-]*\s*(?:=>|=|:)\s*["'`{[(\w]|\w+\([^)]*\)\s*[{;]|\{|\}|\[[^\]]+\]|;\s*$)/m;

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

function extractUrls(content: string): string[] {
  return Array.from(content.matchAll(URL_RE), (m) => m[0]);
}

interface Props {
  content: string;
  users?: User[];
  roles?: Role[];
  rooms?: Room[];
  emojis?: Emoji[];
  attachments?: MessageAttachment[];
  currentUserId?: string;
  onSendMessage?: (user: User) => void;
  onChannelClick?: (roomId: string) => void;
}

function MessageContent({
  content,
  users = [],
  roles = [],
  rooms = [],
  emojis = [],
  attachments = [],
  currentUserId,
  onSendMessage,
  onChannelClick,
}: Props) {
  const [popover, setPopover] = useState<{ user: User; x: number; y: number } | null>(null);
  const userByUsername = useMemo(() => new Map(users.map((user) => [user.username, user])), [users]);
  const roleByName = useMemo(() => new Map(roles.map((role) => [role.name, role])), [roles]);
  const roomByName = useMemo(() => new Map(rooms.map((room) => [room.name, room])), [rooms]);
  const validUsernames = useMemo(() => new Set(users.map((u) => u.username)), [users]);
  const mentionableRoleNames = useMemo(
    () => new Set(roles.filter((r) => r.mentionable).map((r) => r.name)),
    [roles],
  );
  const allValidNames = useMemo(
    () => new Set([...validUsernames, ...mentionableRoleNames]),
    [validUsernames, mentionableRoleNames],
  );
  const validChannelNames = useMemo(
    () => new Set(rooms.filter((r) => r.type !== "dm").map((r) => r.name)),
    [rooms],
  );
  const emojiByName = useMemo(() => new Map(emojis.map((e) => [e.name, e.imageUrl])), [emojis]);

  const urls = useMemo(() => extractUrls(content), [content]);
  const youtubeData = useMemo(() => urls.map((u) => ({ url: u, yt: getYouTubeVideoId(u) })), [urls]);
  const youtubeUrls = useMemo(() => youtubeData.filter((d) => d.yt !== null), [youtubeData]);
  const imageUrls = useMemo(
    () => urls.filter((u) => !getYouTubeVideoId(u) && IMAGE_EXT.test(u)),
    [urls],
  );
  const linkUrls = useMemo(
    () => urls.filter((u) => !getYouTubeVideoId(u) && !IMAGE_EXT.test(u)),
    [urls],
  );
  const embedCount = Math.min(
    imageUrls.length + youtubeUrls.length + linkUrls.length,
    MAX_EMBEDS,
  );
  let embeddedSoFar = 0;

  const handleMentionClick = useCallback((e: React.MouseEvent, username: string) => {
    const user = userByUsername.get(username);
    if (user) {
      setPopover({ user, x: e.clientX, y: e.clientY });
    }
  }, [userByUsername]);

  const getMentionColor = useCallback((name: string): string | undefined => {
    const role = roleByName.get(name);
    if (role && role.color) return role.color;
    const user = userByUsername.get(name);
    if (user) {
      const display = getUserDisplayRole(user);
      return display.color;
    }
    return undefined;
  }, [roleByName, userByUsername]);

  const remarkPlugins = useMemo(
    () => [
      remarkGfm,
      remarkLineBreaks,
      remarkMentions(allValidNames, validChannelNames),
      remarkCustomEmojis(emojiByName),
    ],
    [allValidNames, validChannelNames, emojiByName],
  );
  const plainCodeSnippet = useMemo(() => detectPlainCodeSnippet(content), [content]);

  const components = useMemo<Components>(() => ({
    channelMention: (props: Record<string, unknown>) => {
      const channelName = (props["data-channel-name"] as string) ?? "";
      const room = roomByName.get(channelName);
      const ChannelIcon = room?.type === "voice" ? SpeakerWaveIcon : HashtagIcon;
      return (
        <button
          type="button"
          style={styles.mention}
          aria-label={`Go to channel ${channelName}`}
          onClick={() => room && onChannelClick?.(room.id)}
        >
          <ChannelIcon style={{ width: 14, height: 14, display: "inline", verticalAlign: "middle", marginRight: 1 }} />
          {props.children as React.ReactNode}
        </button>
      );
    },
    mention: (props: Record<string, unknown>) => {
      const username = (props["data-username"] as string) ?? "";
      const color = getMentionColor(username);
      return (
        <button
          type="button"
          style={{
            ...styles.mention,
            ...(color ? { color, backgroundColor: `${color}22` } : {}),
          }}
          aria-label={`View profile for ${username}`}
          onClick={(e) => handleMentionClick(e, username)}
        >
          {props.children as React.ReactNode}
        </button>
      );
    },
    customEmoji: (props: Record<string, unknown>) => {
      const name = (props["data-emoji-name"] as string) ?? "";
      const url = (props["data-emoji-url"] as string) ?? "";
      if (!url) {
        return <>{props.children as React.ReactNode}</>;
      }
      const imageAttrs = fixedImageVariantAttrs(url, 20, [64]);
      return (
        <img
          {...imageAttrs}
          alt={`:${name}:`}
          title={`:${name}:`}
          style={styles.customEmoji}
          decoding="async"
        />
      );
    },
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        style={styles.link}
      >
        {children}
      </a>
    ),
    p: ({ children }) => <p style={styles.paragraph}>{children}</p>,
    code: ({ children, className }) => {
      const rawCode = codeChildrenToString(children);
      const isBlock = Boolean(className?.match(LANGUAGE_CLASS_RE)) || rawCode.includes("\n");
      if (isBlock) {
        const highlighted = highlightMessageCode(rawCode, className);
        return (
          <code
            className="message-code-block"
            data-language={highlighted.language}
            style={styles.codeBlock}
            dangerouslySetInnerHTML={{ __html: highlighted.html }}
          />
        );
      }
      return <code style={styles.inlineCode}>{children}</code>;
    },
    pre: ({ children }) => <pre style={styles.pre}>{children}</pre>,
    blockquote: ({ children }) => (
      <blockquote style={styles.blockquote}>{children}</blockquote>
    ),
    table: ({ children }) => (
      <table style={styles.table}>{children}</table>
    ),
    thead: ({ children }) => (
      <thead style={styles.thead}>{children}</thead>
    ),
    th: ({ children }) => <th style={styles.th}>{children}</th>,
    td: ({ children }) => <td style={styles.td}>{children}</td>,
    h1: ({ children }) => <h1 style={styles.h1}>{children}</h1>,
    h2: ({ children }) => <h2 style={styles.h2}>{children}</h2>,
    h3: ({ children }) => <h3 style={styles.h3}>{children}</h3>,
    h4: ({ children }) => <h4 style={styles.h4}>{children}</h4>,
    h5: ({ children }) => <h5 style={styles.h5}>{children}</h5>,
    h6: ({ children }) => <h6 style={styles.h6}>{children}</h6>,
    img: () => null,
    hr: () => <hr style={styles.hr} />,
    ul: ({ children }) => <ul style={styles.ul}>{children}</ul>,
    ol: ({ children }) => <ol style={styles.ol}>{children}</ol>,
    li: ({ children, node }) => {
      const hasCheckbox = node?.children?.[0]?.type === "element"
        && (node.children[0] as { tagName?: string }).tagName === "input";
      return (
        <li style={hasCheckbox ? styles.taskListItem : styles.li}>
          {children}
        </li>
      );
    },
  }), [getMentionColor, handleMentionClick, onChannelClick, roomByName]);

  return (
    <div className="message-content" style={styles.wrapper}>
      <div style={styles.text}>
        {plainCodeSnippet ? (
          <pre style={styles.pre}>
            <code
              className="message-code-block"
              data-language={plainCodeSnippet.language}
              style={styles.codeBlock}
              dangerouslySetInnerHTML={{ __html: plainCodeSnippet.html }}
            />
          </pre>
        ) : (
          <ReactMarkdown
            remarkPlugins={remarkPlugins}
            components={components}
          >
            {content}
          </ReactMarkdown>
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
        const imageAttrs = responsiveImageVariantAttrs(
          url,
          [320, 640, 960, 1280],
          "(max-width: 480px) calc(100vw - 48px), 400px",
          640,
        );
        return (
          <a key={`img-${i}`} href={url} target="_blank" rel="noopener noreferrer">
            <img
              {...imageAttrs}
              alt=""
              style={styles.image}
              loading="lazy"
              decoding="async"
            />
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
      {attachments.length > 0 && (
        <div style={styles.attachments}>
          {attachments.map((attachment) => (
            <MessageAttachmentPreview key={attachment.id} attachment={attachment} />
          ))}
        </div>
      )}
    </div>
  );
}

export default memo(MessageContent);

function MessageAttachmentPreview({ attachment }: { attachment: MessageAttachment }) {
  if (attachment.kind === "image") {
    const imageAttrs = responsiveImageVariantAttrs(
      attachment.url,
      [320, 640, 960, 1280],
      "(max-width: 480px) calc(100vw - 48px), 400px",
      640,
    );
    return (
      <a href={attachment.url} target="_blank" rel="noopener noreferrer" style={styles.attachmentLink}>
        <img
          {...imageAttrs}
          alt={attachment.fileName}
          style={styles.image}
          loading="lazy"
          decoding="async"
        />
      </a>
    );
  }

  if (attachment.kind === "video") {
    return (
      <video
        controls
        preload="metadata"
        style={styles.video}
        aria-label={attachment.fileName}
      >
        <source src={attachment.url} type={attachment.contentType} />
      </video>
    );
  }

  return <FileAttachmentPreview attachment={attachment} />;
}

function codeChildrenToString(children: React.ReactNode): string {
  return Array.isArray(children)
    ? children.map((child) => codeChildrenToString(child)).join("")
    : String(children ?? "");
}

function detectPlainCodeSnippet(content: string): { html: string; language: string } | null {
  const code = content.trim();
  if (!code.includes("\n") || MARKDOWN_CODE_FENCE_RE.test(code)) return null;
  if (!looksLikeCode(code) || countCodeSignals(code) < 2) return null;
  return highlightMessageCode(code);
}

function highlightMessageCode(rawCode: string, className?: string): { html: string; language: string } {
  const code = rawCode.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n$/, "");
  const language = className?.match(LANGUAGE_CLASS_RE)?.[1];

  if (language && hljs.getLanguage(language)) {
    return {
      html: hljs.highlight(code, { language, ignoreIllegals: true }).value,
      language,
    };
  }

  if (!language && looksLikeCode(code)) {
    const result = hljs.highlightAuto(code);
    if (result.relevance >= 2) {
      return {
        html: result.value,
        language: result.language ?? "auto",
      };
    }
  }

  return {
    html: escapeHtml(code),
    language: language ?? "plaintext",
  };
}

function looksLikeCode(code: string): boolean {
  return code.includes("\n") && CODE_HINT_RE.test(code);
}

function countCodeSignals(code: string): number {
  const signals = [
    /<\?php\b|<\/?[a-z][\w:-]*(?:\s|>|\/>)/i,
    /\b(function|const|let|var|class|return|if|else|for|while|switch|import|export|from|async|await|try|catch|struct|func|package|type|interface|enum|select|insert|update|delete|where|join)\b/i,
    /[$@#]?[A-Za-z_][\w-]*\s*(?:=>|=|:)\s*["'`{[(\w]/,
    /\w+\([^)]*\)\s*[{;]/,
    /[{};]/,
  ];
  return signals.reduce((count, signal) => count + (signal.test(code) ? 1 : 0), 0);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    marginTop: "2px",
    wordBreak: "break-word",
  },
  text: {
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
  customEmoji: {
    display: "inline-block",
    width: 20,
    height: 20,
    objectFit: "contain",
    verticalAlign: "text-bottom",
    margin: "0 1px",
  },
  paragraph: {
    margin: "0 0 4px 0",
  },
  inlineCode: {
    backgroundColor: "var(--surface-2)",
    padding: "1px 4px",
    borderRadius: "var(--radius-sm)",
    fontFamily: "monospace",
    fontSize: "var(--font-size-sm)",
  },
  pre: {
    margin: "6px 0",
    padding: 0,
    background: "none",
    maxWidth: "100%",
  },
  codeBlock: {
    display: "block",
    backgroundColor: "var(--surface-1)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius)",
    color: "var(--text-normal)",
    padding: "10px 12px",
    fontFamily: "monospace",
    fontSize: "var(--font-size-sm)",
    lineHeight: 1.45,
    maxWidth: "100%",
    overflowX: "auto",
    whiteSpace: "pre",
    wordBreak: "normal",
  },
  blockquote: {
    borderLeft: "3px solid var(--accent)",
    margin: "4px 0",
    padding: "2px 12px",
    color: "var(--text-muted)",
  },
  table: {
    borderCollapse: "collapse",
    margin: "4px 0",
    fontSize: "var(--font-size-sm)",
  },
  thead: {
    backgroundColor: "var(--surface-2)",
  },
  th: {
    border: "1px solid var(--border)",
    padding: "4px 8px",
    textAlign: "left",
    fontWeight: 600,
  },
  td: {
    border: "1px solid var(--border)",
    padding: "4px 8px",
  },
  h1: {
    fontSize: "var(--font-size-xl)",
    fontWeight: 700,
    margin: "8px 0 4px 0",
  },
  h2: {
    fontSize: "var(--font-size-lg)",
    fontWeight: 700,
    margin: "6px 0 4px 0",
  },
  h3: {
    fontSize: "var(--font-size-md)",
    fontWeight: 600,
    margin: "4px 0 2px 0",
  },
  h4: {
    fontSize: "var(--font-size-md)",
    fontWeight: 600,
    margin: "4px 0 2px 0",
  },
  h5: {
    fontSize: "var(--font-size-sm)",
    fontWeight: 600,
    margin: "4px 0 2px 0",
  },
  h6: {
    fontSize: "var(--font-size-sm)",
    fontWeight: 600,
    margin: "4px 0 2px 0",
    color: "var(--text-muted)",
  },
  hr: {
    border: "none",
    borderTop: "1px solid var(--border)",
    margin: "8px 0",
  },
  ul: {
    margin: "4px 0",
    paddingLeft: "20px",
  },
  ol: {
    margin: "4px 0",
    paddingLeft: "20px",
  },
  li: {
    margin: "2px 0",
  },
  taskListItem: {
    listStyle: "none",
    margin: "2px 0",
    marginLeft: "-20px",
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
  attachmentLink: {
    display: "block",
    width: "fit-content",
    maxWidth: "100%",
  },
  attachments: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "var(--space-2)",
    marginTop: "var(--space-2)",
  },
  video: {
    display: "block",
    width: "min(480px, 100%)",
    maxHeight: 320,
    borderRadius: "var(--radius)",
    background: "black",
  },
};
