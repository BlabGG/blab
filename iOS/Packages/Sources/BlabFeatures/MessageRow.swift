import SwiftUI
import BlabCore

struct MessageRow: View {
    let message: Message
    var users: [User] = []
    var rooms: [Room] = []
    var currentUserID: String = ""
    var emojis: [Emoji] = []
    var emojiImageCache: EmojiImageCache?
    var onToggleReaction: ((String) -> Void)?
    var onAddReaction: (() -> Void)?
    var onPresentActions: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(message.username)
                    .font(.headline)
                Text(formattedTimestamp)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            renderedContent
                .font(.body)
            if !message.reactions.isEmpty {
                ReactionBar(
                    reactions: message.reactions,
                    currentUserID: currentUserID,
                    emojis: emojis,
                    onToggleReaction: onToggleReaction,
                    onAddReaction: onAddReaction
                )
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(.quinary)
        )
        .contentShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .onLongPressGesture {
            onPresentActions?()
        }
    }

    private enum ContentSegment {
        case text(String)
        case emoji(String) // emoji name without colons
    }

    private var renderedContent: Text {
        let segments = parseSegments(message.content)

        // Fast path: no custom emojis found, use existing markdown+mention rendering
        if segments.count == 1, case .text = segments[0] {
            return renderMarkdownText(message.content)
        }

        var result = Text("")
        for segment in segments {
            switch segment {
            case .text(let string):
                if !string.isEmpty {
                    result = result + renderMarkdownText(string)
                }
            case .emoji(let name):
                if let emojiText = emojiImageCache?.emojiText(named: name) {
                    result = result + emojiText
                } else {
                    result = result + Text(":\(name):")
                }
            }
        }
        return result
    }

    private func renderMarkdownText(_ string: String) -> Text {
        guard var attributed = try? AttributedString(
            markdown: string,
            options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        ) else {
            return Text(string)
        }

        let validUsernames = Set(users.map(\.username))
        let validChannelNames = Set(rooms.filter { $0.type == .text }.map(\.name))

        styleMentions(in: &attributed, prefix: "@", validNames: validUsernames)
        styleMentions(in: &attributed, prefix: "#", validNames: validChannelNames)

        return Text(attributed)
    }

    private func parseSegments(_ content: String) -> [ContentSegment] {
        let emojiNames = Set(emojis.map(\.name))
        guard !emojiNames.isEmpty else { return [.text(content)] }

        var segments: [ContentSegment] = []
        var current = content.startIndex

        while let colonStart = content[current...].firstIndex(of: ":") {
            let nameStart = content.index(after: colonStart)
            guard nameStart < content.endIndex else { break }

            // Scan for valid emoji name characters
            var nameEnd = nameStart
            while nameEnd < content.endIndex {
                let c = content[nameEnd]
                if c.isLetter || c.isNumber || c == "_" || c == "-" {
                    nameEnd = content.index(after: nameEnd)
                } else {
                    break
                }
            }

            // Must have at least one char and a closing colon
            if nameEnd > nameStart, nameEnd < content.endIndex, content[nameEnd] == ":" {
                let name = String(content[nameStart..<nameEnd])
                if emojiNames.contains(name) {
                    // Emit preceding text
                    if current < colonStart {
                        segments.append(.text(String(content[current..<colonStart])))
                    }
                    segments.append(.emoji(name))
                    current = content.index(after: nameEnd)
                    continue
                }
            }

            // Not a valid emoji, advance past this colon
            let next = content.index(after: colonStart)
            if current < next {
                segments.append(.text(String(content[current..<next])))
            }
            current = next
        }

        // Remaining text
        if current < content.endIndex {
            segments.append(.text(String(content[current...])))
        }

        // Coalesce: if no emoji segments were found, return single text
        if segments.allSatisfy({ if case .text = $0 { return true } else { return false } }) {
            return [.text(content)]
        }

        return segments
    }

    private func styleMentions(in attributed: inout AttributedString, prefix: String, validNames: Set<String>) {
        let plain = String(attributed.characters)
        var searchStart = plain.startIndex

        while searchStart < plain.endIndex {
            guard let triggerIndex = plain[searchStart...].firstIndex(of: prefix.first!) else { break }

            // Trigger must be at start or preceded by whitespace
            if triggerIndex != plain.startIndex {
                let before = plain.index(before: triggerIndex)
                if !plain[before].isWhitespace { searchStart = plain.index(after: triggerIndex); continue }
            }

            let nameStart = plain.index(after: triggerIndex)
            guard nameStart < plain.endIndex else { break }

            var nameEnd = nameStart
            while nameEnd < plain.endIndex && (plain[nameEnd].isLetter || plain[nameEnd].isNumber || plain[nameEnd] == "_" || plain[nameEnd] == "-") {
                nameEnd = plain.index(after: nameEnd)
            }

            let name = String(plain[nameStart..<nameEnd])
            guard !name.isEmpty, validNames.contains(name) else {
                searchStart = nameEnd
                continue
            }

            let attrStart = AttributedString.Index(triggerIndex, within: attributed)!
            let attrEnd = AttributedString.Index(nameEnd, within: attributed)!
            attributed[attrStart..<attrEnd].foregroundColor = .accentColor
            attributed[attrStart..<attrEnd].font = .body.weight(.medium)
            searchStart = nameEnd
        }
    }

    private var formattedTimestamp: String {
        let calendar = Calendar.current
        let date = message.createdAt

        if calendar.isDateInToday(date) {
            return date.formatted(date: .omitted, time: .shortened)
        } else if calendar.isDateInYesterday(date) {
            return "Yesterday \(date.formatted(date: .omitted, time: .shortened))"
        } else {
            return date.formatted(.dateTime.month(.abbreviated).day().hour().minute())
        }
    }
}

