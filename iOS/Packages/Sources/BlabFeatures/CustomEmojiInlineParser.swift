import Foundation
import BlabCore

enum CustomEmojiInlineSegment: Equatable {
    case text(String)
    case emoji(String)
}

enum CustomEmojiInlineParser {
    static func parse(_ content: String, emojis: [Emoji]) -> [CustomEmojiInlineSegment] {
        parse(content, emojiNames: Set(emojis.map(\.name)))
    }

    static func parse(_ content: String, emojiNames: Set<String>) -> [CustomEmojiInlineSegment] {
        guard !emojiNames.isEmpty else { return [.text(content)] }

        var segments: [CustomEmojiInlineSegment] = []
        var current = content.startIndex

        while let colonStart = content[current...].firstIndex(of: ":") {
            let nameStart = content.index(after: colonStart)
            guard nameStart < content.endIndex else { break }

            var nameEnd = nameStart
            while nameEnd < content.endIndex, isEmojiNameCharacter(content[nameEnd]) {
                nameEnd = content.index(after: nameEnd)
            }

            if nameEnd > nameStart, nameEnd < content.endIndex, content[nameEnd] == ":" {
                let name = String(content[nameStart..<nameEnd])
                if emojiNames.contains(name) {
                    if current < colonStart {
                        segments.append(.text(String(content[current..<colonStart])))
                    }
                    segments.append(.emoji(name))
                    current = content.index(after: nameEnd)
                    continue
                }
            }

            let next = content.index(after: colonStart)
            if current < next {
                segments.append(.text(String(content[current..<next])))
            }
            current = next
        }

        if current < content.endIndex {
            segments.append(.text(String(content[current...])))
        }

        if segments.allSatisfy({ segment in
            if case .text = segment { return true }
            return false
        }) {
            return [.text(content)]
        }

        return segments
    }

    private static func isEmojiNameCharacter(_ character: Character) -> Bool {
        character.isLetter || character.isNumber || character == "_" || character == "-"
    }
}
