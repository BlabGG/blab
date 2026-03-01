import type { Plugin } from "unified";
import type { Root, Text, PhrasingContent } from "mdast";
import { visit } from "unist-util-visit";

export interface CustomEmojiNode {
  type: "customEmoji";
  children: [{ type: "text"; value: string }];
  data: {
    hName: "customEmoji";
    hProperties: { "data-emoji-name": string; "data-emoji-url": string };
  };
}

declare module "mdast" {
  interface PhrasingContentMap {
    customEmoji: CustomEmojiNode;
  }
}

const TOKEN_RE = /:([a-z0-9_]{2,32}):/g;

function isBoundary(ch: string | undefined): boolean {
  if (!ch) return true;
  return !/[a-zA-Z0-9_]/.test(ch);
}

export function remarkCustomEmojis(emojiByName: Map<string, string>): Plugin<[], Root> {
  return () => (tree: Root) => {
    visit(tree, "text", (node: Text, index, parent) => {
      if (!parent || index == null) return;
      if (parent.type === "code" || parent.type === "inlineCode") return;

      const value = node.value;
      const children: PhrasingContent[] = [];
      let lastIndex = 0;

      for (const match of value.matchAll(TOKEN_RE)) {
        const full = match[0];
        const name = match[1];
        const start = match.index!;
        const end = start + full.length;
        const url = emojiByName.get(name);
        if (!url) continue;

        const before = start > 0 ? value[start - 1] : undefined;
        const after = end < value.length ? value[end] : undefined;
        if (!isBoundary(before) || !isBoundary(after)) {
          continue;
        }

        if (start > lastIndex) {
          children.push({ type: "text", value: value.slice(lastIndex, start) });
        }
        children.push({
          type: "customEmoji",
          children: [{ type: "text", value: full }],
          data: {
            hName: "customEmoji",
            hProperties: {
              "data-emoji-name": name,
              "data-emoji-url": url,
            },
          },
        } as unknown as PhrasingContent);
        lastIndex = end;
      }

      if (children.length === 0) return;
      if (lastIndex < value.length) {
        children.push({ type: "text", value: value.slice(lastIndex) });
      }

      parent.children.splice(index, 1, ...children);
      return index + children.length;
    });
  };
}
