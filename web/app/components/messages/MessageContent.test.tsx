import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageContent from "./MessageContent";
import type { User, Role, Room, Emoji } from "../../types";

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: "u1",
    username: "alice",
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeRole(overrides: Partial<Role> = {}): Role {
  return {
    id: "r1",
    name: "Admin",
    color: "#ff0000",
    icon: "",
    position: 0,
    displaySeparately: false,
    mentionable: true,
    isSystem: false,
    isEveryone: false,
    permissions: {
      manageChannels: false,
      manageServerSettings: false,
      manageRoles: false,
      manageMessages: false,
      manageEmojis: false,
    },
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeRoom(overrides: Partial<Room> = {}): Room {
  return {
    id: "room1",
    name: "general",
    type: "text",
    position: 0,
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeEmoji(overrides: Partial<Emoji> = {}): Emoji {
  return {
    id: "e1",
    name: "smile",
    imageUrl: "https://example.com/smile.png",
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("MessageContent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe("Markdown rendering", () => {
    it("renders bold text", () => {
      render(<MessageContent content="**bold text**" />);
      const strong = screen.getByText("bold text");
      expect(strong.tagName).toBe("STRONG");
    });

    it("renders italic text", () => {
      render(<MessageContent content="*italic text*" />);
      const em = screen.getByText("italic text");
      expect(em.tagName).toBe("EM");
    });

    it("renders inline code", () => {
      render(<MessageContent content="use `console.log`" />);
      const code = screen.getByText("console.log");
      expect(code.tagName).toBe("CODE");
    });

    it("renders fenced code blocks", () => {
      const { container } = render(<MessageContent content={"```js\nconst x = 1;\n```"} />);
      const code = container.querySelector(".message-code-block");
      expect(code).toBeInTheDocument();
      expect(code).toHaveTextContent("const x = 1;");
      expect(code).toHaveAttribute("data-language", "js");
      expect(code?.querySelector(".hljs-keyword")).toBeInTheDocument();
    });

    it("renders unlabelled fenced code blocks in a framed block", () => {
      const { container } = render(<MessageContent content={"```\n$hello = \"World\";\n```"} />);
      const code = container.querySelector(".message-code-block");
      expect(code).toBeInTheDocument();
      expect(code).toHaveTextContent('$hello = "World";');
    });

    it("does not wrap prose around a fenced code block as code", () => {
      const content = "Hello world\n```java\npublic static void main(String[] args) {\n  return \"hello\";\n}\n```\nWhat are we doing";
      const { container } = render(<MessageContent content={content} />);
      const code = container.querySelector(".message-code-block");

      expect(code).toBeInTheDocument();
      expect(code).toHaveTextContent("public static void main");
      expect(code).not.toHaveTextContent("Hello world");
      expect(code).not.toHaveTextContent("What are we doing");
      expect(screen.getByText("Hello world")).not.toHaveClass("message-code-block");
      expect(screen.getByText("What are we doing")).not.toHaveClass("message-code-block");
    });

    it("renders plain multiline code snippets in a framed block", () => {
      const { container } = render(<MessageContent content={"<?php\n\n$hello = \"World\";"} />);
      const code = container.querySelector(".message-code-block");
      expect(code).toBeInTheDocument();
      expect(code).toHaveTextContent("<?php");
      expect(code).toHaveTextContent('$hello = "World";');
    });

    it("renders headings", () => {
      render(<MessageContent content="# Heading 1" />);
      const h1 = screen.getByText("Heading 1");
      expect(h1.tagName).toBe("H1");
    });

    it("renders h2 and h3", () => {
      render(<MessageContent content={"## Heading 2\n\n### Heading 3"} />);
      expect(screen.getByText("Heading 2").tagName).toBe("H2");
      expect(screen.getByText("Heading 3").tagName).toBe("H3");
    });

    it("renders unordered lists", () => {
      render(<MessageContent content={"- item 1\n- item 2"} />);
      expect(screen.getByText("item 1")).toBeInTheDocument();
      expect(screen.getByText("item 2")).toBeInTheDocument();
    });

    it("renders ordered lists", () => {
      render(<MessageContent content={"1. first\n2. second"} />);
      expect(screen.getByText("first")).toBeInTheDocument();
      expect(screen.getByText("second")).toBeInTheDocument();
    });

    it("renders blockquotes", () => {
      render(<MessageContent content="> quoted text" />);
      const bq = screen.getByText("quoted text").closest("blockquote");
      expect(bq).toBeInTheDocument();
    });

    it("renders horizontal rules", () => {
      const { container } = render(<MessageContent content={"above\n\n---\n\nbelow"} />);
      expect(container.querySelector("hr")).toBeInTheDocument();
    });

    it("renders links", () => {
      render(<MessageContent content="[click here](https://example.com)" />);
      const link = screen.getByText("click here");
      expect(link.tagName).toBe("A");
      expect(link).toHaveAttribute("href", "https://example.com");
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });

    it("renders plain text without markdown as paragraphs", () => {
      render(<MessageContent content="Hello world" />);
      expect(screen.getByText("Hello world")).toBeInTheDocument();
    });
  });

  describe("GFM features", () => {
    it("renders strikethrough text", () => {
      render(<MessageContent content="~~deleted~~" />);
      const del = screen.getByText("deleted");
      expect(del.tagName).toBe("DEL");
    });

    it("renders tables", () => {
      const table = "| Name | Age |\n| --- | --- |\n| Alice | 30 |";
      const { container } = render(<MessageContent content={table} />);
      expect(container.querySelector("table")).toBeInTheDocument();
      expect(screen.getByText("Name")).toBeInTheDocument();
      expect(screen.getByText("Alice")).toBeInTheDocument();
    });

    it("renders task lists", () => {
      const { container } = render(
        <MessageContent content={"- [x] done\n- [ ] todo"} />,
      );
      const checkboxes = container.querySelectorAll('input[type="checkbox"]');
      expect(checkboxes).toHaveLength(2);
      expect(checkboxes[0]).toBeChecked();
      expect(checkboxes[1]).not.toBeChecked();
    });
  });

  describe("@mention preservation", () => {
    it("renders valid @mentions as styled buttons", () => {
      const users = [makeUser()];
      render(<MessageContent content="hey @alice check this" users={users} />);
      const mention = screen.getByRole("button", { name: "View profile for alice" });
      expect(mention).toBeInTheDocument();
      expect(mention).toHaveTextContent("@alice");
    });

    it("does not render invalid @mentions as buttons", () => {
      const users = [makeUser()];
      render(<MessageContent content="hey @unknownuser" users={users} />);
      expect(screen.queryByRole("button", { name: /View profile/ })).not.toBeInTheDocument();
      expect(screen.getByText(/@unknownuser/)).toBeInTheDocument();
    });

    it("renders mentionable role names as styled buttons", () => {
      const roles = [makeRole({ name: "Admin", mentionable: true })];
      render(<MessageContent content="hey @Admin" roles={roles} />);
      const mention = screen.getByRole("button", { name: "View profile for Admin" });
      expect(mention).toBeInTheDocument();
    });

    it("applies role color to mentions", () => {
      const roles = [makeRole({ name: "Admin", color: "#ff0000", mentionable: true })];
      render(<MessageContent content="@Admin" roles={roles} />);
      const mention = screen.getByRole("button", { name: "View profile for Admin" });
      expect(mention).toHaveStyle({ color: "#ff0000" });
    });

    it("opens user popover on mention click", async () => {
      const user = userEvent.setup();
      const users = [makeUser()];
      render(<MessageContent content="@alice" users={users} currentUserId="u2" />);

      const mention = screen.getByRole("button", { name: "View profile for alice" });
      await user.click(mention);

      // UserPopover should appear with the username
      expect(screen.getByText("alice")).toBeInTheDocument();
    });

    it("does not render @mentions inside inline code", () => {
      const users = [makeUser()];
      render(<MessageContent content="use `@alice` to mention" users={users} />);
      expect(screen.queryByRole("button", { name: "View profile for alice" })).not.toBeInTheDocument();
    });

    it("does not render @mentions inside code blocks", () => {
      const users = [makeUser()];
      render(<MessageContent content={"```\n@alice\n```"} users={users} />);
      expect(screen.queryByRole("button", { name: "View profile for alice" })).not.toBeInTheDocument();
    });
  });

  describe("custom emojis", () => {
    it("renders known :emoji_name: tokens as images", () => {
      const emojis = [makeEmoji({ name: "smile" })];
      const { container } = render(<MessageContent content="Hi :smile:" emojis={emojis} />);
      const img = container.querySelector('img[alt=":smile:"]');
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute("src", "https://example.com/smile.png");
    });

    it("keeps custom emoji images mounted across unchanged parent rerenders", () => {
      const emojis = [makeEmoji({ name: "smile" })];
      const { container, rerender } = render(<MessageContent content="Hi :smile:" emojis={emojis} />);
      const img = container.querySelector('img[alt=":smile:"]');
      expect(img).toBeInTheDocument();

      rerender(<MessageContent content="Hi :smile:" emojis={emojis} />);

      expect(container.querySelector('img[alt=":smile:"]')).toBe(img);
    });

    it("does not render unknown tokens as images", () => {
      const { container } = render(<MessageContent content="Hi :unknown_emoji:" emojis={[makeEmoji()]} />);
      const img = container.querySelector('img[alt=":unknown_emoji:"]');
      expect(img).not.toBeInTheDocument();
      expect(screen.getByText(/:unknown_emoji:/)).toBeInTheDocument();
    });
  });

  describe("#channel mention", () => {
    it("renders valid #channel as styled button", () => {
      const rooms = [makeRoom({ name: "general" })];
      render(<MessageContent content="check out #general" rooms={rooms} />);
      const btn = screen.getByRole("button", { name: "Go to channel general" });
      expect(btn).toBeInTheDocument();
      expect(btn).toHaveTextContent("general");
    });

    it("does not render invalid #nonexistent as button", () => {
      const rooms = [makeRoom({ name: "general" })];
      render(<MessageContent content="check #nonexistent" rooms={rooms} />);
      expect(screen.queryByRole("button", { name: /Go to channel/ })).not.toBeInTheDocument();
    });

    it("does not render #channel inside code blocks", () => {
      const rooms = [makeRoom({ name: "general" })];
      render(<MessageContent content={"```\n#general\n```"} rooms={rooms} />);
      expect(screen.queryByRole("button", { name: /Go to channel/ })).not.toBeInTheDocument();
    });

    it("renders channel names with hyphens", () => {
      const rooms = [makeRoom({ name: "voice-chat", type: "voice" })];
      render(<MessageContent content="join #voice-chat" rooms={rooms} />);
      const btn = screen.getByRole("button", { name: "Go to channel voice-chat" });
      expect(btn).toBeInTheDocument();
      expect(btn).toHaveTextContent("voice-chat");
    });

    it("calls onChannelClick with correct room ID on click", async () => {
      const user = userEvent.setup();
      const onChannelClick = vi.fn();
      const rooms = [makeRoom({ id: "r42", name: "general" })];
      render(<MessageContent content="#general" rooms={rooms} onChannelClick={onChannelClick} />);

      const btn = screen.getByRole("button", { name: "Go to channel general" });
      await user.click(btn);

      expect(onChannelClick).toHaveBeenCalledWith("r42");
    });

    it("renders both @mention and #channel in the same message", () => {
      const users = [makeUser()];
      const rooms = [makeRoom({ name: "general" })];
      render(<MessageContent content="hey @alice check #general" users={users} rooms={rooms} />);
      expect(screen.getByRole("button", { name: "View profile for alice" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Go to channel general" })).toBeInTheDocument();
    });
  });

  describe("Embed preservation", () => {
    it("renders YouTube embeds for YouTube URLs", () => {
      const { container } = render(
        <MessageContent content="https://www.youtube.com/watch?v=dQw4w9WgXcQ" />,
      );
      const iframe = container.querySelector("iframe");
      expect(iframe).toBeInTheDocument();
      expect(iframe?.src).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    });

    it("renders image embeds for image URLs", () => {
      const { container } = render(
        <MessageContent content="https://example.com/photo.png" />,
      );
      const img = container.querySelector('img[src="https://example.com/photo.png"]');
      expect(img).toBeInTheDocument();
    });

    it("respects MAX_EMBEDS limit", () => {
      const urls = Array.from({ length: 8 }, (_, i) =>
        `https://example.com/img${i}.png`
      ).join("\n");
      const { container } = render(<MessageContent content={urls} />);
      const images = container.querySelectorAll("img");
      expect(images.length).toBeLessThanOrEqual(5);
    });

    it("renders image attachments as previews", () => {
      const { container } = render(
        <MessageContent
          content=""
          attachments={[{
            id: "att_1",
            messageId: "msg_1",
            fileName: "photo.png",
            contentType: "image/png",
            sizeBytes: 1200,
            kind: "image",
            url: "https://example.com/photo.png",
            createdAt: "2024-01-01T00:00:00Z",
          }]}
        />,
      );
      const img = container.querySelector('img[alt="photo.png"]');
      expect(img).toBeInTheDocument();
      expect(img).toHaveAttribute("src", "https://example.com/photo.png");
    });

    it("renders video attachments as playable previews", () => {
      const { container } = render(
        <MessageContent
          content=""
          attachments={[{
            id: "att_1",
            messageId: "msg_1",
            fileName: "clip.mp4",
            contentType: "video/mp4",
            sizeBytes: 1200,
            kind: "video",
            url: "https://example.com/clip.mp4",
            createdAt: "2024-01-01T00:00:00Z",
          }]}
        />,
      );
      const video = container.querySelector("video");
      expect(video).toBeInTheDocument();
      expect(video).toHaveAttribute("aria-label", "clip.mp4");
    });

    it("renders file attachments as download prompts", () => {
      render(
        <MessageContent
          content=""
          attachments={[{
            id: "att_1",
            messageId: "msg_1",
            fileName: "report.pdf",
            contentType: "application/octet-stream",
            sizeBytes: 2048,
            kind: "file",
            url: "https://example.com/report.pdf",
            createdAt: "2024-01-01T00:00:00Z",
          }]}
        />,
      );
      const link = screen.getByRole("link", { name: /report.pdf/ });
      expect(link).toHaveAttribute("href", "https://example.com/report.pdf");
      expect(link).toHaveAttribute("download", "report.pdf");
      expect(screen.getByText(/Download file - 2 KB/)).toBeInTheDocument();
    });

    it("renders text attachments as highlighted previews with line numbers and download", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(
        "const answer = 42;\nconsole.log(answer);\n",
        { status: 200, headers: { "Content-Type": "text/plain" } },
      )));

      const { container } = render(
        <MessageContent
          content=""
          attachments={[{
            id: "att_1",
            messageId: "msg_1",
            fileName: "example.ts",
            contentType: "application/octet-stream",
            sizeBytes: 40,
            kind: "file",
            url: "https://example.com/example.ts",
            createdAt: "2024-01-01T00:00:00Z",
          }]}
        />,
      );

      const preview = await screen.findByLabelText("example.ts preview");
      expect(preview).toHaveTextContent("const answer = 42;");
      expect(preview.querySelectorAll("[data-line-number]")).toHaveLength(3);
      expect(container.querySelector(".hljs-keyword")).toBeInTheDocument();
      const download = screen.getByRole("link", { name: "Download example.ts" });
      expect(download).toHaveAttribute("href", "https://example.com/example.ts");
      expect(download).toHaveAttribute("download", "example.ts");
    });

    it("expands long text attachment previews inline", async () => {
      const user = userEvent.setup();
      vi.stubGlobal("fetch", vi.fn(async () => new Response(
        Array.from({ length: 8 }, (_, i) => `line${i + 1}`).join("\n"),
        { status: 200, headers: { "Content-Type": "text/plain" } },
      )));

      render(
        <MessageContent
          content=""
          attachments={[{
            id: "att_1",
            messageId: "msg_1",
            fileName: "long.js",
            contentType: "application/octet-stream",
            sizeBytes: 48,
            kind: "file",
            url: "https://example.com/long.js",
            createdAt: "2024-01-01T00:00:00Z",
          }]}
        />,
      );

      const preview = await screen.findByLabelText("long.js preview");
      expect(preview.querySelectorAll("[data-line-number]")).toHaveLength(6);

      await user.click(screen.getByRole("button", { name: /Click to expand inline \(8 lines\)/ }));

      expect(preview.querySelectorAll("[data-line-number]")).toHaveLength(8);
      expect(preview).toHaveTextContent("line8");
    });
  });

  describe("XSS prevention", () => {
    it("escapes script tags", () => {
      const { container } = render(
        <MessageContent content='<script>alert("xss")</script>' />,
      );
      expect(container.querySelector("script")).not.toBeInTheDocument();
      expect(container.textContent).toContain("<script>");
    });

    it("escapes img onerror", () => {
      const { container } = render(
        <MessageContent content='<img onerror="alert(1)" src="x">' />,
      );
      // react-markdown renders HTML tags as text, not as elements
      expect(container.querySelector('img[onerror]')).not.toBeInTheDocument();
    });

    it("escapes iframe tags", () => {
      const { container } = render(
        <MessageContent content='<iframe src="https://evil.com"></iframe>' />,
      );
      // Should not have rendered a raw iframe (only our YouTube ones)
      const iframes = container.querySelectorAll("iframe");
      expect(iframes).toHaveLength(0);
    });

    it("escapes javascript: links", () => {
      const { container } = render(
        <MessageContent content='[click](javascript:alert(1))' />,
      );
      const links = container.querySelectorAll("a");
      links.forEach((link) => {
        expect(link.getAttribute("href")).not.toMatch(/^javascript:/i);
      });
    });
  });

  describe("Markdown image suppression", () => {
    it("does not render markdown image syntax", () => {
      const { container } = render(
        <MessageContent content="![alt text](https://example.com/image.png)" />,
      );
      // The img component override returns null, so no <img> inside the markdown area
      // But the URL is still picked up by the embed pipeline
      const markdownDiv = container.querySelector(".message-content > div");
      const mdImages = markdownDiv?.querySelectorAll("img");
      expect(mdImages?.length ?? 0).toBe(0);
    });
  });
});
