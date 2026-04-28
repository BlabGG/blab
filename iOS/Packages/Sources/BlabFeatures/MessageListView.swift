import SwiftUI
import BlabCore
import BlabUI

private struct IdentifiableString: Identifiable {
    let id: String
}

struct MessageListView: View {
    @Bindable var model: AppModel
    @State private var lastScrolledMessageID: String?
    @State private var emojiPickerMessageID: IdentifiableString?

    private enum TimelineItem: Identifiable {
        case message(Message)
        case unreadSeparator

        var id: String {
            switch self {
            case .message(let msg): return msg.id
            case .unreadSeparator: return "__unread_separator__"
            }
        }
    }

    private func timelineItems(from messages: [Message]) -> [TimelineItem] {
        var seen = Set<String>()
        let unique = messages.filter { seen.insert($0.id).inserted }

        if model.showsUnreadSeparatorAtTimelineStart {
            return [.unreadSeparator] + unique.map { .message($0) }
        }

        guard let lastReadID = model.unreadSeparatorAfterMessageID,
              let separatorIndex = unique.firstIndex(where: { $0.id == lastReadID }),
              separatorIndex < unique.count - 1
        else {
            return unique.map { .message($0) }
        }

        var items: [TimelineItem] = []
        for (index, message) in unique.enumerated() {
            items.append(.message(message))
            if index == separatorIndex {
                items.append(.unreadSeparator)
            }
        }
        return items
    }

    var body: some View {
        switch model.timelineState {
        case .idle, .loading:
            VStack(spacing: 16) {
                ProgressView()
                Text("Loading timeline")
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        case let .failed(message):
            BlabFeatureCard(title: "Timeline unavailable", detail: message, systemImage: "bolt.horizontal.circle")
                .padding()
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        case let .loaded(messages):
            if messages.isEmpty {
                ContentUnavailableView("No messages yet", systemImage: "bubble.left.and.bubble.right", description: Text("Be the first to send a message."))
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 14) {
                            // Load-older button
                            if model.isLoadingOlderMessages {
                                ProgressView()
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 8)
                            } else if model.hasOlderMessages {
                                Button {
                                    let previousOldestID = messages.first?.id
                                    Task {
                                        await model.loadOlderMessages()
                                        if let previousOldestID {
                                            proxy.scrollTo(previousOldestID, anchor: .top)
                                        }
                                    }
                                } label: {
                                    Text("Load Earlier Messages")
                                        .font(.subheadline.weight(.medium))
                                        .foregroundStyle(.tint)
                                        .frame(maxWidth: .infinity)
                                        .padding(.vertical, 8)
                                }
                            }

                            ForEach(timelineItems(from: messages)) { item in
                                switch item {
                                case .message(let message):
                                    MessageRow(
                                        message: message,
                                        users: model.selectedBootstrap?.users ?? [],
                                        rooms: model.selectedBootstrap?.rooms ?? [],
                                        currentUserID: model.selectedServer?.userID ?? "",
                                        emojis: model.selectedBootstrap?.emojis ?? [],
                                        emojiImageCache: model.emojiImageCache,
                                        onToggleReaction: { emoji in
                                            Task { await model.toggleReaction(emoji: emoji, messageID: message.id) }
                                        },
                                        onAddReaction: {
                                            emojiPickerMessageID = IdentifiableString(id: message.id)
                                        }
                                    )
                                case .unreadSeparator:
                                    UnreadSeparator()
                                }
                            }

                            Color.clear
                                .frame(height: 1)
                                .id("__bottom__")
                        }
                        .padding(.horizontal, 20)
                        .padding(.top, 20)
                        .padding(.bottom, 20)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onAppear {
                        lastScrolledMessageID = messages.last?.id
                        proxy.scrollTo("__bottom__", anchor: .bottom)
                        model.markCurrentRoomRead()
                    }
                    .onChange(of: messages.last?.id) { oldValue, newValue in
                        guard let newValue, newValue != lastScrolledMessageID else { return }
                        lastScrolledMessageID = newValue
                        withAnimation {
                            proxy.scrollTo("__bottom__", anchor: .bottom)
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .sheet(item: $emojiPickerMessageID) { item in
                    EmojiPickerView(
                        customEmojis: model.selectedBootstrap?.emojis ?? []
                    ) { emoji in
                        Task { await model.toggleReaction(emoji: emoji, messageID: item.id) }
                    }
                }
            }
        }
    }
}

private struct UnreadSeparator: View {
    var body: some View {
        HStack(spacing: 8) {
            Rectangle()
                .fill(.red.opacity(0.6))
                .frame(height: 1)
            Text("NEW")
                .font(.caption2.weight(.bold))
                .foregroundStyle(.red)
            Rectangle()
                .fill(.red.opacity(0.6))
                .frame(height: 1)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("unread-separator")
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return MessageListView(model: model)
}
