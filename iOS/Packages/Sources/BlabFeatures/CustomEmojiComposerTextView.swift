import SwiftUI
import BlabCore

#if canImport(UIKit)
import UIKit
#endif

struct CustomEmojiComposerTextView: View {
    @Binding var text: String
    @Binding var selectedRange: NSRange
    let placeholder: String
    let emojis: [Emoji]
    let users: [User]
    let rooms: [Room]
    let roles: [Role]
    let emojiImageCache: EmojiImageCache
    let minLines: Int
    let maxLines: Int

    var body: some View {
        #if canImport(UIKit)
        let mentionContextSignature = MessageMentionContextSignature.make(
            users: users,
            rooms: rooms,
            roles: roles
        )
        CustomEmojiUIKitComposerTextView(
            text: $text,
            selectedRange: $selectedRange,
            placeholder: placeholder,
            emojis: emojis,
            users: users,
            rooms: rooms,
            roles: roles,
            emojiImageCache: emojiImageCache,
            emojiImageCacheRevision: emojiImageCache.revision,
            mentionContextSignature: mentionContextSignature,
            minLines: minLines,
            maxLines: maxLines
        )
        #else
        TextField(placeholder, text: $text, axis: .vertical)
            .textFieldStyle(.plain)
            .lineLimit(minLines...maxLines)
        #endif
    }
}

private enum MessageMentionContextSignature {
    static func make(users: [User], rooms: [Room], roles: [Role]) -> String {
        let userParts = users
            .map { user in
                let roleParts = user.roles
                    .map { "\($0.name):\($0.color):\($0.position)" }
                    .joined(separator: ",")
                return "u:\(user.id):\(user.username):\(roleParts)"
            }
            .sorted()
        let roomParts = rooms
            .filter { $0.type == .text }
            .map { "c:\($0.id):\($0.name)" }
            .sorted()
        let roleParts = roles
            .filter { $0.mentionable }
            .map { "r:\($0.id):\($0.name):\($0.color):\($0.position)" }
            .sorted()
        return (userParts + roomParts + roleParts).joined(separator: "|")
    }
}

#if canImport(UIKit)
private struct CustomEmojiUIKitComposerTextView: UIViewRepresentable {
    @Binding var text: String
    @Binding var selectedRange: NSRange
    let placeholder: String
    let emojis: [Emoji]
    let users: [User]
    let rooms: [Room]
    let roles: [Role]
    let emojiImageCache: EmojiImageCache
    let emojiImageCacheRevision: Int
    let mentionContextSignature: String
    let minLines: Int
    let maxLines: Int

    func makeCoordinator() -> Coordinator {
        Coordinator(text: $text, selectedRange: $selectedRange)
    }

    func makeUIView(context: Context) -> PlaceholderTextView {
        let textView = PlaceholderTextView()
        textView.delegate = context.coordinator
        textView.backgroundColor = .clear
        textView.isScrollEnabled = false
        textView.adjustsFontForContentSizeCategory = true
        textView.font = .preferredFont(forTextStyle: .body)
        textView.textContainerInset = .zero
        textView.textContainer.lineFragmentPadding = 0
        textView.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        textView.setContentHuggingPriority(.defaultLow, for: .horizontal)
        updateUIView(textView, context: context)
        return textView
    }

