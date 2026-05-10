import Foundation

func emojiInsertionText(_ emoji: String, in text: String, range: NSRange) -> (text: String, selection: NSRange) {
    let nsText = text as NSString
    let clampedRange = clampedRange(range, length: nsText.length)
    let before = nsText.substring(to: clampedRange.location)
    let afterStart = clampedRange.location + clampedRange.length
    let after = nsText.substring(from: afterStart)

    let needsLeadingSpace = !before.isEmpty && !lastCharacter(before).isWhitespace
    let needsTrailingSpace = shouldInsertTrailingSpace(before: before, after: after)
    let inserted = "\(needsLeadingSpace ? " " : "")\(emoji)\(needsTrailingSpace ? " " : "")"
    let nextText = nsText.replacingCharacters(in: clampedRange, with: inserted)
    let nextSelection = NSRange(location: (before as NSString).length + (inserted as NSString).length, length: 0)

    return (nextText, nextSelection)
}

private func clampedRange(_ range: NSRange, length: Int) -> NSRange {
    let location = min(max(0, range.location), length)
    let end = min(max(location, range.location + range.length), length)
    return NSRange(location: location, length: end - location)
}

private func shouldInsertTrailingSpace(before: String, after: String) -> Bool {
    guard !after.isEmpty else { return false }
    let next = firstCharacter(after)
    return !next.isWhitespace && !next.isPunctuation
}

private func firstCharacter(_ string: String) -> Character {
    string[string.startIndex]
}

private func lastCharacter(_ string: String) -> Character {
    string[string.index(before: string.endIndex)]
}
