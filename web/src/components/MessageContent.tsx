import LinkPreview from "./LinkPreview";

const URL_REGEX = /(https?:\/\/[^\s<>'")\]]+)/g;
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
  type: "text" | "url";
  value: string;
}

function parseContent(content: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;

  for (const match of content.matchAll(URL_REGEX)) {
    const index = match.index!;
    if (index > lastIndex) {
      segments.push({ type: "text", value: content.slice(lastIndex, index) });
    }
    segments.push({ type: "url", value: match[0] });
    lastIndex = index + match[0].length;
  }

  if (lastIndex < content.length) {
    segments.push({ type: "text", value: content.slice(lastIndex) });
  }

  return segments;
}

interface Props {
  content: string;
}

export default function MessageContent({ content }: Props) {
  const segments = parseContent(content);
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

  return (
    <div style={styles.wrapper}>
      <div style={styles.text}>
        {segments.map((seg, i) =>
          seg.type === "text" ? (
            <span key={i}>{seg.value}</span>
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
    marginTop: 2,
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
  youtubeContainer: {
    maxWidth: 480,
    marginTop: 6,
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
    maxWidth: 400,
    maxHeight: 300,
    borderRadius: "var(--radius)",
    marginTop: 6,
    display: "block",
  },
};
