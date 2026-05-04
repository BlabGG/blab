import type { Break, PhrasingContent, Root, Text } from "mdast";
import type { Plugin } from "unified";
import { visit } from "unist-util-visit";

type ParentWithPhrasingChildren = {
  children: PhrasingContent[];
};

function hasPhrasingChildren(parent: unknown): parent is ParentWithPhrasingChildren {
  return typeof parent === "object"
    && parent !== null
    && Array.isArray((parent as { children?: unknown }).children);
}

export const remarkLineBreaks: Plugin<[], Root> = () => (tree) => {
  visit(tree, "text", (node: Text, index, parent) => {
    if (index == null || !hasPhrasingChildren(parent) || !node.value.includes("\n")) return;

    const replacement: PhrasingContent[] = [];
    const lines = node.value.split("\n");

    lines.forEach((line, lineIndex) => {
      if (lineIndex > 0) {
        replacement.push({ type: "break" } satisfies Break);
      }
      if (line.length > 0) {
        replacement.push({ type: "text", value: line });
      }
    });

    parent.children.splice(index, 1, ...replacement);
    return index + replacement.length;
  });
};
