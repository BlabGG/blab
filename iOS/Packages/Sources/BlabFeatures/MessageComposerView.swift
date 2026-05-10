import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import BlabCore

#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

struct MessageComposerView: View {
    @Bindable var model: AppModel
    @State private var showsEmojiPicker = false
    @State private var showsAttachmentMenu = false
    @State private var showsPhotoPicker = false
    @State private var selectedPhotoItems: [PhotosPickerItem] = []
    @State private var showsFileImporter = false
    @State private var isPreparingAttachments = false
    @State private var attachmentError: String?
    @State private var draftSelection = NSRange(location: 0, length: 0)

    var body: some View {
        VStack(spacing: 0) {
            if let error = model.sendError {
                SendErrorBanner(message: error, onRetry: {
                    Task { await model.retrySend() }
                }, onDismiss: {
                    model.sendError = nil
                })
            }

            if let attachmentError {
                AttachmentErrorBanner(message: attachmentError) {
                    self.attachmentError = nil
                }
            }

            if !model.mentionSuggestions.isEmpty {
                MentionSuggestionsView(
                    suggestions: model.mentionSuggestions,
                    users: model.selectedBootstrap?.users ?? [],
                    serverBaseURL: model.selectedServer?.url
                ) { suggestion in
                    model.acceptSuggestion(suggestion)
                }
            }

            if !model.draftAttachments.isEmpty {
                DraftAttachmentsStrip(attachments: model.draftAttachments) { id in
                    model.removeDraftAttachment(id: id)
                }
            }

            HStack(alignment: .center, spacing: 12) {
                Button {
                    withAnimation(.snappy(duration: 0.18)) {
                        showsAttachmentMenu.toggle()
                    }
                } label: {
                    Image(systemName: "plus")
                        .font(.title3.weight(.semibold))
                        .frame(width: 24, height: 24)
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .disabled(attachmentControlsDisabled)
                .accessibilityLabel("Add attachment")
                .accessibilityIdentifier("attachment-menu-button")

                Button {
                    showsAttachmentMenu = false
                    showsEmojiPicker = true
                } label: {
                    Image(systemName: "face.smiling")
                        .font(.title3)
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .accessibilityLabel("Insert emoji")

                CustomEmojiComposerTextView(
                    text: $model.draftMessage,
                    selectedRange: $draftSelection,
                    placeholder: "Message \(composerPlaceholder)",
                    emojis: model.selectedBootstrap?.emojis ?? [],
                    users: model.selectedBootstrap?.users ?? [],
                    rooms: model.selectedBootstrap?.rooms ?? [],
                    roles: model.selectedBootstrap?.roles ?? [],
                    emojiImageCache: model.emojiImageCache,
                    minLines: 1,
                    maxLines: 4
                )
                    .accessibilityIdentifier("message-composer")
                    .onTapGesture {
                        showsAttachmentMenu = false
                    }

                Button("Send") {
                    showsAttachmentMenu = false
                    Task { await model.sendDraft() }
                }
                .buttonStyle(.borderedProminent)
                .disabled(!canSend)
                .accessibilityIdentifier("send-message-button")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .glassEffect(.regular, in: .capsule)
            .padding(.horizontal, 12)
            .padding(.bottom, 4)
            .overlay(alignment: .topLeading) {
                if showsAttachmentMenu {
                    AttachmentOptionsMenu(
                        onAttachPhoto: {
                            withAnimation(.snappy(duration: 0.14)) {
                                showsAttachmentMenu = false
                            }
                            showsPhotoPicker = true
                        },
                        onAttachFile: {
                            withAnimation(.snappy(duration: 0.14)) {
                                showsAttachmentMenu = false
                            }
                            showsFileImporter = true
                        }
                    )
                    .padding(.leading, 18)
                    .offset(y: -122)
                    .transition(
                        .scale(scale: 0.82, anchor: .bottomLeading)
                        .combined(with: .opacity)
                    )
                    .zIndex(1)
                }
            }
        }
        .animation(.snappy(duration: 0.22, extraBounce: 0.08), value: showsAttachmentMenu)
        .sheet(isPresented: $showsEmojiPicker) {
            EmojiPickerView(customEmojis: model.selectedBootstrap?.emojis ?? [], title: "Insert Emoji") { emoji in
                insertEmoji(emoji)
            }
        }
        .fileImporter(
            isPresented: $showsFileImporter,
            allowedContentTypes: [.item],
            allowsMultipleSelection: true
        ) { result in
            Task { await loadImportedFiles(result) }
        }
        .photosPicker(
            isPresented: $showsPhotoPicker,
            selection: $selectedPhotoItems,
            maxSelectionCount: max(1, model.remainingDraftAttachmentSlots),
            matching: .images
        )
        .onChange(of: selectedPhotoItems) { _, items in
            Task { await loadSelectedPhotos(items) }
        }
    }

    private var composerPlaceholder: String {
        guard let room = model.selectedRoom else { return "#room" }
        if room.type == .dm {
            return model.displayName(for: room)
        }
        return "#\(room.name)"
    }

    private var canSend: Bool {
        guard model.selectedRoom != nil, !isPreparingAttachments else { return false }
        return !model.draftMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            || !model.draftAttachments.isEmpty
    }

    private var attachmentControlsDisabled: Bool {
        model.selectedRoom == nil
            || isPreparingAttachments
            || model.remainingDraftAttachmentSlots == 0
    }

    private func insertEmoji(_ emoji: String) {
        let insertion = emojiInsertionText(emoji, in: model.draftMessage, range: draftSelection)
        draftSelection = insertion.selection
        model.draftMessage = insertion.text
    }

    @MainActor
    private func loadSelectedPhotos(_ items: [PhotosPickerItem]) async {
        guard !items.isEmpty else { return }
        isPreparingAttachments = true
        attachmentError = nil
        defer {
            isPreparingAttachments = false
            selectedPhotoItems = []
        }

        do {
            var uploads: [MessageAttachmentUpload] = []
            for (index, item) in items.prefix(model.remainingDraftAttachmentSlots).enumerated() {
                guard let data = try await item.loadTransferable(type: Data.self) else {
                    throw DraftAttachmentSelectionError.unreadable
                }
                uploads.append(
                    makeAttachmentUpload(
                        data: data,
                        filename: generatedPhotoFilename(index: index, data: data, contentTypes: item.supportedContentTypes),
                        contentTypes: item.supportedContentTypes,
                        preferredMIMEType: detectedMIMEType(for: data)
                    )
                )
            }
            try model.addDraftAttachments(uploads)
        } catch let error as LocalizedError {
            attachmentError = error.localizedDescription
        } catch {
            attachmentError = "Unable to load that attachment."
        }
    }

    @MainActor
    private func loadImportedFiles(_ result: Result<[URL], Error>) async {
        isPreparingAttachments = true
        attachmentError = nil
        defer { isPreparingAttachments = false }

        do {
            let urls = try result.get()
            var uploads: [MessageAttachmentUpload] = []
            for url in urls.prefix(model.remainingDraftAttachmentSlots) {
                let didStartAccessing = url.startAccessingSecurityScopedResource()
                defer {
                    if didStartAccessing {
                        url.stopAccessingSecurityScopedResource()
                    }
                }

                let data = try Data(contentsOf: url)
                var contentTypes = (try? url.resourceValues(forKeys: [.contentTypeKey]).contentType).map { [$0] } ?? []
                if let extensionType = UTType(filenameExtension: url.pathExtension) {
                    contentTypes.append(extensionType)
                }
                uploads.append(
                    makeAttachmentUpload(
                        data: data,
                        filename: normalizedFilename(for: url, contentTypes: contentTypes),
                        contentTypes: contentTypes
                    )
                )
            }
            try model.addDraftAttachments(uploads)
        } catch let error as LocalizedError {
            attachmentError = error.localizedDescription
        } catch {
            attachmentError = "Unable to load that file."
        }
    }

    private func makeAttachmentUpload(
        data: Data,
        filename: String,
        contentTypes: [UTType],
        preferredMIMEType: String? = nil
    ) -> MessageAttachmentUpload {
        let mimeType = preferredMIMEType
            ?? contentTypes
            .compactMap(\.preferredMIMEType)
            .first
            ?? detectedMIMEType(for: data)
            ?? "application/octet-stream"
        return MessageAttachmentUpload(data: data, filename: filename, mimeType: mimeType)
    }

    private func generatedPhotoFilename(index: Int, data: Data, contentTypes: [UTType]) -> String {
        let ext = detectedFilenameExtension(forMIMEType: detectedMIMEType(for: data))
            ?? contentTypes
            .first(where: { $0.preferredMIMEType?.hasPrefix("image/") == true })?
            .preferredFilenameExtension
            ?? detectedFilenameExtension(forMIMEType: contentTypes.compactMap(\.preferredMIMEType).first)
            ?? "jpg"
        return "image-\(UUID().uuidString.prefix(8))-\(index + 1).\(ext)"
    }

    private func normalizedFilename(for url: URL, contentTypes: [UTType]) -> String {
        let rawName = url.lastPathComponent.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !rawName.isEmpty, rawName != "/" else {
            let ext = contentTypes.compactMap(\.preferredFilenameExtension).first
            return ext.map { "attachment.\($0)" } ?? "attachment"
        }
        return rawName
    }

    private func detectedMIMEType(for data: Data) -> String? {
        let bytes = [UInt8](data.prefix(12))
        if bytes.starts(with: [0xFF, 0xD8, 0xFF]) { return "image/jpeg" }
        if bytes.starts(with: [0x89, 0x50, 0x4E, 0x47]) { return "image/png" }
        if bytes.starts(with: [0x47, 0x49, 0x46]) { return "image/gif" }
        if bytes.count >= 12,
           String(bytes: bytes[0..<4], encoding: .ascii) == "RIFF",
           String(bytes: bytes[8..<12], encoding: .ascii) == "WEBP" {
            return "image/webp"
        }
        if bytes.count >= 12,
           String(bytes: bytes[4..<8], encoding: .ascii) == "ftyp",
           let brand = String(bytes: bytes[8..<12], encoding: .ascii)?.trimmingCharacters(in: .whitespaces) {
            switch brand {
            case "heic", "heix", "hevc", "hevx":
                return "image/heic"
            case "mif1", "msf1":
                return "image/heif"
            case "avif", "avis":
                return "image/avif"
            default:
                break
            }
        }
        return nil
    }

    private func detectedFilenameExtension(forMIMEType mimeType: String?) -> String? {
        switch mimeType?.lowercased() {
        case "image/jpeg": "jpg"
        case "image/png": "png"
        case "image/gif": "gif"
        case "image/webp": "webp"
        case "image/heic": "heic"
        case "image/heif": "heif"
        case "image/avif": "avif"
        default: nil
        }
    }
}

// MARK: - Send Error Banner

private struct SendErrorBanner: View {
    let message: String
    let onRetry: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(.red)
            Text(message)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(2)
            Spacer()
            Button("Retry", action: onRetry)
                .font(.caption.weight(.semibold))
            Button(action: onDismiss) {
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
}

private struct AttachmentErrorBanner: View {
    let message: String
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(.orange)
            Text(message)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(2)
            Spacer()
            Button(action: onDismiss) {
                Image(systemName: "xmark")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.secondary)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(.orange.opacity(0.1), in: RoundedRectangle(cornerRadius: 10))
        .padding(.horizontal, 12)
    }
}

private struct AttachmentOptionsMenu: View {
    let onAttachPhoto: () -> Void
    let onAttachFile: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: onAttachFile) {
                Label("File", systemImage: "paperclip")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 12)
            }
            .accessibilityIdentifier("attach-file-button")

            Divider()
                .padding(.leading, 42)

            Button(action: onAttachPhoto) {
                Label("Photo", systemImage: "photo")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.vertical, 12)
            }
            .accessibilityIdentifier("attach-photo-button")
        }
        .font(.title3)
        .buttonStyle(.plain)
        .foregroundStyle(.primary)
        .labelStyle(.titleAndIcon)
        .symbolVariant(.none)
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
        .frame(width: 250, alignment: .leading)
        .background {
            AttachmentOptionsMenuBackground()
        }
        .overlay {
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .stroke(.separator.opacity(0.16), lineWidth: 1)
        }
        .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
    }
}

