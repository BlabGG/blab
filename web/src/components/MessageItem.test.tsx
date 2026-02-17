import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MessageItem from "./MessageItem";
import type { Message, User, Role } from "../types";

vi.mock("./MessageContent", () => ({
  default: ({ content }: { content: string }) => <span data-testid="content">{content}</span>,
}));

vi.mock("./Avatar", () => ({
  default: ({ user }: { user: User }) => <span data-testid="avatar">{user.username}</span>,
}));

vi.mock("emoji-picker-react", () => ({
  default: ({ onEmojiClick }: { onEmojiClick: (d: { emoji: string }) => void }) => (
    <button data-testid="emoji-picker" onClick={() => onEmojiClick({ emoji: "🎉" })}>
      pick
    </button>
  ),
  Theme: { DARK: "dark" },
}));

const baseMsg: Message = {
  id: "m1",
  roomId: "r1",
  content: "Hello world",
  username: "alice",
  userId: "u1",
  createdAt: "2024-01-01T12:00:00Z",
};

const users: User[] = [
  { id: "u1", username: "alice", createdAt: "", roles: [{ id: "role_1", name: "Admin", color: "#ff0000", icon: "⭐", position: 0 }] },
  { id: "u2", username: "bob", createdAt: "" },
];

const sender = users[0];

const testRoles: Role[] = [
  {
    id: "role_1", name: "Admin", color: "#ff0000", icon: "⭐", position: 0,
    displaySeparately: true, mentionable: false, isSystem: false, isEveryone: false, createdAt: "",
    permissions: { manageChannels: true, manageServerSettings: true, manageRoles: true, manageMessages: true },
  },
];

describe("MessageItem", () => {
  it("displays username, timestamp, and content", () => {
    render(
      <MessageItem
        msg={baseMsg}
        sender={sender}
        currentUserId="u2"
        showUnreadSeparator={false}
        users={users}
        onToggleReaction={vi.fn()}
        onUsernameClick={vi.fn()}
      />,
    );

    expect(screen.getAllByText(/alice/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId("content")).toHaveTextContent("Hello world");
  });

  it("renders reaction chips with correct counts", () => {
    const msg: Message = {
      ...baseMsg,
      reactions: [{ emoji: "👍", count: 2, userIds: ["u1", "u2"] }],
    };

    render(
      <MessageItem
        msg={msg}
        sender={sender}
        currentUserId="u1"
        showUnreadSeparator={false}
        users={users}
        onToggleReaction={vi.fn()}
        onUsernameClick={vi.fn()}
      />,
    );

    expect(screen.getByText("👍")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("calls onToggleReaction when reaction chip is clicked", async () => {
    const onToggle = vi.fn();
    const msg: Message = {
      ...baseMsg,
      reactions: [{ emoji: "👍", count: 1, userIds: ["u2"] }],
    };

    render(
      <MessageItem
        msg={msg}
        sender={sender}
        currentUserId="u1"
        showUnreadSeparator={false}
        users={users}
        onToggleReaction={onToggle}
        onUsernameClick={vi.fn()}
      />,
    );

    await userEvent.click(screen.getByText("👍").closest("button")!);
    expect(onToggle).toHaveBeenCalledWith("m1", "👍");
  });

  it("shows unread separator when showUnreadSeparator is true", () => {
    render(
      <MessageItem
        msg={baseMsg}
        sender={sender}
        currentUserId="u2"
        showUnreadSeparator={true}
        users={users}
        onToggleReaction={vi.fn()}
        onUsernameClick={vi.fn()}
      />,
    );

    expect(screen.getByText("unread")).toBeInTheDocument();
  });

  it("applies role color to username", () => {
    render(
      <MessageItem
        msg={baseMsg}
        sender={sender}
        currentUserId="u2"
        showUnreadSeparator={false}
        users={users}
        roles={testRoles}
        onToggleReaction={vi.fn()}
        onUsernameClick={vi.fn()}
      />,
    );

    const usernameEl = screen.getAllByText(/alice/).find(
      (el) => el.style.color === "rgb(255, 0, 0)",
    );
    expect(usernameEl).toBeTruthy();
  });

  it("shows role icon after username", () => {
    render(
      <MessageItem
        msg={baseMsg}
        sender={sender}
        currentUserId="u2"
        showUnreadSeparator={false}
        users={users}
        roles={testRoles}
        onToggleReaction={vi.fn()}
        onUsernameClick={vi.fn()}
      />,
    );

    expect(screen.getByText(/⭐/)).toBeInTheDocument();
  });

  it("shows delete button on hover when canManageMessages is true", async () => {
    const onDelete = vi.fn();

    render(
      <MessageItem
        msg={baseMsg}
        sender={sender}
        currentUserId="u2"
        showUnreadSeparator={false}
        users={users}
        canManageMessages={true}
        onToggleReaction={vi.fn()}
        onUsernameClick={vi.fn()}
        onDeleteMessage={onDelete}
      />,
    );

    await userEvent.hover(screen.getByTestId("content").closest("[style]")!);
    const deleteBtn = screen.queryByLabelText("Delete message");
    expect(deleteBtn).toBeInTheDocument();
  });

  it("calls onDeleteMessage when delete button is clicked", async () => {
    const onDelete = vi.fn();

    render(
      <MessageItem
        msg={baseMsg}
        sender={sender}
        currentUserId="u1"
        showUnreadSeparator={false}
        users={users}
        canManageMessages={true}
        onToggleReaction={vi.fn()}
        onUsernameClick={vi.fn()}
        onDeleteMessage={onDelete}
      />,
    );

    await userEvent.hover(screen.getByTestId("content").closest("[style]")!);
    await userEvent.click(screen.getByLabelText("Delete message"));
    expect(onDelete).toHaveBeenCalledWith("m1");
  });
});
