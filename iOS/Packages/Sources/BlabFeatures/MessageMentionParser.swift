import Foundation
import BlabCore

struct MessageMentionToken: Equatable {
    let prefix: Character
    let name: String
    let range: NSRange
}

enum MessageMentionParser {
    static func userMentionNames(users: [User], roles: [Role]) -> Set<String> {
        Set(
            users.map(\.username)
                + roles
                .filter { $0.mentionable && !$0.name.isEmpty }
                .map(\.name)
        )
    }

    static func channelMentionNames(rooms: [Room]) -> Set<String> {
        Set(rooms.filter { $0.type == .text }.map(\.name))
    }

    static func tokens(in content: String, prefix: Character, names: Set<String>) -> [MessageMentionToken] {
        guard !names.isEmpty else { return [] }

        var tokens: [MessageMentionToken] = []
        var searchStart = content.startIndex

        while searchStart < content.endIndex {
            guard let triggerIndex = content[searchStart...].firstIndex(of: prefix) else { break }

            if triggerIndex != content.startIndex {
                let before = content.index(before: triggerIndex)
                if !content[before].isWhitespace {
                    searchStart = content.index(after: triggerIndex)
                    continue
                }
            }

            let nameStart = content.index(after: triggerIndex)
            guard nameStart < content.endIndex else { break }

            var nameEnd = nameStart
            while nameEnd < content.endIndex, isMentionNameCharacter(content[nameEnd]) {
                nameEnd = content.index(after: nameEnd)
            }

            let name = String(content[nameStart..<nameEnd])
            guard !name.isEmpty, names.contains(name) else {
                searchStart = nameEnd
                continue
            }

            tokens.append(MessageMentionToken(
                prefix: prefix,
                name: name,
                range: NSRange(triggerIndex..<nameEnd, in: content)
            ))
            searchStart = nameEnd
        }

        return tokens
    }

    private static func isMentionNameCharacter(_ character: Character) -> Bool {
        character.isLetter || character.isNumber || character == "_" || character == "-"
    }
}
