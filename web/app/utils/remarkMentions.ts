import type { Plugin } from "unified";
import type { Root, Text, PhrasingContent } from "mdast";
import { visit } from "unist-util-visit";

export interface MentionNode {
  type: "mention";
  children: [{ type: "text"; value: string }];
  data: { hName: "mention"; hProperties: { "data-username": string } };
}

declare module "mdast" {
  interface PhrasingContentMap {
    mention: MentionNode;
  }
}

const MENTION_RE = /@(\w+)/g;

export function remarkMentions(validNames: Set<string>): Plugin<[], Root> {
  return () => (tree: Root) => {
    visit(tree, "text", (node: Text, index, parent) => {
      if (!parent || index == null) return;
      // Don't process text inside code blocks or inline code
      if (parent.type === "code" || parent.type === "inlineCode") return;

      const value = node.value;
      const children: PhrasingContent[] = [];
      let lastIndex = 0;

      for (const match of value.matchAll(MENTION_RE)) {
        const username = match[1];
        const start = match.index!;

        if (!validNames.has(username)) continue;

        if (start > lastIndex) {
          children.push({ type: "text", value: value.slice(lastIndex, start) });
        }

        children.push({
          type: "mention",
          children: [{ type: "text", value: `@${username}` }],
          data: {
            hName: "mention",
            hProperties: { "data-username": username },
          },
        } as unknown as PhrasingContent);

        lastIndex = start + match[0].length;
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
