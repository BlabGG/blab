import SwiftUI
import BlabCore
import BlabUI

struct EmojiPickerView: View {
    let customEmojis: [Emoji]
    let onSelect: (String) -> Void
    let title: String
    @Environment(\.dismiss) private var dismiss
    @StateObject private var recents = RecentEmojis.shared
    @State private var searchText = ""
    @State private var scrollProxy: ScrollViewProxy?
    @State private var activeCategory: String = EmojiCategory.smileys.rawValue

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 12), count: 6)
    private let store = EmojiDataStore.shared

    init(customEmojis: [Emoji], title: String = "Add Reaction", onSelect: @escaping (String) -> Void) {
        self.customEmojis = customEmojis
        self.title = title
        self.onSelect = onSelect
    }

    private var isSearching: Bool { !searchText.isEmpty }

    private var searchResults: [UnicodeEmoji] {
        store.search(searchText)
    }

    private var filteredCustomEmojis: [Emoji] {
        guard isSearching else { return customEmojis }
        let q = searchText.lowercased()
        return customEmojis.filter { $0.name.lowercased().contains(q) }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                categoryBar
                    .padding(.horizontal)
                    .padding(.vertical, 8)

                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVGrid(columns: columns, spacing: 12, pinnedViews: .sectionHeaders) {
                            if isSearching {
                                searchContent
                            } else {
                                recentSection
                                customEmojiSection
                                categorySections
                            }
                        }
                        .padding(.horizontal)
                        .padding(.bottom, 16)
                    }
                    .onAppear { scrollProxy = proxy }
                }
            }
            .searchable(text: $searchText, prompt: "Search emoji")
            .navigationTitle(title)
            #if !os(macOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
        .presentationContentInteraction(.scrolls)
    }

    // MARK: - Category Bar

    private var categoryBar: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 12) {
                if !recents.emojis.isEmpty {
                    categoryButton(icon: "clock", id: "recent")
                }
                if !customEmojis.isEmpty {
                    categoryButton(icon: "server.rack", id: "custom")
                }
                ForEach(EmojiCategory.allCases, id: \.self) { cat in
                    categoryButton(icon: cat.iconName, id: cat.rawValue)
                }
            }
        }
    }

    private func categoryButton(icon: String, id: String) -> some View {
        Button {
            withAnimation {
                scrollProxy?.scrollTo(id, anchor: .top)
            }
        } label: {
            Image(systemName: icon)
                .font(.body)
                .foregroundStyle(id == activeCategory ? .primary : .secondary)
                .frame(width: 32, height: 32)
        }
        .buttonStyle(.plain)
    }

    // MARK: - Sections

    @ViewBuilder
    private var recentSection: some View {
        if !recents.emojis.isEmpty {
            Section {
                ForEach(recents.emojis, id: \.self) { emoji in
                    if let custom = customEmoji(forCode: emoji) {
                        customEmojiButton(custom)
                    } else {
                        emojiButton(emoji)
                    }
                }
            } header: {
                sectionHeader("Recently Used", id: "recent")
            }
        }
    }

    private var categorySections: some View {
        ForEach(EmojiCategory.allCases, id: \.self) { cat in
            Section {
                ForEach(store.emojis(for: cat)) { emoji in
                    emojiButton(emoji.char)
                }
            } header: {
                sectionHeader(cat.displayName, id: cat.rawValue)
            }
        }
    }

    @ViewBuilder
    private var customEmojiSection: some View {
        if !customEmojis.isEmpty {
            Section {
                ForEach(customEmojis) { emoji in
                    customEmojiButton(emoji)
                }
            } header: {
                sectionHeader("Server Emoji", id: "custom")
            }
        }
    }

    @ViewBuilder
    private var searchContent: some View {
        let results = searchResults
        let customResults = filteredCustomEmojis

        if results.isEmpty && customResults.isEmpty {
            Section {
                Text("No emoji found")
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 40)
            }
        } else {
            if !results.isEmpty {
                Section {
                    ForEach(results) { emoji in
                        emojiButton(emoji.char)
                    }
                } header: {
                    sectionHeader("Results", id: "search-results")
                }
            }
            if !customResults.isEmpty {
                Section {
                    ForEach(customResults) { emoji in
                        customEmojiButton(emoji)
                    }
                } header: {
                    sectionHeader("Server Emoji", id: "search-custom")
                }
            }
        }
    }

    // MARK: - Components

    private func sectionHeader(_ title: String, id: String) -> some View {
        Text(title)
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 4)
            #if os(macOS)
            .background { Color(nsColor: .windowBackgroundColor) }
#else
            .background { Color(uiColor: .systemBackground) }
#endif
            .id(id)
            .onAppear { activeCategory = id }
    }

    private func emojiButton(_ emoji: String) -> some View {
        Button {
            recents.record(emoji)
            onSelect(emoji)
            dismiss()
        } label: {
            Text(emoji)
                .font(.title2)
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.plain)
    }

    private func customEmoji(forCode code: String) -> Emoji? {
        guard code.hasPrefix(":"), code.hasSuffix(":"), code.count > 2 else { return nil }
        let name = String(code.dropFirst().dropLast())
        return customEmojis.first { $0.name == name }
    }

    private func customEmojiButton(_ emoji: Emoji) -> some View {
        Button {
            let value = ":\(emoji.name):"
            recents.record(value)
            onSelect(value)
            dismiss()
        } label: {
            if let url = URL(string: emoji.imageUrl) {
                AsyncImage(url: url.blabImageVariant(width: 64)) { image in
                    image.resizable().scaledToFit()
                } placeholder: {
                    ProgressView()
                }
                .frame(width: 28, height: 28)
            }
        }
        .buttonStyle(.plain)
    }
}

#Preview {
    EmojiPickerView(
        customEmojis: PreviewFixtures.bootstrap.emojis,
        onSelect: { _ in }
    )
}
