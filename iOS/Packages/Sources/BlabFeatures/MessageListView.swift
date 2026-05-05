import SwiftUI
import BlabCore
import BlabUI

private enum MessageSheetItem: Identifiable {
    case actions(Message)
    case emojiPicker(String)
    case userProfile(User)

    var id: String {
        switch self {
        case .actions(let message): return "actions-\(message.id)"
        case .emojiPicker(let messageID): return "emoji-\(messageID)"
        case .userProfile(let user): return "user-\(user.id)"
        }
    }
}

struct MessageListView: View {
    @Bindable var model: AppModel
    @State private var lastScrolledMessageID: String?
    @State private var initialScrollTask: Task<Void, Never>?
    @State private var activeSheet: MessageSheetItem?
    @State private var pushedChannelRoomID: String?
    @State private var isPushedChannelPresented = false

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

    private var messageUsers: [User] {
        guard let bootstrap = model.selectedBootstrap else { return [] }
        var users = bootstrap.users
        if let index = users.firstIndex(where: { $0.id == bootstrap.user.id }) {
            users[index] = bootstrap.user
        } else {
            users.append(bootstrap.user)
        }
        return users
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
                                        users: messageUsers,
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
                                        onTapUserMention: { user in
                                            activeSheet = .userProfile(user)
                                        },
                                        onTapChannelMention: { room in
                                            pushMentionedChannel(room)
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
                    case .userProfile(let user):
                        MentionedUserProfileSheet(
                            user: user,
                            isCurrentUser: user.id == (model.selectedBootstrap?.user.id ?? model.selectedServer?.userID ?? ""),
                            onSendMessage: {
                                activeSheet = nil
                                Task { await model.findOrCreateConversation(with: [user.id]) }
                            }
                        )
                    }
                }
                .navigationDestination(isPresented: $isPushedChannelPresented) {
                    if let pushedChannelRoomID {
                        MentionedChannelDestination(model: model, roomID: pushedChannelRoomID)
                    }
                }
                .onChange(of: isPushedChannelPresented) { oldValue, newValue in
                    if oldValue, !newValue {
                        pushedChannelRoomID = nil
                    }
                }
            }
        }
    }

    private func pushMentionedChannel(_ room: Room) {
        guard room.type == .text, room.id != model.roomID else { return }
        pushedChannelRoomID = room.id
        isPushedChannelPresented = true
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

private struct MentionedChannelDestination: View {
    @Bindable var model: AppModel
    let roomID: String
    @State private var timelineState: Loadable<[Message]> = .idle
    @State private var draftMessage = ""
    @State private var sendError: String?
    @State private var activeSheet: MessageSheetItem?

    private var room: Room? {
        model.selectedBootstrap?.rooms.first { $0.id == roomID && $0.type == .text }
    }

    private var messageUsers: [User] {
        guard let bootstrap = model.selectedBootstrap else { return [] }
        var users = bootstrap.users
        if let index = users.firstIndex(where: { $0.id == bootstrap.user.id }) {
            users[index] = bootstrap.user
        } else {
            users.append(bootstrap.user)
        }
        return users
    }

    var body: some View {
        if let room {
            VStack(spacing: 0) {
                timeline
                composer(for: room)
            }
            .mentionedChannelNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .principal) {
                    MentionedChannelTitlePill(room: room, onlineCount: onlineCount)
                }
            }
            .task(id: roomID) {
                await loadMessages()
            }
            .onChange(of: latestMessageID) { _, newValue in
                model.markRoomRead(roomID: roomID, latestMessageID: newValue)
            }
            .sheet(item: $activeSheet) { item in
                switch item {
                case .actions:
                    EmptyView()
                case .emojiPicker(let messageID):
                    EmojiPickerView(
                        customEmojis: model.selectedBootstrap?.emojis ?? []
                    ) { emoji in
                        Task { await toggleReaction(emoji: emoji, messageID: messageID) }
                    }
                case .userProfile(let user):
                    MentionedUserProfileSheet(
                        user: user,
                        isCurrentUser: user.id == (model.selectedBootstrap?.user.id ?? model.selectedServer?.userID ?? ""),
                        onSendMessage: {
                            activeSheet = nil
                            Task { await model.findOrCreateConversation(with: [user.id]) }
                        }
                    )
                }
            }
        } else {
            ContentUnavailableView("Channel Missing", systemImage: "number", description: Text("This channel is no longer available."))
        }
    }

    @ViewBuilder
    private var timeline: some View {
        switch timelineState {
        case .idle, .loading:
            VStack(spacing: 16) {
                ProgressView()
                Text("Loading timeline")
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .failed(let message):
            BlabFeatureCard(title: "Timeline unavailable", detail: message, systemImage: "bolt.horizontal.circle")
                .padding()
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        case .loaded(let messages):
            if messages.isEmpty {
                ContentUnavailableView("No messages yet", systemImage: "bubble.left.and.bubble.right", description: Text("Be the first to send a message."))
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 14) {
                            ForEach(messages) { message in
                                MessageRow(
                                    message: message,
                                    users: messageUsers,
                                    rooms: model.selectedBootstrap?.rooms ?? [],
                                    currentUserID: model.selectedServer?.userID ?? "",
                                    emojis: model.selectedBootstrap?.emojis ?? [],
                                    emojiImageCache: model.emojiImageCache,
                                    onToggleReaction: { emoji in
                                        Task { await toggleReaction(emoji: emoji, messageID: message.id) }
                                    },
                                    onAddReaction: {
                                        activeSheet = .emojiPicker(message.id)
                                    },
                                    onTapUserMention: { user in
                                        activeSheet = .userProfile(user)
                                    }
                                )
                            }

                            Color.clear
                                .frame(height: 1)
                                .id("__pushed_bottom__")
                        }
                        .padding(.horizontal, 20)
                        .padding(.top, 20)
                        .padding(.bottom, 20)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onAppear {
                        proxy.scrollTo("__pushed_bottom__", anchor: .bottom)
                    }
                    .onChange(of: messages.last?.id) { _, _ in
                        withAnimation {
                            proxy.scrollTo("__pushed_bottom__", anchor: .bottom)
                        }
                    }
                }
            }
        }
    }

    private func composer(for room: Room) -> some View {
        VStack(spacing: 0) {
            if let sendError {
                HStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                    Text(sendError)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                    Spacer()
                    Button {
                        self.sendError = nil
                    } label: {
                        Image(systemName: "xmark")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(.secondary)
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .background(.red.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
                .padding(.horizontal, 12)
            }

            HStack(alignment: .center, spacing: 12) {
                TextField("Message #\(room.name)", text: $draftMessage, axis: .vertical)
                    .textFieldStyle(.plain)
                    .lineLimit(1...4)
                    .accessibilityIdentifier("message-composer")

                Button("Send") {
                    Task { await sendDraft() }
                }
                .buttonStyle(.borderedProminent)
                .disabled(draftMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityIdentifier("send-message-button")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .glassEffect(.regular, in: .capsule)
            .padding(.horizontal, 12)
            .padding(.bottom, 4)
        }
    }

    private var latestMessageID: String? {
        guard case .loaded(let messages) = timelineState else { return nil }
        return messages.last?.id
    }

    private var onlineCount: Int {
        guard let users = model.selectedBootstrap?.users else { return 0 }
        return users.filter { user in
            guard let lastSeenAt = user.lastSeenAt else { return false }
            return Date().timeIntervalSince(lastSeenAt) < 5 * 60
        }.count
    }

    private func loadMessages() async {
        timelineState = .loading
        do {
            let messages = try await model.messages(for: roomID)
            timelineState = .loaded(messages)
            model.markRoomRead(roomID: roomID, latestMessageID: messages.last?.id)
        } catch {
            timelineState = .failed(error.localizedDescription)
        }
    }

    private func sendDraft() async {
        let trimmed = draftMessage.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        sendError = nil
        do {
            let message = try await model.sendMessage(trimmed, to: roomID)
            if case .loaded(let existing) = timelineState {
                timelineState = .loaded(existing + [message])
            } else {
                timelineState = .loaded([message])
            }
            draftMessage = ""
        } catch {
            sendError = error.localizedDescription
        }
    }

    private func toggleReaction(emoji: String, messageID: String) async {
        do {
            let reactions = try await model.toggleReaction(emoji: emoji, messageID: messageID, in: roomID)
            if case .loaded(var messages) = timelineState,
               let index = messages.firstIndex(where: { $0.id == messageID }) {
                let message = messages[index]
                messages[index] = Message(
                    id: message.id,
                    roomID: message.roomID,
                    userID: message.userID,
                    username: message.username,
                    content: message.content,
                    createdAt: message.createdAt,
                    mentions: message.mentions,
                    reactions: reactions
                )
                timelineState = .loaded(messages)
            }
        } catch {
            // The server remains the source of truth; keep the current reaction state visible.
        }
    }
}

private struct MentionedChannelTitlePill: View {
    let room: Room
    let onlineCount: Int

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 2) {
                Text("#")
                    .foregroundStyle(.secondary)
                Text(room.name)
                    .foregroundStyle(.primary)
            }
            .font(.subheadline.weight(.semibold))
            .lineLimit(1)
            .minimumScaleFactor(0.8)

            HStack(spacing: 5) {
                Circle()
                    .fill(onlineCount > 0 ? Color(red: 0.216, green: 0.788, blue: 0.561) : Color.secondary.opacity(0.58))
                    .frame(width: 6, height: 6)

                Text("\(onlineCount) Online")
                    .foregroundStyle(.secondary)
            }
            .font(.caption2)
            .lineLimit(1)
        }
        .multilineTextAlignment(.center)
        .padding(.horizontal, 26)
        .frame(minWidth: 142, maxWidth: 244, minHeight: 44, maxHeight: 44)
        .glassEffect(.regular, in: .capsule)
        .overlay {
            Capsule()
                .strokeBorder(.white.opacity(0.16), lineWidth: 1)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("#\(room.name), \(onlineCount) Online")
    }
}

private extension View {
    @ViewBuilder
    func mentionedChannelNavigationTitle() -> some View {
        #if os(iOS)
        self
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
        #else
        self
            .navigationTitle("")
        #endif
    }
}

private struct MentionedUserProfileSheet: View {
    let user: User
    let isCurrentUser: Bool
    let onSendMessage: () -> Void

    private var nameplateID: String {
        user.nameplate ?? ""
    }

    private var hasNameplateArtwork: Bool {
        NameplateCatalog.artworkURL(for: nameplateID) != nil
    }

    var body: some View {
        VStack(spacing: 18) {
            nameplateCard

            Button(action: onSendMessage) {
                Label("Send Message", systemImage: "bubble.left.and.bubble.right.fill")
                    .font(.body.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 13)
            }
            .buttonStyle(.borderedProminent)
            .disabled(isCurrentUser)
            .accessibilityHint(isCurrentUser ? "You cannot start a direct message with yourself." : "")
        }
        .padding(.horizontal, 20)
        .padding(.top, 18)
        .padding(.bottom, 18)
        .presentationDetents([.height(222), .medium])
    }

    private var nameplateCard: some View {
        HStack(spacing: 14) {
            UserAvatar(user: user, size: 52)

            Text(user.username)
                .font(.title3.weight(.bold))
                .lineLimit(1)
                .foregroundStyle(hasNameplateArtwork ? Color.white : Color.primary)
                .shadow(color: hasNameplateArtwork ? .black.opacity(0.8) : .clear, radius: 3, x: 0, y: 1)

            Spacer(minLength: 0)
        }
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: 92, alignment: .leading)
        .background {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(.quinary)
                .overlay {
                    if !nameplateID.isEmpty {
                        NameplateBackgroundView(nameplateID: nameplateID)
                    }
                }
        }
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(.separator.opacity(0.22), lineWidth: 1)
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
                    AsyncImage(url: url.blabImageVariant(width: 64)) { image in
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
