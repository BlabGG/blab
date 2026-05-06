import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageItem from "./MessageItem";
import type { Message, User } from "../../types";

// Mock emoji-picker-react to avoid heavy dependency in tests
vi.mock("emoji-picker-react", () => ({
  __esModule: true,
  default: ({ onEmojiClick }: { onEmojiClick: (data: { emoji: string }) => void }) => (
    <div data-testid="emoji-picker">
      <button onClick={() => onEmojiClick({ emoji: "thumbsup" })}>Pick Emoji</button>
    </div>
  ),
  Theme: { DARK: "dark" },
}));

function makeMessage(overrides: Partial<Message> = {}): Message {
  return {
    id: "msg1",
    roomId: "room1",
    userId: "u1",
    username: "alice",
    content: "Hello world",
    createdAt: "2024-01-15T12:00:00Z",
    ...overrides,
  };
}

function makeSender(overrides: Partial<User> = {}): User {
  return {
    id: "u1",
    username: "alice",
    createdAt: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

const defaultProps = {
  msg: makeMessage(),
  sender: makeSender(),
  currentUserId: "u2",
  showUnreadSeparator: false,
  users: [makeSender()],
  rooms: [],
  onToggleReaction: vi.fn(),
  onUsernameClick: vi.fn(),
};

describe("MessageItem", () => {
  it("renders the message username", () => {
    render(<MessageItem {...defaultProps} />);
    expect(screen.getByText("alice")).toBeInTheDocument();
  });

  it("renders the message content", () => {
    render(<MessageItem {...defaultProps} />);
    expect(screen.getByText("Hello world")).toBeInTheDocument();
  });

  it("renders the timestamp", () => {
    render(<MessageItem {...defaultProps} />);
    // The timestamp format depends on locale, just check something is rendered
    const timestamp = new Date("2024-01-15T12:00:00Z").toLocaleTimeString();
    expect(screen.getByText(timestamp)).toBeInTheDocument();
  });

  it("shows unread separator when showUnreadSeparator is true", () => {
    render(<MessageItem {...defaultProps} showUnreadSeparator />);
    expect(screen.getByText("unread")).toBeInTheDocument();
  });

  it("does not show unread separator by default", () => {
    render(<MessageItem {...defaultProps} />);
    expect(screen.queryByText("unread")).not.toBeInTheDocument();
  });

  it("renders reactions when present", () => {
    const msg = makeMessage({
      reactions: [
        { emoji: "thumbsup", count: 2, userIds: ["u1", "u2"] },
      ],
    });
    render(<MessageItem {...defaultProps} msg={msg} />);
    expect(screen.getByText("thumbsup")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("calls onToggleReaction when a reaction chip is clicked", async () => {
    const user = userEvent.setup();
    const onToggleReaction = vi.fn();
    const msg = makeMessage({
      reactions: [
        { emoji: "heart", count: 1, userIds: ["u1"] },
      ],
    });
    render(
      <MessageItem {...defaultProps} msg={msg} onToggleReaction={onToggleReaction} />,
    );

    await user.click(screen.getByText("heart").closest("button")!);
    expect(onToggleReaction).toHaveBeenCalledWith("msg1", "heart");
  });

  it("calls onUsernameClick when username is clicked", async () => {
    const user = userEvent.setup();
    const onUsernameClick = vi.fn();
    render(
      <MessageItem {...defaultProps} onUsernameClick={onUsernameClick} />,
    );

    await user.click(screen.getByText("alice"));
    expect(onUsernameClick).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: "u1", username: "alice" }),
    );
  });

  it("shows hover actions (delete + reaction) on mouse enter for own messages", async () => {
    const user = userEvent.setup();
    const onDeleteMessage = vi.fn();
    render(
      <MessageItem
        {...defaultProps}
        currentUserId="u1"
        onDeleteMessage={onDeleteMessage}
      />,
    );

    // Hover over the message container
    const messageWrapper = screen.getByText("Hello world").closest("[style]")!;
    await user.hover(messageWrapper);

    expect(screen.getByLabelText("Delete message")).toBeInTheDocument();
    expect(screen.getByLabelText("Add reaction")).toBeInTheDocument();
  });

  it("does not show delete button for other users' messages without manage permission", async () => {
    const user = userEvent.setup();
    render(
      <MessageItem
        {...defaultProps}
        currentUserId="u2"
        canManageMessages={false}
        onDeleteMessage={vi.fn()}
      />,
    );

    const messageWrapper = screen.getByText("Hello world").closest("[style]")!;
    await user.hover(messageWrapper);

    expect(screen.queryByLabelText("Delete message")).not.toBeInTheDocument();
  });

  it("shows delete button for other users' messages with manage permission", async () => {
    const user = userEvent.setup();
    render(
      <MessageItem
        {...defaultProps}
        currentUserId="u2"
        canManageMessages
        onDeleteMessage={vi.fn()}
      />,
    );

    const messageWrapper = screen.getByText("Hello world").closest("[style]")!;
    await user.hover(messageWrapper);

    expect(screen.getByLabelText("Delete message")).toBeInTheDocument();
  });

  it("applies role color to username when sender has colored role", () => {
    const sender = makeSender({
      roles: [{ id: "r1", name: "Admin", color: "#ff0000", icon: "", position: 0 }],
    });
    render(<MessageItem {...defaultProps} sender={sender} />);
    const usernameEl = screen.getByText("alice");
    expect(usernameEl).toHaveStyle({ color: "#ff0000" });
  });

  it("appends role icon to username when sender has one", () => {
    const sender = makeSender({
      roles: [{ id: "r1", name: "Admin", color: "", icon: "crown", position: 0 }],
    });
    render(<MessageItem {...defaultProps} sender={sender} />);
    const usernameEl = screen.getByText("alice");
    expect(usernameEl).toBeInTheDocument();
    expect(usernameEl.querySelector('[title="crown"]')).toBeInTheDocument();
  });
});