private struct AttachmentOptionsMenuBackground: View {
    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 24, style: .continuous)
        ZStack {
            shape.fill(.regularMaterial)
            shape.fill(panelTint)
        }
    }

    private var panelTint: Color {
        #if canImport(UIKit)
        Color(uiColor: .secondarySystemBackground).opacity(0.58)
        #elseif canImport(AppKit)
        Color(nsColor: .windowBackgroundColor).opacity(0.58)
        #else
        Color.secondary.opacity(0.16)
        #endif
    }
}

private struct DraftAttachmentsStrip: View {
    let attachments: [MessageAttachmentUpload]
    let onRemove: (MessageAttachmentUpload.ID) -> Void

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(attachments) { attachment in
                    DraftAttachmentPreview(attachment: attachment) {
                        onRemove(attachment.id)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 8)
        }
    }
}

private struct DraftAttachmentPreview: View {
    let attachment: MessageAttachmentUpload
    let onRemove: () -> Void

    private var isImage: Bool {
        attachment.mimeType.lowercased().hasPrefix("image/")
    }

    var body: some View {
        HStack(spacing: 8) {
            thumbnail
                .frame(width: 42, height: 42)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))

            VStack(alignment: .leading, spacing: 2) {
                Text(attachment.filename)
                    .font(.caption.weight(.medium))
                    .lineLimit(1)
                    .truncationMode(.middle)
                Text(ByteCountFormatter.string(fromByteCount: Int64(attachment.data.count), countStyle: .file))
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
            .frame(width: 126, alignment: .leading)

            Button(action: onRemove) {
                Image(systemName: "xmark")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.secondary)
                    .frame(width: 22, height: 22)
                    .background(.background, in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Remove \(attachment.filename)")
        }
        .padding(8)
        .frame(width: 222, height: 62)
        .background(.quaternary, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .stroke(.separator.opacity(0.18), lineWidth: 1)
        }
    }

