import SwiftUI
import BlabCore

struct MessageRow: View {
    let message: Message
    var users: [User] = []
    var rooms: [Room] = []
    var currentUserID: String = ""
    var emojis: [Emoji] = []
    var onToggleReaction: ((String) -> Void)?
    var onAddReaction: (() -> Void)?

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
    }

    private var renderedContent: Text {
        guard var attributed = try? AttributedString(
            markdown: message.content,
            options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        ) else {
            return Text(message.content)
        }

        let validUsernames = Set(users.map(\.username))
        let validChannelNames = Set(rooms.filter { $0.type == .text }.map(\.name))

        styleMentions(in: &attributed, prefix: "@", validNames: validUsernames)
        styleMentions(in: &attributed, prefix: "#", validNames: validChannelNames)

        return Text(attributed)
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
