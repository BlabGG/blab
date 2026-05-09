import { useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import hljs from "highlight.js/lib/common";
import { ChevronDownIcon, DocumentArrowDownIcon } from "@heroicons/react/24/outline";
import type { MessageAttachment } from "../../types";

const COLLAPSED_LINE_COUNT = 6;
const MAX_TEXT_PREVIEW_BYTES = 256 * 1024;

const TEXT_EXTENSIONS = new Set([
  "astro", "babelrc", "bash", "bat", "c", "caddyfile", "cc", "cfg", "cmd", "conf",
  "config", "cpp", "cs", "css", "csv", "cxx", "diff", "dockerfile", "editorconfig",
  "env", "erb", "eslintignore", "eslintrc", "fish", "gitattributes", "gitignore",
  "go", "graphql", "h", "hbs", "hpp", "htm", "html", "ini", "java", "js", "json",
  "jsonc", "jsonl", "jsx", "kt", "kts", "less", "lock", "log", "lua", "m",
  "makefile", "markdown", "md", "mdown", "mjs", "mm", "patch", "php", "plist",
  "prettierignore", "prettierrc", "properties", "proto", "ps1", "py", "rb", "rs",
  "sass", "scala", "scss", "sh", "sql", "svelte", "swift", "toml", "ts", "tsx",
  "tsv", "txt", "vue", "xml", "yaml", "yml", "zsh",
]);

const TEXT_FILENAMES = new Set([
  "Caddyfile",
  "Dockerfile",
  "Gemfile",
  "Makefile",
  "Procfile",
  "go.mod",
  "go.sum",
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
]);

const BINARY_EXTENSIONS = new Set([
  "7z", "a", "aac", "ai", "apk", "app", "avi", "avif", "bin", "bmp", "bz2", "class",
  "dmg", "doc", "docx", "dylib", "eot", "exe", "flac", "gif", "gz", "heic", "ico",
  "iso", "jar", "jpeg", "jpg", "m4a", "m4v", "mov", "mp3", "mp4", "mpeg", "mpg",
  "o", "ogg", "otf", "pdf", "png", "ppt", "pptx", "psd", "rar", "sqlite", "sqlite3",
  "tar", "tif", "tiff", "ttf", "wav", "webm", "webp", "woff", "woff2", "xls", "xlsx",
  "zip",
]);

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  bash: "bash",
  c: "c",
  cc: "cpp",
  cpp: "cpp",
  cs: "csharp",
  css: "css",
  diff: "diff",
  dockerfile: "dockerfile",
  go: "go",
  graphql: "graphql",
  h: "cpp",
  hpp: "cpp",
  htm: "xml",
  html: "xml",
  ini: "ini",
  java: "java",
  js: "javascript",
  json: "json",
  jsonc: "json",
  jsonl: "json",
  jsx: "javascript",
  kt: "kotlin",
  kts: "kotlin",
  less: "less",
  lua: "lua",
  makefile: "makefile",
  mjs: "javascript",
  patch: "diff",
  php: "php",
  plist: "xml",
  ps1: "powershell",
  py: "python",
  rb: "ruby",
  rs: "rust",
  scss: "scss",
  sh: "bash",
  sql: "sql",
  swift: "swift",
  toml: "ini",
  ts: "typescript",
  tsx: "typescript",
  vue: "xml",
  xml: "xml",
  yaml: "yaml",
  yml: "yaml",
  zsh: "bash",
};

const LANGUAGE_BY_FILENAME: Record<string, string> = {
  Caddyfile: "nginx",
  Dockerfile: "dockerfile",
  Makefile: "makefile",
  "go.mod": "go",
  "go.sum": "go",
  "package-lock.json": "json",
  "pnpm-lock.yaml": "yaml",
  "yarn.lock": "yaml",
};

type PreviewState =
  | { status: "loading" }
  | { status: "ready"; text: string; truncated: boolean }
  | { status: "unavailable" };

export default function FileAttachmentPreview({ attachment }: { attachment: MessageAttachment }) {
  const shouldTryPreview = shouldAttemptTextPreview(attachment);
  const preview = useTextAttachmentPreview(attachment, shouldTryPreview);
  const [expanded, setExpanded] = useState(false);

  if (!shouldTryPreview || preview.status === "unavailable") {
    return <FileDownloadAttachment attachment={attachment} />;
  }

  if (preview.status === "loading") {
    return (
      <div style={styles.previewWrapper}>
        <PreviewHeader attachment={attachment} />
        <div style={styles.previewFrame}>
          <div style={styles.previewMessage}>Loading preview...</div>
        </div>
      </div>
    );
  }

  const language = getAttachmentLanguage(attachment);
  return (
    <HighlightedTextPreview
      attachment={attachment}
      text={preview.text}
      language={language}
      truncated={preview.truncated}
      expanded={expanded}
      onToggleExpanded={() => setExpanded((value) => !value)}
    />
  );
}

