import SwiftUI
import BlabCore

struct MessageComposerView: View {
    @Bindable var model: AppModel
    @State private var showsEmojiPicker = false

    var body: some View {
        VStack(spacing: 0) {
            if let error = model.sendError {
                SendErrorBanner(message: error, onRetry: {
                    Task { await model.retrySend() }
                }, onDismiss: {
                    model.sendError = nil
                })
            }

            if !model.mentionSuggestions.isEmpty {
                MentionSuggestionsView(suggestions: model.mentionSuggestions) { suggestion in
                    model.acceptSuggestion(suggestion)
                }
            }

            HStack(alignment: .center, spacing: 12) {
                Button {
                    showsEmojiPicker = true
                } label: {
                    Image(systemName: "face.smiling")
                        .font(.title3)
                }
                .buttonStyle(.plain)
                .foregroundStyle(.secondary)
                .accessibilityLabel("Insert emoji")

                TextField("Message \(composerPlaceholder)", text: $model.draftMessage, axis: .vertical)
                    .textFieldStyle(.plain)
                    .lineLimit(1...4)
                    .accessibilityIdentifier("message-composer")

                Button("Send") {
                    Task { await model.sendDraft() }
                }
                .buttonStyle(.borderedProminent)
                .disabled(model.selectedRoom == nil || model.draftMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                .accessibilityIdentifier("send-message-button")
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .glassEffect(.regular, in: .capsule)
            .padding(.horizontal, 12)
            .padding(.bottom, 4)
        }
        .sheet(isPresented: $showsEmojiPicker) {
            EmojiPickerView(customEmojis: model.selectedBootstrap?.emojis ?? [], title: "Insert Emoji") { emoji in
                insertEmoji(emoji)
            }
        }
    }

    private var composerPlaceholder: String {
        guard let room = model.selectedRoom else { return "#room" }
        if room.type == .dm {
            return model.displayName(for: room)
        }
        return "#\(room.name)"
    }

    private func insertEmoji(_ emoji: String) {
        let needsLeadingSpace = !model.draftMessage.isEmpty && !model.draftMessage.hasSuffix(" ")
        model.draftMessage += needsLeadingSpace ? " \(emoji)" : emoji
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

// MARK: - Mention Suggestions

private struct MentionSuggestionsView: View {
    let suggestions: [AppModel.MentionSuggestion]
    let onSelect: (AppModel.MentionSuggestion) -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(suggestions) { suggestion in
                    Button {
                        onSelect(suggestion)
                    } label: {
                        HStack(spacing: 10) {
                            Image(systemName: suggestion.isChannel ? "number" : "person")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                                .frame(width: 20)
                            Text(suggestion.displayName)
                                .font(.subheadline)
                                .foregroundStyle(.primary)
                            Spacer()
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)

                    if suggestion.id != suggestions.last?.id {
                        Divider().padding(.leading, 46)
                    }
                }
            }
        }
        .frame(maxHeight: 200)
        .background(.ultraThinMaterial, in: RoundedRectangle(cornerRadius: 12))
        .shadow(color: .black.opacity(0.1), radius: 8, y: -2)
        .padding(.horizontal, 12)
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return MessageComposerView(model: model)
}
