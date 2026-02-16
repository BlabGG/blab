import { useState, useEffect } from "react";
import { fetchLinkPreview } from "../api/client";
import type { LinkPreviewData } from "../api/client";
import { logError } from "../utils/logger";

interface Props {
  url: string;
}

export default function LinkPreview({ url }: Props) {
  const [data, setData] = useState<LinkPreviewData | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchLinkPreview(url)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => logError("LinkPreview.fetch", e));
    return () => {
      cancelled = true;
    };
  }, [url]);

  if (!data || (!data.title && !data.description)) return null;

  const hostname = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  })();

  return (
    <a href={url} target="_blank" rel="noopener noreferrer" style={styles.card}>
      {data.image && (
        <img src={data.image} alt="" style={styles.thumb} loading="lazy" />
      )}
      <div style={styles.body}>
        {data.title && <div style={styles.title}>{data.title}</div>}
        {data.description && (
          <div style={styles.description}>{data.description}</div>
        )}
        <div style={styles.hostname}>{hostname}</div>
      </div>
    </a>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    display: "flex",
    gap: 12,
    padding: 12,
    marginTop: 6,
    background: "var(--bg-secondary)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius)",
    textDecoration: "none",
    color: "inherit",
    maxWidth: "min(480px, 100%)",
    overflow: "hidden",
  },
  thumb: {
    width: 80,
    height: 80,
    objectFit: "cover",
    borderRadius: 4,
    flexShrink: 0,
  },
  body: {
    display: "flex",
    flexDirection: "column",
    gap: 2,
    minWidth: 0,
    overflow: "hidden",
  },
  title: {
    fontWeight: 600,
    fontSize: 14,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  description: {
    fontSize: 13,
    color: "var(--text-secondary)",
    display: "-webkit-box",
    WebkitLineClamp: 2,
    WebkitBoxOrient: "vertical",
    overflow: "hidden",
  },
  hostname: {
    fontSize: 12,
    color: "var(--text-secondary)",
    marginTop: "auto",
  },
};
