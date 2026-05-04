import SwiftUI
import BlabCore
import BlabUI

private enum MessageSheetItem: Identifiable {
    case actions(Message)
    case emojiPicker(String)

    var id: String {
        switch self {
        case .actions(let message): return "actions-\(message.id)"
        case .emojiPicker(let messageID): return "emoji-\(messageID)"
        }
    }
}

struct MessageListView: View {
    @Bindable var model: AppModel
    @State private var lastScrolledMessageID: String?
    @State private var initialScrollTask: Task<Void, Never>?
    @State private var activeSheet: MessageSheetItem?

    private let bottomAnchorID = "__bottom__"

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
                                            activeSheet = .emojiPicker(message.id)
                                        },
                                        onPresentActions: {
                                            activeSheet = .actions(message)
                                        }
                                    )
                                case .unreadSeparator:
                                    UnreadSeparator()
                                }
                            }

                            Color.clear
                                .frame(height: 1)
                                .id(bottomAnchorID)
                        }
                        .padding(.horizontal, 20)
                        .padding(.top, 20)
                        .padding(.bottom, 20)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onAppear {
                        lastScrolledMessageID = messages.last?.id
                        scrollToBottom(using: proxy, animated: false)
                        scheduleSettledInitialScroll(using: proxy)
                        model.markCurrentRoomRead()
                    }
                    .onDisappear {
                        initialScrollTask?.cancel()
                    }
                    .onChange(of: model.roomID) { _, _ in
                        initialScrollTask?.cancel()
                        lastScrolledMessageID = nil
                    }
                    .onChange(of: messages.last?.id) { oldValue, newValue in
                        guard let newValue, newValue != lastScrolledMessageID else { return }
                        initialScrollTask?.cancel()
                        lastScrolledMessageID = newValue
                        scrollToBottom(using: proxy, animated: oldValue != nil)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .sheet(item: $activeSheet) { item in
                    switch item {
                    case .actions(let message):
                        MessageActionsSheet(
                            message: message,
                            customEmojis: model.selectedBootstrap?.emojis ?? [],
                            currentUserID: model.selectedBootstrap?.user.id ?? model.selectedServer?.userID ?? "",
                            canStartDM: message.userID != (model.selectedBootstrap?.user.id ?? model.selectedServer?.userID ?? ""),
                            canDelete: model.canDeleteMessage(message),
                            onSelectReaction: { emoji in
                                activeSheet = nil
                                Task { await model.toggleReaction(emoji: emoji, messageID: message.id) }
                            },
                            onAddReaction: {
                                activeSheet = .emojiPicker(message.id)
                            },
                            onStartDM: {
                                activeSheet = nil
                                Task { await model.findOrCreateConversation(with: [message.userID]) }
                            },
                            onDelete: {
                                activeSheet = nil
                                Task { await model.deleteMessage(message) }
                            }
                        )
                    case .emojiPicker(let messageID):
                        EmojiPickerView(
                            customEmojis: model.selectedBootstrap?.emojis ?? []
                        ) { emoji in
                            Task { await model.toggleReaction(emoji: emoji, messageID: messageID) }
                        }
                    }
                }
            }
        }
    }

    private func scrollToBottom(using proxy: ScrollViewProxy, animated: Bool) {
        let scroll = {
            proxy.scrollTo(bottomAnchorID, anchor: .bottom)
        }

        if animated {
            withAnimation {
                scroll()
            }
        } else {
            scroll()
        }
    }

    private func scheduleSettledInitialScroll(using proxy: ScrollViewProxy) {
        initialScrollTask?.cancel()
        initialScrollTask = Task { @MainActor in
            await Task.yield()
            guard !Task.isCancelled else { return }
            scrollToBottom(using: proxy, animated: false)

            try? await Task.sleep(for: .milliseconds(120))
            guard !Task.isCancelled else { return }
            scrollToBottom(using: proxy, animated: false)
        }
    }
}

