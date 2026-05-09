import Foundation
import SwiftUI
import BlabCore
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

struct MessageRow: View {
    let message: Message
    var sender: User? = nil
    var users: [User] = []
    var rooms: [Room] = []
    var roles: [Role] = []
    var serverBaseURL: URL?
    var currentUserID: String = ""
    var emojis: [Emoji] = []
    var emojiImageCache: EmojiImageCache?
    var onToggleReaction: ((String) -> Void)?
    var onAddReaction: (() -> Void)?
    var onTapUserMention: ((User) -> Void)?
    var onTapChannelMention: ((Room) -> Void)?
    var onPresentActions: (() -> Void)?

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            UserAvatar(user: displaySender, size: 34, baseURL: serverBaseURL)
                .padding(.top, 2)

            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(message.username)
                        .font(.headline)
                    Text(formattedTimestamp)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if !message.content.isEmpty {
                    renderedContent
                        .font(.body)
                        .environment(\.openURL, OpenURLAction { url in
                            handleMentionURL(url)
                        })
                }
                if !message.attachments.isEmpty {
                    MessageAttachmentsView(attachments: message.attachments, serverBaseURL: serverBaseURL)
                        .padding(.top, message.content.isEmpty ? 2 : 6)
                }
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
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onLongPressGesture {
            onPresentActions?()
        }
    }

    private var displaySender: User {
        sender
            ?? users.first { $0.id == message.userID }
            ?? User(id: message.userID, username: message.username, createdAt: message.createdAt)
    }

    private enum ContentSegment {
        case text(String)
        case emoji(String) // emoji name without colons
    }

    private enum MentionLink {
        static let scheme = "blab-mention"
        static let userHost = "user"
        static let channelHost = "channel"

        static func userURL(id: String) -> URL? {
            url(host: userHost, id: id)
        }

        static func channelURL(id: String) -> URL? {
            url(host: channelHost, id: id)
        }

        private static func url(host: String, id: String) -> URL? {
            var components = URLComponents()
            components.scheme = scheme
            components.host = host
            components.path = "/" + id
            return components.url
        }
    }

    @ViewBuilder
    private var renderedContent: some View {
        let blocks = MessageContentParser.parse(message.content)

        if blocks.count == 1, case .prose(let string) = blocks[0] {
            renderedInlineContent(string)
        } else {
            VStack(alignment: .leading, spacing: 6) {
                ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                    switch block {
                    case .prose(let string):
                        if !string.isEmpty {
                            renderedInlineContent(string)
                        }
                    case .code(let snippet):
                        MessageCodeBlockView(snippet: snippet)
                    }
                }
            }
        }
    }

    private func renderedInlineContent(_ content: String) -> Text {
        let segments = parseSegments(content)

        // Fast path: no custom emojis found, use existing markdown+mention rendering
        if segments.count == 1, case .text = segments[0] {
            return renderMarkdownText(content)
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

        var userLinks: [String: URL] = [:]
        for user in users {
            userLinks[user.username] = MentionLink.userURL(id: user.id)
        }
        let mentionStyles = MessageMentionStyler.stylesByName(users: users, roles: roles)

        var channelLinks: [String: URL] = [:]
        for room in rooms where room.type == .text {
            channelLinks[room.name] = MentionLink.channelURL(id: room.id)
        }

        linkMentions(
            in: &attributed,
            prefix: "@",
            linksByName: userLinks,
            stylesByName: mentionStyles,
            defaultStyle: MessageMentionStyler.defaultStyle
        )
        linkMentions(in: &attributed, prefix: "#", linksByName: channelLinks)

        return Text(attributed)
    }

    private func handleMentionURL(_ url: URL) -> OpenURLAction.Result {
        guard url.scheme == MentionLink.scheme else {
            return .systemAction
        }

        guard let host = url.host,
              let id = url.pathComponents.dropFirst().first?.removingPercentEncoding
        else {
            return .handled
        }

        switch host {
        case MentionLink.userHost:
            if let user = users.first(where: { $0.id == id }) {
                onTapUserMention?(user)
            }
        case MentionLink.channelHost:
            if let room = rooms.first(where: { $0.id == id && $0.type == .text }) {
                onTapChannelMention?(room)
            }
        default:
            break
        }

        return .handled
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

    private func linkMentions(
        in attributed: inout AttributedString,
        prefix: String,
        linksByName: [String: URL],
        stylesByName: [String: MessageMentionStyle] = [:],
        defaultStyle: MessageMentionStyle? = nil
    ) {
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
            let url = linksByName[name]
            let style = stylesByName[name] ?? (url == nil ? nil : defaultStyle)
            guard !name.isEmpty, url != nil || style != nil else {
                searchStart = nameEnd
                continue
            }

            let attrStart = AttributedString.Index(triggerIndex, within: attributed)!
            let attrEnd = AttributedString.Index(nameEnd, within: attributed)!
            attributed[attrStart..<attrEnd].link = url
            if let style {
                attributed[attrStart..<attrEnd].foregroundColor = style.foregroundColor
                attributed[attrStart..<attrEnd].backgroundColor = style.backgroundColor
            } else {
                attributed[attrStart..<attrEnd].foregroundColor = .accentColor
            }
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

struct MessageMentionStyle {
    let foregroundColor: Color
    let backgroundColor: Color
}

enum MessageMentionStyler {
    static let defaultStyle = MessageMentionStyle(
        foregroundColor: .accentColor,
        backgroundColor: .accentColor.opacity(0.13)
    )

    static func stylesByName(users: [User], roles: [Role]) -> [String: MessageMentionStyle] {
        var styles: [String: MessageMentionStyle] = [:]
        let names = Set(
            users.map(\.username)
                + roles
                .filter { $0.mentionable && !$0.name.isEmpty }
                .map(\.name)
        )

        for name in names {
            guard let color = mentionColorHex(for: name, users: users, roles: roles) else { continue }
            styles[name] = style(hex: color)
        }

        return styles
    }

    static func mentionColorHex(for name: String, users: [User], roles: [Role]) -> String? {
        let matchingRoles = roles
            .filter { $0.mentionable && $0.name == name && !$0.color.isEmpty }
            .sorted { $0.position < $1.position }
        if let roleColor = matchingRoles.first?.color {
            return roleColor
        }

        guard let user = users.first(where: { $0.username == name }) else { return nil }
        return user.roles
            .filter { !$0.color.isEmpty }
            .sorted { $0.position < $1.position }
            .first?
            .color
    }

    private static func style(hex: String) -> MessageMentionStyle {
        guard let color = Color(blabMentionHex: hex) else {
            return defaultStyle
        }
        return MessageMentionStyle(
            foregroundColor: color,
            backgroundColor: color.opacity(0.13)
        )
    }
}

private extension Color {
    init?(blabMentionHex hex: String) {
        var normalized = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if normalized.hasPrefix("#") {
            normalized.removeFirst()
        }
        guard normalized.count == 6, let value = UInt64(normalized, radix: 16) else {
            return nil
        }

        self.init(
            red: Double((value >> 16) & 0xff) / 255.0,
            green: Double((value >> 8) & 0xff) / 255.0,
            blue: Double(value & 0xff) / 255.0
        )
    }
}

struct MessageCodeSnippet: Equatable {
    let code: String
    let language: String?
}

enum MessageContentBlock: Equatable {
    case prose(String)
    case code(MessageCodeSnippet)
}

enum MessageContentParser {
    static func parse(_ content: String) -> [MessageContentBlock] {
        let normalized = content
            .replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
        let trimmed = normalized.trimmingCharacters(in: .whitespacesAndNewlines)

        if shouldTreatAsPlainCode(trimmed) {
            return [.code(MessageCodeSnippet(code: trimmed, language: nil))]
        }

        var blocks: [MessageContentBlock] = []
        var proseBuffer: [String] = []
        let lines = normalized.components(separatedBy: "\n")
        var index = 0

        while index < lines.count {
            let line = lines[index]
            if let openingFence = parseOpeningFence(line) {
                flushProse(&proseBuffer, into: &blocks)
                index += 1

                var codeLines: [String] = []
                while index < lines.count {
                    let candidate = lines[index]
                    if isClosingFence(candidate, marker: openingFence.marker) {
                        break
                    }
                    codeLines.append(candidate)
                    index += 1
                }

                if index < lines.count {
                    index += 1
                }

                blocks.append(.code(MessageCodeSnippet(
                    code: codeLines.joined(separator: "\n"),
                    language: openingFence.language
                )))
            } else {
                proseBuffer.append(line)
                index += 1
            }
        }

        flushProse(&proseBuffer, into: &blocks)
        return blocks.isEmpty ? [.prose(content)] : blocks
    }

    static func shouldTreatAsPlainCode(_ content: String) -> Bool {
        guard content.contains("\n"),
              !content.hasPrefix("```"),
              !content.hasPrefix("~~~")
        else { return false }
        guard !content.components(separatedBy: "\n").contains(where: { parseOpeningFence($0) != nil }) else {
            return false
        }

        return looksLikeCode(content) && codeSignalCount(in: content) >= 2
    }

    static func looksLikeCode(_ content: String) -> Bool {
        codeSignalCount(in: content) > 0
    }

    private static func flushProse(_ proseBuffer: inout [String], into blocks: inout [MessageContentBlock]) {
        guard !proseBuffer.isEmpty else { return }
        let prose = proseBuffer.joined(separator: "\n")
        if !prose.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            blocks.append(.prose(prose))
        }
        proseBuffer.removeAll(keepingCapacity: true)
    }

    private static func parseOpeningFence(_ line: String) -> (marker: String, language: String?)? {
        let trimmedLeading = line.drop(while: { $0 == " " })
        guard line.count - trimmedLeading.count <= 3 else { return nil }
        guard trimmedLeading.hasPrefix("```") || trimmedLeading.hasPrefix("~~~") else { return nil }

        let markerCharacter = trimmedLeading.first!
        var markerEnd = trimmedLeading.startIndex
        while markerEnd < trimmedLeading.endIndex, trimmedLeading[markerEnd] == markerCharacter {
            markerEnd = trimmedLeading.index(after: markerEnd)
        }

        let marker = String(trimmedLeading[..<markerEnd])
        guard marker.count >= 3 else { return nil }

        let info = trimmedLeading[markerEnd...].trimmingCharacters(in: .whitespaces)
        let language = info
            .split(whereSeparator: \.isWhitespace)
            .first
            .map(String.init)
            .flatMap(normalizedLanguage)
        return (marker, language)
    }

    private static func isClosingFence(_ line: String, marker: String) -> Bool {
        let trimmedLeading = line.drop(while: { $0 == " " })
        guard line.count - trimmedLeading.count <= 3 else { return false }
        guard trimmedLeading.hasPrefix(marker) else { return false }
        return trimmedLeading.dropFirst(marker.count).allSatisfy(\.isWhitespace)
    }

    private static func normalizedLanguage(_ raw: String) -> String? {
        let language = raw
            .trimmingCharacters(in: CharacterSet(charactersIn: "`~").union(.whitespacesAndNewlines))
            .lowercased()
        return language.isEmpty ? nil : language
    }

    private static func codeSignalCount(in content: String) -> Int {
        [
            #"<\?php\b|<\/?[a-z][\w:-]*(?:\s|>|/>)"#,
            #"\b(function|const|let|var|class|return|if|else|for|while|switch|import|export|from|async|await|try|catch|struct|func|package|type|interface|enum|select|insert|update|delete|where|join|guard|case|break|continue|throw|throws)\b"#,
            #"[$@#]?[A-Za-z_][\w-]*\s*(?:=>|=|:)\s*["'`{[(\w]"#,
            #"\w+\([^)]*\)\s*[{;]"#,
            #"[{};]"#,
        ].reduce(0) { count, pattern in
            count + (content.range(of: pattern, options: [.regularExpression, .caseInsensitive]) == nil ? 0 : 1)
        }
    }
}

enum MessageCodeHighlighter {
    static func highlightedString(for snippet: MessageCodeSnippet) -> AttributedString {
        var attributed = AttributedString(snippet.code)
        guard shouldHighlight(snippet) else { return attributed }

        apply(pattern: #"\b(function|const|let|var|class|return|if|else|for|while|switch|import|export|from|async|await|try|catch|struct|func|package|type|interface|enum|select|insert|update|delete|where|join|guard|case|break|continue|throw|throws|public|private|internal|static|final|protocol|extension|nil|true|false)\b"#, color: .purple, to: &attributed)
        apply(pattern: #"\b\d+(?:\.\d+)?\b"#, color: .orange, to: &attributed)
        apply(pattern: #"\b[A-Za-z_]\w*(?=\s*\()"#, color: .cyan, to: &attributed)
        apply(pattern: #"[$@][A-Za-z_][\w-]*"#, color: .pink, to: &attributed)
        apply(pattern: #"<\?php\b|\?>"#, color: .indigo, to: &attributed)
        apply(pattern: #"("([^"\\]|\\.)*"|'([^'\\]|\\.)*'|`([^`\\]|\\.)*`)"#, color: .green, to: &attributed)
        apply(pattern: #"(//[^\n]*|#[^\n]*|/\*[\s\S]*?\*/)"#, color: .secondary, to: &attributed)

        return attributed
    }

    static func shouldHighlight(_ snippet: MessageCodeSnippet) -> Bool {
        if let language = snippet.language, language != "text", language != "txt", language != "plaintext" {
            return true
        }
        return MessageContentParser.looksLikeCode(snippet.code)
    }

    private static func apply(pattern: String, color: Color, to attributed: inout AttributedString) {
        let plain = String(attributed.characters)
        guard let regex = try? NSRegularExpression(pattern: pattern) else { return }
        let matches = regex.matches(in: plain, range: NSRange(plain.startIndex..., in: plain))

        for match in matches {
            guard let stringRange = Range(match.range, in: plain),
                  let start = AttributedString.Index(stringRange.lowerBound, within: attributed),
                  let end = AttributedString.Index(stringRange.upperBound, within: attributed)
            else { continue }

            attributed[start..<end].foregroundColor = color
        }
    }
}

private struct MessageCodeBlockView: View {
    let snippet: MessageCodeSnippet

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            Text(MessageCodeHighlighter.highlightedString(for: snippet))
                .font(.system(.subheadline, design: .monospaced))
                .textSelection(.enabled)
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.quaternary, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 10, style: .continuous)
                .stroke(.separator.opacity(0.24), lineWidth: 1)
        }
        .accessibilityLabel("Code block")
    }
}

private struct MessageAttachmentsView: View {
    let attachments: [MessageAttachment]
    let serverBaseURL: URL?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ForEach(attachments) { attachment in
                MessageAttachmentPreview(attachment: attachment, serverBaseURL: serverBaseURL)
            }
        }
    }
}

private struct MessageAttachmentPreview: View {
    let attachment: MessageAttachment
    let serverBaseURL: URL?

    private var resolvedURL: URL? {
        guard let rawURL = URL(string: attachment.url) else { return nil }
        if rawURL.scheme != nil {
            return rawURL
        }
        guard let serverBaseURL else { return rawURL }
        return URL(string: rawURL.relativeString, relativeTo: serverBaseURL)?.absoluteURL
    }

    var body: some View {
        switch attachment.kind {
        case .image:
            imagePreview
        case .video:
            filePreview(systemImage: "play.rectangle.fill", actionText: "Open video")
        case .file:
            filePreview(systemImage: "doc.fill", actionText: "Open file")
        }
    }

    @ViewBuilder
    private var imagePreview: some View {
        if let resolvedURL {
            Link(destination: resolvedURL) {
                AttachmentRemoteImage(url: resolvedURL)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Open image \(attachment.fileName)")
        } else {
            imagePlaceholder(systemImage: "photo")
        }
    }

    private func imagePlaceholder(systemImage: String) -> some View {
        RoundedRectangle(cornerRadius: 12, style: .continuous)
            .fill(.quaternary)
            .frame(width: 220, height: 150)
            .overlay {
                Image(systemName: systemImage)
                    .font(.title2)
                    .foregroundStyle(.secondary)
            }
    }

    @ViewBuilder
    private func filePreview(systemImage: String, actionText: String) -> some View {
        let label = HStack(spacing: 10) {
            Image(systemName: systemImage)
                .font(.title3)
                .foregroundStyle(.secondary)
                .frame(width: 28, height: 28)

            VStack(alignment: .leading, spacing: 2) {
                Text(attachment.fileName)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(.primary)
                    .lineLimit(1)
                    .truncationMode(.middle)
                Text("\(actionText) - \(formattedFileSize)")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: 340, alignment: .leading)
        .background(.quaternary, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(.separator.opacity(0.18), lineWidth: 1)
        }

        if let resolvedURL {
            Link(destination: resolvedURL) {
                label
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(actionText) \(attachment.fileName)")
        } else {
            label
        }
    }

    private var formattedFileSize: String {
        ByteCountFormatter.string(fromByteCount: attachment.sizeBytes, countStyle: .file)
    }
}

private struct AttachmentRemoteImage: View {
    let url: URL
    @State private var phase: AttachmentRemoteImagePhase = .loading

    private let previewAspectRatio: CGFloat = 4 / 3

    var body: some View {
        content
            .frame(maxWidth: .infinity, alignment: .center)
            .aspectRatio(previewAspectRatio, contentMode: .fit)
            .background(.quaternary)
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .stroke(.separator.opacity(0.22), lineWidth: 1)
            }
            .task(id: url) {
                await loadImage()
            }
    }

    @ViewBuilder
    private var content: some View {
        switch phase {
        case .loading:
            imagePlaceholder(systemImage: "photo")
                .overlay {
                    ProgressView()
                }
        case .success(let image):
            image
                .resizable()
                .scaledToFit()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failure:
            imagePlaceholder(systemImage: "photo.badge.exclamationmark")
        }
    }

    @MainActor
    private func loadImage() async {
        phase = .loading
        do {
            let (data, response) = try await URLSession.shared.data(from: url)
            if let httpResponse = response as? HTTPURLResponse,
               !(200..<300).contains(httpResponse.statusCode) {
                phase = .failure
                return
            }
            guard let image = Self.image(from: data) else {
                phase = .failure
                return
            }
            phase = .success(image)
        } catch {
            phase = .failure
        }
    }

    private static func image(from data: Data) -> Image? {
        #if canImport(UIKit)
        guard let image = UIImage(data: data) else { return nil }
        return Image(uiImage: image)
        #elseif canImport(AppKit)
        guard let image = NSImage(data: data) else { return nil }
        return Image(nsImage: image)
        #else
        return nil
        #endif
    }

    private func imagePlaceholder(systemImage: String) -> some View {
        Image(systemName: systemImage)
            .font(.title2)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

private enum AttachmentRemoteImagePhase {
    case loading
    case success(Image)
    case failure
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
                    AsyncImage(url: url.blabImageVariant(width: 64)) { image in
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