    func updateUIView(_ uiView: PlaceholderTextView, context: Context) {
        let font = UIFont.preferredFont(forTextStyle: .body)
        uiView.font = font
        uiView.tintColor = .tintColor
        uiView.placeholder = placeholder
        uiView.placeholderLabel.font = font
        uiView.placeholderLabel.textColor = .placeholderText
        uiView.placeholderLabel.isHidden = !text.isEmpty

        context.coordinator.configure(
            emojis: emojis,
            users: users,
            rooms: rooms,
            roles: roles,
            emojiImageCache: emojiImageCache,
            font: font
        )

        guard context.coordinator.renderedText != text
            || context.coordinator.renderedEmojiImageCacheRevision != emojiImageCacheRevision
            || context.coordinator.renderedMentionContextSignature != mentionContextSignature
        else {
            return
        }

        let selectedSourceRange = context.coordinator.selectionRangeForExternalTextUpdate(
            nextText: text,
            in: uiView
        )
        context.coordinator.applyPlainText(
            text,
            to: uiView,
            selectedSourceRange: selectedSourceRange,
            emojiImageCacheRevision: emojiImageCacheRevision,
            mentionContextSignature: mentionContextSignature
        )
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: PlaceholderTextView, context: Context) -> CGSize? {
        guard let width = proposal.width else { return nil }

        let font = uiView.font ?? .preferredFont(forTextStyle: .body)
        let lineHeight = font.lineHeight
        let minHeight = lineHeight * CGFloat(max(1, minLines))
        let maxHeight = lineHeight * CGFloat(max(minLines, maxLines))
        let fittingSize = uiView.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
        let height = min(max(fittingSize.height, minHeight), maxHeight)

        uiView.isScrollEnabled = fittingSize.height > maxHeight
        return CGSize(width: width, height: height)
    }

    final class Coordinator: NSObject, UITextViewDelegate {
        @Binding private var text: String
        @Binding private var selectedRange: NSRange
        private var emojis: [Emoji] = []
        private var users: [User] = []
        private var rooms: [Room] = []
        private var roles: [Role] = []
        private weak var emojiImageCache: EmojiImageCache?
        private var font = UIFont.preferredFont(forTextStyle: .body)
        private var isApplyingText = false
        private var displayToSourceOffsets: [Int: Int] = [:]
        private var sourceToDisplayOffsets: [Int: Int] = [:]

        var renderedText = ""
        var renderedEmojiImageCacheRevision = 0
        var renderedMentionContextSignature = ""

        init(text: Binding<String>, selectedRange: Binding<NSRange>) {
            _text = text
            _selectedRange = selectedRange
        }

        func configure(emojis: [Emoji], users: [User], rooms: [Room], roles: [Role], emojiImageCache: EmojiImageCache, font: UIFont) {
            self.emojis = emojis
            self.users = users
            self.rooms = rooms
            self.roles = roles
            self.emojiImageCache = emojiImageCache
            self.font = font
        }

        func textViewDidChange(_ textView: UITextView) {
            guard !isApplyingText else { return }

            let plainText = extractPlainText(from: textView.attributedText)
            let sourceRange = sourceSelectedRange(in: textView) ?? NSRange(location: (plainText as NSString).length, length: 0)
            text = plainText
            selectedRange = clampedRange(sourceRange, in: plainText)

            guard textView.markedTextRange == nil else {
                renderedText = plainText
                return
            }

            applyPlainText(
                plainText,
                to: textView,
                selectedSourceRange: sourceRange,
                emojiImageCacheRevision: renderedEmojiImageCacheRevision,
                mentionContextSignature: renderedMentionContextSignature
            )
        }

        func textViewDidChangeSelection(_ textView: UITextView) {
            guard !isApplyingText else { return }
            textView.typingAttributes = textAttributes
            if let sourceRange = sourceSelectedRange(in: textView) {
                selectedRange = clampedRange(sourceRange, in: renderedText)
            }
        }

        func sourceSelectedRange(in textView: UITextView) -> NSRange? {
            let displayRange = textView.selectedRange
            guard let sourceStart = sourceOffset(
                in: textView.attributedText,
                displayOffset: displayRange.location
            ) else {
                return nil
            }
            let sourceEnd = sourceOffset(
                in: textView.attributedText,
                displayOffset: displayRange.location + displayRange.length
            ) ?? sourceStart
            return NSRange(location: sourceStart, length: max(0, sourceEnd - sourceStart))
        }

