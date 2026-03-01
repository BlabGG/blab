import { useState } from "react";
import { render, screen } from "@testing-library/react";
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
    </>
  );
}

describe("MentionAutocomplete custom emoji rendering", () => {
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

  it("still converts unicode shortcodes immediately", async () => {
    const user = userEvent.setup();

    render(<Harness />);
    const editor = screen.getByRole("textbox");
    await user.click(editor);
    await user.type(editor, ":smile:");

    expect(screen.getByTestId("value")).toHaveTextContent("😄");
  });
});