// MARK: - Reaction Bar

private struct ReactionBar: View {
    let reactions: [Reaction]
    let currentUserID: String
    let emojis: [Emoji]
    var onToggleReaction: ((String) -> Void)?
    var onAddReaction: (() -> Void)?

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(reactions, id: \.emoji) { reaction in
                    ReactionChip(
                        reaction: reaction,
                        isHighlighted: reaction.userIDs.contains(currentUserID),
                        emojis: emojis
                    )
                    .onTapGesture { onToggleReaction?(reaction.emoji) }
                }
                Button {
                    onAddReaction?()
                } label: {
                    Image(systemName: "face.smiling")
                        .font(.caption)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 4)
                        .background(Capsule().fill(.quaternary))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.top, 2)
    }
}

private struct ReactionChip: View {
    let reaction: Reaction
    let isHighlighted: Bool
    let emojis: [Emoji]

    var body: some View {
        HStack(spacing: 4) {
            if reaction.emoji.hasPrefix(":"), reaction.emoji.hasSuffix(":") {
                let name = String(reaction.emoji.dropFirst().dropLast())
                if let custom = emojis.first(where: { $0.name == name }),
                   let url = URL(string: custom.imageUrl) {
                    AsyncImage(url: url) { image in
                        image.resizable().scaledToFit()
                    } placeholder: {
                        Text(reaction.emoji).font(.caption2)
                    }
                    .frame(width: 16, height: 16)
                } else {
                    Text(reaction.emoji).font(.caption2)
                }
            } else {
                Text(reaction.emoji).font(.caption2)
            }
            Text("\(reaction.count)")
                .font(.caption2.weight(.medium))
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(
            Capsule().fill(isHighlighted ? AnyShapeStyle(Color.accentColor.opacity(0.2)) : AnyShapeStyle(.quaternary))
        )
        .overlay(
            Capsule().strokeBorder(isHighlighted ? Color.accentColor : Color.clear, lineWidth: 1)
        )
    }
}

#Preview {
    MessageRow(message: PreviewFixtures.messagesByRoom["room_general"]![0])
        .padding()
}