        func selectionRangeForExternalTextUpdate(nextText: String, in textView: UITextView) -> NSRange {
            let fallback = NSRange(location: (nextText as NSString).length, length: 0)
            let currentRange = sourceSelectedRange(in: textView)
            if let inferredRange = inferredSelectionRangeAfterExternalEdit(
                oldText: renderedText,
                nextText: nextText,
                currentRange: currentRange
            ) {
                return inferredRange
            }

            if selectedRange.location != fallback.location || selectedRange.length != fallback.length {
                return clampedRange(selectedRange, in: nextText)
            }

            guard let currentRange else {
                return fallback
            }

            let currentLength = (renderedText as NSString).length
            if nextText.hasPrefix(renderedText),
               currentRange.length == 0,
               currentRange.location == currentLength {
                return fallback
            }

            return currentRange
        }

        func applyPlainText(
            _ plainText: String,
            to textView: UITextView,
            selectedSourceRange: NSRange,
            emojiImageCacheRevision: Int,
            mentionContextSignature: String
        ) {
            isApplyingText = true
            defer { isApplyingText = false }

            let rendered = makeAttributedString(for: plainText)
            textView.attributedText = rendered.attributedString
            displayToSourceOffsets = rendered.displayToSourceOffsets
            sourceToDisplayOffsets = rendered.sourceToDisplayOffsets
            renderedText = plainText
            renderedEmojiImageCacheRevision = emojiImageCacheRevision
            renderedMentionContextSignature = mentionContextSignature
            if let textView = textView as? PlaceholderTextView {
                textView.placeholderLabel.isHidden = !plainText.isEmpty
            }

            let displayLocation = displayOffset(forSourceOffset: selectedSourceRange.location)
            let displayEnd = displayOffset(forSourceOffset: selectedSourceRange.location + selectedSourceRange.length)
            let displayLength = max(0, displayEnd - displayLocation)
            textView.selectedRange = NSRange(location: displayLocation, length: displayLength)
            textView.typingAttributes = textAttributes
            selectedRange = clampedRange(selectedSourceRange, in: plainText)
        }

        private func makeAttributedString(for plainText: String) -> RenderedAttributedText {
            let segments = CustomEmojiInlineParser.parse(plainText, emojis: emojis)
            let attributed = NSMutableAttributedString()
            var displayToSource: [Int: Int] = [0: 0]
            var sourceToDisplay: [Int: Int] = [0: 0]
            var sourceOffset = 0
            var displayOffset = 0

            for segment in segments {
                switch segment {
                case .text(let string):
                    let nsString = string as NSString
                    let attributes = textAttributes
                    attributed.append(NSAttributedString(string: string, attributes: attributes))
                    for offset in 0...nsString.length {
                        sourceToDisplay[sourceOffset + offset] = displayOffset + offset
                        displayToSource[displayOffset + offset] = sourceOffset + offset
                    }
                    sourceOffset += nsString.length
                    displayOffset += nsString.length
                case .emoji(let name):
                    let shortcode = ":\(name):"
                    let shortcodeLength = (shortcode as NSString).length
                    if let image = emojiImageCache?.image(named: name) {
                        let attachment = NSTextAttachment()
                        attachment.image = image
                        attachment.bounds = CGRect(
                            x: 0,
                            y: (font.capHeight - image.size.height) / 2,
                            width: image.size.width,
                            height: image.size.height
                        )
                        let emojiString = NSMutableAttributedString(attachment: attachment)
                        emojiString.addAttributes(
                            textAttributes.merging([.customEmojiShortcode: shortcode]) { current, _ in current },
                            range: NSRange(location: 0, length: emojiString.length)
                        )
                        attributed.append(emojiString)
                        sourceToDisplay[sourceOffset] = displayOffset
                        sourceToDisplay[sourceOffset + shortcodeLength] = displayOffset + 1
                        displayToSource[displayOffset] = sourceOffset
                        displayToSource[displayOffset + 1] = sourceOffset + shortcodeLength
                        sourceOffset += shortcodeLength
                        displayOffset += 1
                    } else {
                        attributed.append(NSAttributedString(string: shortcode, attributes: textAttributes))
                        for offset in 0...shortcodeLength {
                            sourceToDisplay[sourceOffset + offset] = displayOffset + offset
                            displayToSource[displayOffset + offset] = sourceOffset + offset
                        }
                        sourceOffset += shortcodeLength
                        displayOffset += shortcodeLength
                    }
                }
            }

            applyMentionAttributes(
                to: attributed,
                sourceToDisplayOffsets: sourceToDisplay,
                plainText: plainText
            )

            return RenderedAttributedText(
                attributedString: attributed,
                displayToSourceOffsets: displayToSource,
                sourceToDisplayOffsets: sourceToDisplay
            )
        }

