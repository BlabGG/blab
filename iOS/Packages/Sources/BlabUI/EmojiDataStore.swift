import Foundation

public enum EmojiCategory: String, CaseIterable, Sendable {
    case smileys, people, animals, food, travel, activities, objects, symbols, flags

    public var displayName: String {
        switch self {
        case .smileys: "Smileys & Emotion"
        case .people: "People & Body"
        case .animals: "Animals & Nature"
        case .food: "Food & Drink"
        case .travel: "Travel & Places"
        case .activities: "Activities"
        case .objects: "Objects"
        case .symbols: "Symbols"
        case .flags: "Flags"
        }
    }

    public var iconName: String {
        switch self {
        case .smileys: "face.smiling"
        case .people: "hand.raised"
        case .animals: "leaf"
        case .food: "fork.knife"
        case .travel: "car"
        case .activities: "sportscourt"
        case .objects: "lightbulb"
        case .symbols: "number"
        case .flags: "flag"
        }
    }
}

public struct UnicodeEmoji: Codable, Sendable, Identifiable {
    public var id: String { char }
    public let char: String
    public let name: String
    public let category: String
    public let keywords: [String]

    public var emojiCategory: EmojiCategory? {
        EmojiCategory(rawValue: category)
    }
}

public final class EmojiDataStore: Sendable {
    public static let shared = EmojiDataStore()

    private let _allEmojis: [UnicodeEmoji]
    private let _byCategory: [EmojiCategory: [UnicodeEmoji]]

    private init() {
        guard let url = Bundle.module.url(forResource: "emojis", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let emojis = try? JSONDecoder().decode([UnicodeEmoji].self, from: data)
        else {
            _allEmojis = []
            _byCategory = [:]
            return
        }
        _allEmojis = emojis
        var grouped: [EmojiCategory: [UnicodeEmoji]] = [:]
        for emoji in emojis {
            if let cat = emoji.emojiCategory {
                grouped[cat, default: []].append(emoji)
            }
        }
        _byCategory = grouped
    }

    public var allEmojis: [UnicodeEmoji] { _allEmojis }

    public func emojis(for category: EmojiCategory) -> [UnicodeEmoji] {
        _byCategory[category] ?? []
    }

    public func search(_ query: String) -> [UnicodeEmoji] {
        let q = query.lowercased()
        guard !q.isEmpty else { return [] }
        return _allEmojis.filter { emoji in
            emoji.name.contains(q) || emoji.keywords.contains(where: { $0.contains(q) })
        }
    }
}

@MainActor
public final class RecentEmojis: ObservableObject {
    @Published public private(set) var emojis: [String] = []
    private static let key = "recentEmojis"
    private static let maxCount = 30

    public static let shared = RecentEmojis()

    private init() {
        emojis = UserDefaults.standard.stringArray(forKey: Self.key) ?? []
    }

    public func record(_ emoji: String) {
        emojis.removeAll { $0 == emoji }
        emojis.insert(emoji, at: 0)
        if emojis.count > Self.maxCount {
            emojis = Array(emojis.prefix(Self.maxCount))
        }
        UserDefaults.standard.set(emojis, forKey: Self.key)
    }
}