    @ViewBuilder
    private var thumbnail: some View {
        if isImage, let image = PlatformImage(data: attachment.data) {
            DraftAttachmentImage(image: image)
        } else {
            Image(systemName: isImage ? "photo" : "doc.fill")
                .font(.title3)
                .foregroundStyle(.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(.background.opacity(0.45))
        }
    }
}

private struct DraftAttachmentImage: View {
    let image: PlatformImage

    var body: some View {
        #if os(macOS)
        Image(nsImage: image)
            .resizable()
            .scaledToFill()
        #else
        Image(uiImage: image)
            .resizable()
            .scaledToFill()
        #endif
    }
}

private enum DraftAttachmentSelectionError: LocalizedError {
    case unreadable

    var errorDescription: String? {
        switch self {
        case .unreadable:
            "Unable to read that attachment."
        }
    }
}

// MARK: - Mention Suggestions

private struct MentionSuggestionsView: View {
    let suggestions: [AppModel.MentionSuggestion]
    let users: [User]
    let serverBaseURL: URL?
    let onSelect: (AppModel.MentionSuggestion) -> Void

    private let rowHeight: CGFloat = 52
    private let maxVisibleRows = 6

    private var visibleRowCount: Int {
        min(suggestions.count, maxVisibleRows)
    }