        private func applyMentionAttributes(
            to attributed: NSMutableAttributedString,
            sourceToDisplayOffsets: [Int: Int],
            plainText: String
        ) {
            applyUserMentionAttributes(
                to: attributed,
                sourceToDisplayOffsets: sourceToDisplayOffsets,
                plainText: plainText
            )
            applyChannelMentionAttributes(
                to: attributed,
                sourceToDisplayOffsets: sourceToDisplayOffsets,
                plainText: plainText
            )
        }

        private func applyUserMentionAttributes(
            to attributed: NSMutableAttributedString,
            sourceToDisplayOffsets: [Int: Int],
            plainText: String
        ) {
            let names = MessageMentionParser.userMentionNames(users: users, roles: roles)
            let stylesByName = MessageMentionStyler.stylesByName(users: users, roles: roles)
            for token in MessageMentionParser.tokens(in: plainText, prefix: "@", names: names) {
                let style = stylesByName[token.name] ?? MessageMentionStyler.defaultStyle
                let attributes: [NSAttributedString.Key: Any] = [
                    .font: UIFontMetrics(forTextStyle: .body).scaledFont(for: .systemFont(ofSize: font.pointSize, weight: .medium)),
                    .foregroundColor: UIColor(style.foregroundColor),
                    .backgroundColor: UIColor(style.backgroundColor),
                ]
                addAttributes(attributes, for: token.range, to: attributed, sourceToDisplayOffsets: sourceToDisplayOffsets)
            }
        }

        private func applyChannelMentionAttributes(
            to attributed: NSMutableAttributedString,
            sourceToDisplayOffsets: [Int: Int],
            plainText: String
        ) {
            let names = MessageMentionParser.channelMentionNames(rooms: rooms)
            let attributes: [NSAttributedString.Key: Any] = [
                .font: UIFontMetrics(forTextStyle: .body).scaledFont(for: .systemFont(ofSize: font.pointSize, weight: .medium)),
                .foregroundColor: UIColor.tintColor,
            ]
            for token in MessageMentionParser.tokens(in: plainText, prefix: "#", names: names) {
                addAttributes(attributes, for: token.range, to: attributed, sourceToDisplayOffsets: sourceToDisplayOffsets)
            }
        }

        private func addAttributes(
            _ attributes: [NSAttributedString.Key: Any],
            for sourceRange: NSRange,
            to attributed: NSMutableAttributedString,
            sourceToDisplayOffsets: [Int: Int]
        ) {
            guard let displayLocation = sourceToDisplayOffsets[sourceRange.location],
                  let displayEnd = sourceToDisplayOffsets[sourceRange.location + sourceRange.length],
                  displayEnd >= displayLocation,
                  displayEnd <= attributed.length
            else { return }

            let displayRange = NSRange(location: displayLocation, length: displayEnd - displayLocation)
            guard displayRange.length > 0 else { return }
            attributed.addAttributes(attributes, range: displayRange)
        }

        private var textAttributes: [NSAttributedString.Key: Any] {
            [
                .font: font,
                .foregroundColor: UIColor.label,
            ]
        }

        private func extractPlainText(from attributedText: NSAttributedString) -> String {
            var result = ""
            let fullRange = NSRange(location: 0, length: attributedText.length)

            attributedText.enumerateAttributes(in: fullRange) { attributes, range, _ in
                result += plainTextFragment(for: attributes, range: range, in: attributedText)
            }

            return result
        }