export function FileDownloadAttachment({ attachment }: { attachment: MessageAttachment }) {
  return (
    <a
      href={attachment.url}
      download={attachment.fileName}
      target="_blank"
      rel="noopener noreferrer"
      style={styles.fileAttachment}
    >
      <DocumentArrowDownIcon style={styles.fileIcon} />
      <span style={styles.fileMeta}>
        <span style={styles.fileName}>{attachment.fileName}</span>
        <span style={styles.fileSubtext}>Download file - {formatFileSize(attachment.sizeBytes)}</span>
      </span>
    </a>
  );
}

function PreviewHeader({ attachment, expanded, canExpand, onToggleExpanded }: {
  attachment: MessageAttachment;
  expanded?: boolean;
  canExpand?: boolean;
  onToggleExpanded?: () => void;
}) {
  const title = (
    <>
      <span style={styles.previewTitleText}>{attachment.fileName}</span>
      {canExpand && (
        <ChevronDownIcon
          aria-hidden="true"
          style={{
            ...styles.previewChevron,
            transform: expanded ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      )}
    </>
  );

  return (
    <div style={styles.previewHeader}>
      {canExpand ? (
        <button
          type="button"
          style={styles.previewTitleButton}
          aria-expanded={expanded}
          onClick={onToggleExpanded}
        >
          {title}
        </button>
      ) : (
        <span style={styles.previewTitle}>{title}</span>
      )}
      <a
        href={attachment.url}
        download={attachment.fileName}
        target="_blank"
        rel="noopener noreferrer"
        style={styles.previewDownloadButton}
        aria-label={`Download ${attachment.fileName}`}
        title="Download"
      >
        <DocumentArrowDownIcon style={styles.previewDownloadIcon} />
      </a>
    </div>
  );
}

function HighlightedTextPreview({
  attachment,
  text,
  language,
  truncated,
  expanded,
  onToggleExpanded,
}: {
  attachment: MessageAttachment;
  text: string;
  language?: string;
  truncated: boolean;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const highlightedLines = useMemo(
    () => highlightPreviewLines(text, language),
    [text, language],
  );
  const lineCount = highlightedLines.length;
  const canExpand = lineCount > COLLAPSED_LINE_COUNT;
  const visibleLines = expanded || !canExpand
    ? highlightedLines
    : highlightedLines.slice(0, COLLAPSED_LINE_COUNT);

  return (
    <div style={styles.previewWrapper}>
      <PreviewHeader
        attachment={attachment}
        expanded={expanded}
        canExpand={canExpand}
        onToggleExpanded={onToggleExpanded}
      />
      <div style={styles.previewFrame}>
        <pre className="file-code-preview" style={styles.previewCode} aria-label={`${attachment.fileName} preview`}>
          {visibleLines.map((line, index) => (
            <span key={index} style={styles.previewLine}>
              <span aria-hidden="true" data-line-number={index + 1} style={styles.previewLineNumber}>
                {index + 1}
              </span>
              <code
                style={styles.previewLineCode}
                dangerouslySetInnerHTML={{ __html: line || "\u200b" }}
              />
            </span>
          ))}
        </pre>
        {!expanded && canExpand && (
          <button
            type="button"
            style={styles.expandButton}
            onClick={onToggleExpanded}
          >
            Click to expand inline ({formatLineCount(lineCount)}{truncated ? ", partial preview" : ""})
          </button>
        )}
      </div>
      {truncated && (
        <div style={styles.previewNotice}>
          Previewing the first {formatFileSize(MAX_TEXT_PREVIEW_BYTES)}. Download for the complete file.
        </div>
      )}
    </div>
  );
}

function useTextAttachmentPreview(attachment: MessageAttachment, shouldFetch: boolean): PreviewState {
  const attachmentId = attachment.id;
  const attachmentSizeBytes = attachment.sizeBytes;
  const attachmentUrl = attachment.url;
  const [preview, setPreview] = useState<PreviewState>(
    shouldFetch ? { status: "loading" } : { status: "unavailable" },
  );

  useEffect(() => {
    if (!shouldFetch) {
      setPreview({ status: "unavailable" });
      return;
    }

    let active = true;
    const controller = new AbortController();

    setPreview({ status: "loading" });
    void loadTextPreview({ sizeBytes: attachmentSizeBytes, url: attachmentUrl }, controller.signal)
      .then((result) => {
        if (!active) return;
        if (!result) {
          setPreview({ status: "unavailable" });
          return;
        }
        setPreview({ status: "ready", text: result.text, truncated: result.truncated });
      })
      .catch(() => {
        if (active) setPreview({ status: "unavailable" });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [attachmentId, attachmentSizeBytes, attachmentUrl, shouldFetch]);

  return preview;
}

async function loadTextPreview(
  attachment: Pick<MessageAttachment, "sizeBytes" | "url">,
  signal: AbortSignal,
): Promise<{ text: string; truncated: boolean } | null> {
  const headers: HeadersInit = {};
  if (attachment.sizeBytes > MAX_TEXT_PREVIEW_BYTES) {
    headers.Range = `bytes=0-${MAX_TEXT_PREVIEW_BYTES - 1}`;
  }

  const response = await fetch(attachment.url, { headers, signal });
  if (!response.ok && response.status !== 206) return null;

  const { bytes, truncated } = await readPreviewBytes(response, MAX_TEXT_PREVIEW_BYTES);
  if (bytes.length === 0 || looksBinary(bytes)) return null;

  const encoding = detectTextEncoding(bytes);
  const text = new TextDecoder(encoding).decode(bytes);
  if (hasTooManyReplacementCharacters(text)) return null;

  return {
    text: text.split("\u0000").join(""),
    truncated: truncated || attachment.sizeBytes > MAX_TEXT_PREVIEW_BYTES,
  };
}

async function readPreviewBytes(
  response: Response,
  maxBytes: number,
): Promise<{ bytes: Uint8Array; truncated: boolean }> {
  if (!response.body) {
    const data = new Uint8Array(await response.arrayBuffer());
    if (data.byteLength > maxBytes) {
      return { bytes: data.slice(0, maxBytes), truncated: true };
    }
    return { bytes: data, truncated: false };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  let truncated = false;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - received;
      if (value.byteLength > remaining) {
        chunks.push(value.slice(0, remaining));
        received += remaining;
        truncated = true;
        await reader.cancel();
        break;
      }

      chunks.push(value);
      received += value.byteLength;
      if (received >= maxBytes) {
        truncated = true;
        await reader.cancel();
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes, truncated };
}

function shouldAttemptTextPreview(attachment: MessageAttachment): boolean {
  if (attachment.kind !== "file") return false;

  const contentType = normalizeContentType(attachment.contentType);
  const extension = getFileExtension(attachment.fileName);
  if (BINARY_EXTENSIONS.has(extension)) return false;
  if (TEXT_EXTENSIONS.has(extension) || TEXT_FILENAMES.has(attachment.fileName)) return true;
  if (contentType.startsWith("text/")) return true;
  if (isKnownTextContentType(contentType)) return true;

  return contentType === "" || contentType === "application/octet-stream";
}

function isKnownTextContentType(contentType: string): boolean {
  return [
    "application/javascript",
    "application/json",
    "application/ld+json",
    "application/sql",
    "application/toml",
    "application/typescript",
    "application/x-httpd-php",
    "application/x-javascript",
    "application/x-sh",
    "application/x-yaml",
    "application/xhtml+xml",
    "application/xml",
    "application/yaml",
    "image/svg+xml",
  ].includes(contentType) || contentType.endsWith("+json") || contentType.endsWith("+xml");
}

function highlightPreviewLines(text: string, language?: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  let html: string;

  if (language && language !== "plaintext" && hljs.getLanguage(language)) {
    html = hljs.highlight(normalized, { language, ignoreIllegals: true }).value;
  } else if (!language) {
    html = hljs.highlightAuto(normalized).value;
  } else {
    html = escapeHtml(normalized);
  }

  return html.split("\n");
}

function getAttachmentLanguage(attachment: MessageAttachment): string | undefined {
  const byFilename = LANGUAGE_BY_FILENAME[attachment.fileName];
  if (byFilename && hljs.getLanguage(byFilename)) return byFilename;

  const extension = getFileExtension(attachment.fileName);
  if (extension === "txt" || extension === "log" || extension === "csv" || extension === "tsv") {
    return "plaintext";
  }

  const language = LANGUAGE_BY_EXTENSION[extension];
  if (language && hljs.getLanguage(language)) return language;
  return undefined;
}

function looksBinary(bytes: Uint8Array): boolean {
  if (hasUnicodeBom(bytes)) return false;

  const length = Math.min(bytes.length, 8192);
  let suspicious = 0;
  for (let index = 0; index < length; index++) {
    const byte = bytes[index];
    if (byte === 0) return true;
    const isAllowedControl = byte === 7 || byte === 8 || byte === 9 || byte === 10 || byte === 12 || byte === 13 || byte === 27;
    if (byte < 32 && !isAllowedControl) suspicious++;
  }
  return suspicious / Math.max(length, 1) > 0.01;
}

function detectTextEncoding(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  return "utf-8";
}

function hasUnicodeBom(bytes: Uint8Array): boolean {
  return (
    (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    || (bytes[0] === 0xff && bytes[1] === 0xfe)
    || (bytes[0] === 0xfe && bytes[1] === 0xff)
  );
}

function hasTooManyReplacementCharacters(text: string): boolean {
  const matches = text.match(/\ufffd/g);
  return Boolean(matches && matches.length / Math.max(text.length, 1) > 0.03);
}

function getFileExtension(fileName: string): string {
  const lower = fileName.toLowerCase();
  const dot = lower.lastIndexOf(".");
  if (dot < 0 || dot === lower.length - 1) return lower;
  return lower.slice(dot + 1);
}

function normalizeContentType(value: string): string {
  return value.toLowerCase().split(";")[0]?.trim() ?? "";
}

function formatLineCount(count: number): string {
  return `${count.toLocaleString()} ${count === 1 ? "line" : "lines"}`;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex++;
  }
  const precision = value >= 10 || unitIndex === 0 || Number.isInteger(value) ? 0 : 1;
  return `${value.toFixed(precision)} ${units[unitIndex]}`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const styles: Record<string, CSSProperties> = {
  previewWrapper: {
    width: "min(760px, 100%)",
    maxWidth: "100%",
  },
  previewHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "var(--space-2)",
    marginBottom: 4,
    minWidth: 0,
  },
  previewTitle: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
    color: "var(--text-secondary)",
    fontSize: "var(--font-size-sm)",
    fontWeight: 600,
  },
  previewTitleButton: {
    border: "none",
    background: "transparent",
    color: "var(--text-secondary)",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    minWidth: 0,
    padding: 0,
    font: "inherit",
    fontSize: "var(--font-size-sm)",
    fontWeight: 600,
    cursor: "pointer",
  },
  previewTitleText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  previewChevron: {
    width: 16,
    height: 16,
    flexShrink: 0,
    transition: "transform var(--motion-fast) var(--ease-standard)",
  },
  previewDownloadButton: {
    width: 30,
    height: 30,
    borderRadius: "var(--radius-sm)",
    border: "1px solid var(--border)",
    background: "var(--surface-1)",
    color: "var(--text-secondary)",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  previewDownloadIcon: {
    width: 18,
    height: 18,
  },
  previewFrame: {
    position: "relative",
    maxWidth: "100%",
    overflowX: "auto",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius)",
    background: "var(--surface-1)",
    boxShadow: "var(--control-inset-shadow)",
  },
  previewCode: {
    display: "table",
    minWidth: "100%",
    margin: 0,
    padding: "10px 0",
    color: "var(--text-normal)",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, \"Liberation Mono\", monospace",
    fontSize: "var(--font-size-sm)",
    lineHeight: 1.55,
    tabSize: 2,
  },
  previewLine: {
    display: "table-row",
  },
  previewLineNumber: {
    display: "table-cell",
    width: 48,
    padding: "0 10px 0 12px",
    color: "var(--text-subtle)",
    textAlign: "right",
    userSelect: "none",
    borderRight: "1px solid var(--divider-subtle)",
  },
  previewLineCode: {
    display: "table-cell",
    padding: "0 16px",
    whiteSpace: "pre",
    minWidth: "100%",
  },
  expandButton: {
    position: "absolute",
    left: "50%",
    top: "50%",
    transform: "translate(-50%, -50%)",
    border: "none",
    borderRadius: 999,
    padding: "6px 14px",
    background: "rgba(20, 22, 28, 0.82)",
    color: "white",
    font: "inherit",
    fontSize: "var(--font-size-sm)",
    fontWeight: 600,
    cursor: "pointer",
    boxShadow: "var(--shadow-1)",
    whiteSpace: "nowrap",
  },
  previewMessage: {
    padding: "var(--space-4)",
    color: "var(--text-muted)",
    fontSize: "var(--font-size-sm)",
  },
  previewNotice: {
    marginTop: 4,
    color: "var(--text-muted)",
    fontSize: "var(--font-size-xs)",
  },
  fileAttachment: {
    display: "flex",
    alignItems: "center",
    gap: "var(--space-3)",
    maxWidth: "min(420px, 100%)",
    padding: "var(--space-3)",
    border: "1px solid var(--border)",
    borderRadius: "var(--radius-sm)",
    background: "var(--surface-1)",
    color: "var(--text-normal)",
    textDecoration: "none",
  },
  fileIcon: {
    width: 24,
    height: 24,
    flexShrink: 0,
    color: "var(--accent)",
  },
  fileMeta: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  fileName: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: "var(--font-size-sm)",
    fontWeight: 600,
  },
  fileSubtext: {
    color: "var(--text-muted)",
    fontSize: "var(--font-size-xs)",
  },
};