    private var listHeight: CGFloat {
        CGFloat(visibleRowCount) * rowHeight
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                LazyVStack(spacing: 0) {
                    ForEach(Array(suggestions.enumerated()), id: \.element.id) { index, suggestion in
                        MentionSuggestionRow(
                            suggestion: suggestion,
                            user: user(for: suggestion),
                            serverBaseURL: serverBaseURL
                        ) {
                            onSelect(suggestion)
                        }

                        if index < suggestions.count - 1 {
                            Divider()
                                .opacity(0.55)
                                .padding(.leading, 58)
                        }
                    }
                }
                .padding(.vertical, 6)
            }
            .scrollIndicators(suggestions.count > maxVisibleRows ? .visible : .hidden)
            .frame(height: listHeight + 12)
        }
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .background(
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .fill(.primary.opacity(0.035))
        )
        .glassEffect(.regular, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(.white.opacity(0.12), lineWidth: 0.7)
        }
        .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
        .padding(.horizontal, 12)
        .padding(.bottom, 8)
        .transition(.move(edge: .bottom).combined(with: .opacity))
    }

    private func user(for suggestion: AppModel.MentionSuggestion) -> User? {
        guard !suggestion.isChannel else { return nil }
        return users.first { $0.id == suggestion.id }
    }
}

