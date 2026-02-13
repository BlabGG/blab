import LinkPreview from "./LinkPreview";

const URL_REGEX = /(https?:\/\/[^\s<>'")\]]+)/g;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg)(\?[^\s]*)?$/i;
const MAX_EMBEDS = 5;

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
  const imageUrls = urls.filter((u) => IMAGE_EXT.test(u));
  const linkUrls = urls.filter((u) => !IMAGE_EXT.test(u));
  const embedCount = Math.min(imageUrls.length + linkUrls.length, MAX_EMBEDS);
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
  image: {
    maxWidth: 400,
    maxHeight: 300,
    borderRadius: "var(--radius)",
    marginTop: 6,
    display: "block",
  },
};
