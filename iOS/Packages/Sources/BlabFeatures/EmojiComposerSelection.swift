import Foundation

func inferredSelectionRangeAfterExternalEdit(
    oldText: String,
    nextText: String,
    currentRange: NSRange?
) -> NSRange? {
    guard oldText != nextText else { return nil }
    let old = oldText as NSString
    let next = nextText as NSString
    let oldLength = old.length
    let nextLength = next.length

    var prefixLength = 0
    while prefixLength < oldLength,
          prefixLength < nextLength,
          old.character(at: prefixLength) == next.character(at: prefixLength) {
        prefixLength += 1
    }

    var suffixLength = 0
    while suffixLength < oldLength - prefixLength,
          suffixLength < nextLength - prefixLength,
          old.character(at: oldLength - 1 - suffixLength) == next.character(at: nextLength - 1 - suffixLength) {
        suffixLength += 1
    }

    if let currentRange {
        let replacedOldRange = NSRange(
            location: prefixLength,
            length: oldLength - prefixLength - suffixLength
        )
        guard rangesTouchOrOverlap(currentRange, replacedOldRange) else {
            return nil
        }

        let inferredLocation = currentRange.location + currentRange.length + (nextLength - oldLength)
        return NSRange(location: min(max(0, inferredLocation), nextLength), length: 0)
    }

    return NSRange(location: nextLength - suffixLength, length: 0)
}

private func rangesTouchOrOverlap(_ lhs: NSRange, _ rhs: NSRange) -> Bool {
    let lhsEnd = lhs.location + lhs.length
    let rhsEnd = rhs.location + rhs.length
    return lhs.location <= rhsEnd + 1 && rhs.location <= lhsEnd + 1
}