        private func sourceOffset(in attributedText: NSAttributedString, displayOffset: Int) -> Int? {
            guard displayOffset >= 0, displayOffset <= attributedText.length else {
                return nil
            }

            var sourceOffset = 0
            var resolvedOffset: Int?
            let fullRange = NSRange(location: 0, length: attributedText.length)

            attributedText.enumerateAttributes(in: fullRange) { attributes, range, stop in
                if displayOffset < range.location {
                    resolvedOffset = sourceOffset
                    stop.pointee = true
                    return
                }

                guard displayOffset <= NSMaxRange(range) else {
                    sourceOffset += sourceLength(for: attributes, range: range, in: attributedText)
                    return
                }

                let prefixRange = NSRange(
                    location: range.location,
                    length: max(0, displayOffset - range.location)
                )
                resolvedOffset = sourceOffset + sourceLength(for: attributes, range: prefixRange, in: attributedText)
                stop.pointee = true
            }

            return resolvedOffset ?? sourceOffset
        }

        private func sourceLength(
            for attributes: [NSAttributedString.Key: Any],
            range: NSRange,
            in attributedText: NSAttributedString
        ) -> Int {
            (plainTextFragment(for: attributes, range: range, in: attributedText) as NSString).length
        }

        private func plainTextFragment(
            for attributes: [NSAttributedString.Key: Any],
            range: NSRange,
            in attributedText: NSAttributedString
        ) -> String {
            let fragment = attributedText.attributedSubstring(from: range).string as NSString
            guard let shortcode = attributes[.customEmojiShortcode] as? String else {
                return fragment as String
            }

            var result = ""
            for offset in 0..<fragment.length {
                if fragment.character(at: offset) == NSTextAttachment.character {
                    result += shortcode
                } else {
                    result += fragment.substring(with: NSRange(location: offset, length: 1))
                }
            }
            return result
        }

        private func displayOffset(forSourceOffset sourceOffset: Int) -> Int {
            if let exact = sourceToDisplayOffsets[sourceOffset] {
                return exact
            }

            let lowerBound = sourceToDisplayOffsets.keys.filter { $0 < sourceOffset }.max()
            guard let lowerBound, let displayLowerBound = sourceToDisplayOffsets[lowerBound] else {
                return 0
            }
            return displayLowerBound + (sourceOffset - lowerBound)
        }

        private func clampedRange(_ range: NSRange, in text: String) -> NSRange {
            let length = (text as NSString).length
            let location = min(max(0, range.location), length)
            let end = min(max(location, range.location + range.length), length)
            return NSRange(location: location, length: end - location)
        }

    }
}

private struct RenderedAttributedText {
    let attributedString: NSAttributedString
    let displayToSourceOffsets: [Int: Int]
    let sourceToDisplayOffsets: [Int: Int]
}

private final class PlaceholderTextView: UITextView {
    let placeholderLabel = UILabel()

    var placeholder: String = "" {
        didSet {
            placeholderLabel.text = placeholder
            setNeedsLayout()
        }
    }

    override init(frame: CGRect, textContainer: NSTextContainer?) {
        super.init(frame: frame, textContainer: textContainer)
        placeholderLabel.numberOfLines = 1
        placeholderLabel.isUserInteractionEnabled = false
        addSubview(placeholderLabel)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        let x = textContainerInset.left + textContainer.lineFragmentPadding
        let y = textContainerInset.top
        let maxWidth = bounds.width - x - textContainerInset.right - textContainer.lineFragmentPadding
        let fittingSize = placeholderLabel.sizeThatFits(CGSize(width: maxWidth, height: .greatestFiniteMagnitude))
        placeholderLabel.frame = CGRect(origin: CGPoint(x: x, y: y), size: fittingSize)
    }
}

private extension NSAttributedString.Key {
    static let customEmojiShortcode = NSAttributedString.Key("BlabCustomEmojiShortcode")
}
#endif
