import SwiftUI
import BlabCore

struct MessageRow: View {
    let message: Message
    var users: [User] = []
    var rooms: [Room] = []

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

#Preview {
    MessageRow(message: PreviewFixtures.messagesByRoom["room_general"]![0])
        .padding()
}