private struct MentionSuggestionRow: View {
    let suggestion: AppModel.MentionSuggestion
    let user: User?
    let serverBaseURL: URL?
    let onSelect: () -> Void

    private var tint: Color {
        suggestion.isChannel ? .accentColor : .secondary
    }

    private var kindLabel: String {
        suggestion.isChannel ? "Channel" : "Member"
    }

    var body: some View {
        Button(action: onSelect) {
            HStack(spacing: 12) {
                leadingAvatar

                VStack(alignment: .leading, spacing: 2) {
                    Text(suggestion.displayName)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Text(kindLabel)
                        .font(.caption2.weight(.medium))
                        .foregroundStyle(.secondary)
                        .textCase(.uppercase)
                }

                Spacer(minLength: 12)

                Image(systemName: "return")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(.tertiary)
            }
            .frame(height: 52)
            .padding(.horizontal, 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var leadingAvatar: some View {
        if let user {
            UserAvatar(user: user, size: 34, baseURL: serverBaseURL)
        } else {
            ZStack {
                Circle()
                    .fill(tint.opacity(0.18))
                Image(systemName: "number")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(tint)
            }
            .frame(width: 34, height: 34)
        }
    }
}

#Preview("Mention Suggestions") {
    let users = [
        User(id: "root", username: "root", createdAt: .distantPast),
        User(id: "bear", username: "Bear", createdAt: .distantPast),
    ]

    VStack {
        Spacer()
        MentionSuggestionsView(
            suggestions: [
                .init(id: "root", displayName: "root", insertText: "@root ", isChannel: false),
                .init(id: "bear", displayName: "Bear", insertText: "@Bear ", isChannel: false),
                .init(id: "general", displayName: "general", insertText: "#general ", isChannel: true),
            ],
            users: users,
            serverBaseURL: nil,
            onSelect: { _ in }
        )
    }
    .padding()
    .background(.black)
}

#Preview("Overflowing Mention Suggestions") {
    VStack {
        Spacer()
        MentionSuggestionsView(
            suggestions: [
                .init(id: "one", displayName: "general", insertText: "#general ", isChannel: true),
                .init(id: "two", displayName: "ios-dev", insertText: "#ios-dev ", isChannel: true),
                .init(id: "three", displayName: "design", insertText: "#design ", isChannel: true),
                .init(id: "four", displayName: "shipping", insertText: "#shipping ", isChannel: true),
                .init(id: "five", displayName: "support", insertText: "#support ", isChannel: true),
                .init(id: "six", displayName: "random", insertText: "#random ", isChannel: true),
                .init(id: "seven", displayName: "launch", insertText: "#launch ", isChannel: true),
            ],
            users: [],
            serverBaseURL: nil,
            onSelect: { _ in }
        )
    }
    .padding()
    .background(.black)
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return MessageComposerView(model: model)
}