private struct MessageActionsSheet: View {
    let message: Message
    let customEmojis: [Emoji]
    let currentUserID: String
    let canStartDM: Bool
    let canDelete: Bool
    let onSelectReaction: (String) -> Void
    let onAddReaction: () -> Void
    let onStartDM: () -> Void
    let onDelete: () -> Void

    @StateObject private var recents = RecentEmojis.shared

    private var quickEmojis: [String] {
        let fallback = ["❤️", "😂", "😭", "👌", "👍", "🙏"]
        var values: [String] = []
        for emoji in recents.emojis + fallback where !values.contains(emoji) {
            values.append(emoji)
            if values.count == 5 { break }
        }
        return values
    }

    var body: some View {
        VStack(spacing: 14) {
            dragHandle

            quickReactionRow

            if canStartDM || canDelete {
                actionGroup {
                    if canStartDM {
                        actionButton(title: "Send Message", systemImage: "bubble.left.and.bubble.right", action: onStartDM)
                    }
                    if canDelete {
                        actionButton(title: "Delete Message", systemImage: "trash", role: .destructive, action: onDelete)
                    }
                }
            }
        }
        .padding(.horizontal, 18)
        .padding(.bottom, 12)
        .presentationDetents([.height(sheetHeight), .medium])
    }

    private var sheetHeight: CGFloat {
        let actionCount = [canStartDM, canDelete].filter { $0 }.count
        return actionCount == 0 ? 115 : 145 + CGFloat(actionCount * 57)
    }

    private var dragHandle: some View {
        Capsule()
            .fill(.tertiary)
            .frame(width: 36, height: 5)
            .padding(.top, 10)
    }

    private var quickReactionRow: some View {
        HStack(spacing: 5) {
            ForEach(quickEmojis, id: \.self) { emoji in
                QuickReactionButton(
                    emoji: emoji,
                    customEmoji: customEmoji(forCode: emoji),
                    isSelected: isSelectedReaction(emoji)
                ) {
                    recents.record(emoji)
                    onSelectReaction(emoji)
                }
            }

            Button(action: onAddReaction) {
                Image(systemName: "face.smiling")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(.secondary)
                    .frame(width: 44, height: 44)
                    .background(Circle().fill(.quaternary))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Add reaction")
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 2)
    }

    private func actionGroup<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        VStack(spacing: 0) {
            content()
        }
        .padding(.horizontal, 4)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(.quaternary)
        )
    }

    private func actionButton(
        title: String,
        systemImage: String,
        role: ButtonRole? = nil,
        action: @escaping () -> Void
    ) -> some View {
        Button(role: role, action: action) {
            Label {
                Text(title)
                    .font(.body.weight(.semibold))
            } icon: {
                Image(systemName: systemImage)
                    .font(.title3.weight(.semibold))
                    .frame(width: 28)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 18)
            .padding(.vertical, 16)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private func customEmoji(forCode code: String) -> Emoji? {
        guard code.hasPrefix(":"), code.hasSuffix(":"), code.count > 2 else { return nil }
        let name = String(code.dropFirst().dropLast())
        return customEmojis.first { $0.name == name }
    }

    private func isSelectedReaction(_ emoji: String) -> Bool {
        message.reactions.contains { reaction in
            reaction.emoji == emoji && reaction.userIDs.contains(currentUserID)
        }
    }
}

private struct QuickReactionButton: View {
    let emoji: String
    let customEmoji: Emoji?
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Group {
                if let customEmoji, let url = URL(string: customEmoji.imageUrl) {
                    AsyncImage(url: url) { image in
                        image.resizable().scaledToFit()
                    } placeholder: {
                        Text(emoji)
                            .font(.caption2)
                    }
                    .frame(width: 30, height: 30)
                } else {
                    Text(emoji)
                        .font(.title2)
                }
            }
            .frame(width: 44, height: 44)
            .background(
                Circle().fill(isSelected ? AnyShapeStyle(Color.accentColor.opacity(0.18)) : AnyShapeStyle(.quaternary))
            )
            .overlay(
                Circle().strokeBorder(isSelected ? Color.accentColor : Color.clear, lineWidth: 2)
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("React with \(emoji)")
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
