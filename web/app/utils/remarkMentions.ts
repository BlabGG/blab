import type { Plugin } from "unified";
import type { Root, Text, PhrasingContent } from "mdast";
import { visit } from "unist-util-visit";

export interface MentionNode {
  type: "mention";
  children: [{ type: "text"; value: string }];
  data: { hName: "mention"; hProperties: { "data-username": string } };
}

export interface ChannelMentionNode {
  type: "channelMention";
  children: [{ type: "text"; value: string }];
  data: { hName: "channelMention"; hProperties: { "data-channel-name": string } };
}

declare module "mdast" {
  interface PhrasingContentMap {
    mention: MentionNode;
    channelMention: ChannelMentionNode;
  }
}

const MENTION_RE = /@(\w+)/g;

export function remarkMentions(validNames: Set<string>, validChannelNames?: Set<string>): Plugin<[], Root> {
  // Sort channel names by length descending for greedy matching
  const sortedChannelNames = validChannelNames
    ? [...validChannelNames].sort((a, b) => b.length - a.length)
    : [];

  return () => (tree: Root) => {
    visit(tree, "text", (node: Text, index, parent) => {
      if (!parent || index == null) return;
      // Don't process text inside code blocks or inline code
      if (parent.type === "code" || parent.type === "inlineCode") return;

      const value = node.value;
      const children: PhrasingContent[] = [];
      let lastIndex = 0;

      // Build a list of all matches (both @mentions and #channel mentions) sorted by position
      const matches: Array<{ start: number; end: number; type: "mention" | "channelMention"; name: string }> = [];

      // Find @mentions
      for (const match of value.matchAll(MENTION_RE)) {
        const username = match[1];
        if (!validNames.has(username)) continue;
        matches.push({
          start: match.index!,
          end: match.index! + match[0].length,
          type: "mention",
          name: username,
        });
      }

      // Find #channel mentions using greedy longest-match
      if (sortedChannelNames.length > 0) {
        for (let i = 0; i < value.length; i++) {
          if (value[i] !== "#") continue;
          const rest = value.slice(i + 1);
          for (const channelName of sortedChannelNames) {
            if (rest.length < channelName.length) continue;
            const candidate = rest.slice(0, channelName.length);
            if (candidate.toLowerCase() !== channelName.toLowerCase()) continue;
            // Check word boundary after match (end of string, space, or punctuation)
            const afterIdx = i + 1 + channelName.length;
            if (afterIdx < value.length && /\w/.test(value[afterIdx])) continue;
            // Check this doesn't overlap with an existing match
            const overlaps = matches.some((m) => i < m.end && afterIdx > m.start);
            if (overlaps) break;
            matches.push({
              start: i,
              end: afterIdx,
              type: "channelMention",
              name: channelName,
            });
            break; // greedy: take the longest match and move on
          }
        }
      }

      // Sort matches by start position
      matches.sort((a, b) => a.start - b.start);

      for (const match of matches) {
        if (match.start < lastIndex) continue; // skip overlapping

        if (match.start > lastIndex) {
          children.push({ type: "text", value: value.slice(lastIndex, match.start) });
        }

        if (match.type === "mention") {
          children.push({
            type: "mention",
            children: [{ type: "text", value: `@${match.name}` }],
            data: {
              hName: "mention",
              hProperties: { "data-username": match.name },
            },
          } as unknown as PhrasingContent);
        } else {
          children.push({
            type: "channelMention",
            children: [{ type: "text", value: match.name }],
            data: {
              hName: "channelMention",
              hProperties: { "data-channel-name": match.name },
            },
          } as unknown as PhrasingContent);
        }

        lastIndex = match.end;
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
