import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MentionAutocomplete from "./MentionAutocomplete";
import type { Emoji } from "../../types";

function Harness({ emojis = [] }: { emojis?: Emoji[] }) {
  const [value, setValue] = useState("");
  return (
    <>
      <MentionAutocomplete
        value={value}
        onChange={setValue}
        onSubmit={() => {}}
        users={[]}
        roles={[]}
        rooms={[]}
        emojis={emojis}
      />
      <div data-testid="value">{value}</div>
      <pre data-testid="raw-value">{value}</pre>
    </>
  );
}

describe("MentionAutocomplete custom emoji rendering", () => {
  it("shows emoji typeahead suggestions while typing :shortcode", async () => {
    const user = userEvent.setup();

    render(<Harness />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":smi");

    expect(screen.getByText(":smile:")).toBeInTheDocument();
  });

  it("inserts selected custom emoji suggestion as token", async () => {
    const user = userEvent.setup();
    const emojis: Emoji[] = [
      {
        id: "e1",
        name: "party_parrot",
        imageUrl: "https://example.com/party_parrot.png",
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    render(<Harness emojis={emojis} />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":par");
    await user.click(screen.getByText(":party_parrot:"));

    expect(screen.getByTestId("value")).toHaveTextContent(":party_parrot:");
    const rendered = editor.querySelector('img[data-emoji-token=":party_parrot:"]');
    expect(rendered).toBeInTheDocument();
  });

  it("inserts selected unicode emoji suggestion as unicode", async () => {
    const user = userEvent.setup();

    render(<Harness />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":smi");
    await user.click(screen.getByText(":smile:"));

    expect(screen.getByTestId("value")).toHaveTextContent("😄");
  });

  it("renders known custom emoji tokens as inline images while preserving token text", async () => {
    const user = userEvent.setup();
    const emojis: Emoji[] = [
      {
        id: "e1",
        name: "party_parrot",
        imageUrl: "https://example.com/party_parrot.png",
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    render(<Harness emojis={emojis} />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":party_parrot:");

    expect(screen.getByTestId("value")).toHaveTextContent(":party_parrot:");
    const rendered = editor.querySelector('img[data-emoji-token=":party_parrot:"]');
    expect(rendered).toBeInTheDocument();
    expect(rendered).toHaveAttribute("src", "https://example.com/party_parrot.png");
  });

  it("keeps rendered custom emoji mounted while typing after it", async () => {
    const user = userEvent.setup();
    const emojis: Emoji[] = [
      {
        id: "e1",
        name: "party_parrot",
        imageUrl: "https://example.com/party_parrot.png",
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    render(<Harness emojis={emojis} />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":party_parrot:");

    const rendered = editor.querySelector('img[data-emoji-token=":party_parrot:"]');
    expect(rendered).toBeInTheDocument();

    await user.type(editor, " hello");

    expect(screen.getByTestId("value")).toHaveTextContent(":party_parrot: hello");
    expect(editor.querySelector('img[data-emoji-token=":party_parrot:"]')).toBe(rendered);
  });

  it("backspace deletes a rendered custom emoji token", async () => {
    const user = userEvent.setup();
    const emojis: Emoji[] = [
      {
        id: "e1",
        name: "party_parrot",
        imageUrl: "https://example.com/party_parrot.png",
        createdAt: "2024-01-01T00:00:00Z",
      },
    ];

    render(<Harness emojis={emojis} />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":party_parrot:");
    await user.keyboard("{Backspace}");

    expect(screen.getByTestId("value")).toHaveTextContent("");
    const rendered = editor.querySelector('img[data-emoji-token=":party_parrot:"]');
    expect(rendered).not.toBeInTheDocument();
  });

  it("still converts unicode shortcodes immediately", async () => {
    const user = userEvent.setup();

    render(<Harness />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":smile:");

    expect(screen.getByTestId("value")).toHaveTextContent("😄");
  });

  it("preserves pasted fenced code block content", async () => {
    const user = userEvent.setup();
    const text = "Hello world\n```java\npublic static void main(int[] a): void {\n  return \"hello\";\n}\n```\nWhat are we doing";

    render(<Harness />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.paste(text);

    expect(screen.getByTestId("raw-value").textContent).toBe(text);
  });

  it("preserves line breaks from block-based editable DOM", () => {
    const text = "Hello world\n```java\npublic static void main(int[] a): void {\n  return \"hello\";\n}\n```\nWhat are we doing";

    render(<Harness />);
    const editor = screen.getByRole("textbox");
    editor.innerHTML = [
      "<div>Hello world</div>",
      "<div>```java</div>",
      "<div>public static void main(int[] a): void {</div>",
      "<div>  return &quot;hello&quot;;</div>",
      "<div>}</div>",
      "<div>```</div>",
      "<div>What are we doing</div>",
    ].join("");

    fireEvent.input(editor);

    expect(screen.getByTestId("raw-value").textContent).toBe(text);
  });
});
