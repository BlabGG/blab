import SwiftUI
import BlabCore

struct DMComposerSheet: View {
    enum Mode {
        case create
        case addMembers(Conversation)

        var title: String {
            switch self {
            case .create: "New Direct Message"
            case .addMembers: "Add Members"
            }
        }

        var actionTitle: String {
            switch self {
            case .create: "Start"
            case .addMembers: "Add"
            }
        }
    }

    @Bindable var model: AppModel
    let mode: Mode

    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var selectedUserIDs: Set<String> = []
    @State private var isSubmitting = false
    @State private var errorMessage: String?

    private var excludedIDs: Set<String> {
        switch mode {
        case .create:
            []
        case .addMembers(let conversation):
            Set(conversation.members.map(\.id))
        }
    }

    private var users: [User] {
        let candidates = model.candidateDMUsers(excluding: excludedIDs)
        guard let normalizedQuery = DMUserSearch.normalized(query) else { return candidates }
        return candidates.filter { DMUserSearch.matches($0, query: normalizedQuery) }
    }

    var body: some View {
        List {
            if case .addMembers(let conversation) = mode {
                Section("Current") {
                    DMMemberSummary(conversation: conversation, model: model)
                }
            }

            Section {
                TextField("Search users", text: $query)
                    .autocorrectionDisabled()
                    .accessibilityIdentifier("dm-user-search")
            }

            Section("People") {
                if users.isEmpty {
                    ContentUnavailableView("No People Found", systemImage: "person.crop.circle.badge.questionmark")
                        .frame(maxWidth: .infinity)
                        .listRowBackground(Color.clear)
                } else {
                    ForEach(users) { user in
                        Button {
                            toggle(user)
                        } label: {
                            HStack(spacing: 12) {
                                UserAvatar(user: user, size: 32)
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(user.username)
                                        .foregroundStyle(.primary)
                                    if user.nameplate?.isEmpty == false {
                                        Text(user.nameplate ?? "")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                            .lineLimit(1)
                                    }
                                }
                                Spacer()
                                Image(systemName: selectedUserIDs.contains(user.id) ? "checkmark.circle.fill" : "circle")
                                    .foregroundStyle(selectedUserIDs.contains(user.id) ? Color.accentColor : Color.secondary.opacity(0.45))
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("dm-user-\(user.id)")
                    }
                }
            }

            if let errorMessage {
                Section {
                    Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle(mode.title)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Cancel") { dismiss() }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(mode.actionTitle) {
                    Task { await submit() }
                }
                .disabled(selectedUserIDs.isEmpty || isSubmitting)
            }
        }
    }

    private func toggle(_ user: User) {
        if selectedUserIDs.contains(user.id) {
            selectedUserIDs.remove(user.id)
        } else {
            selectedUserIDs.insert(user.id)
        }
        errorMessage = nil
    }

    private func submit() async {
        guard !selectedUserIDs.isEmpty, !isSubmitting else { return }
        isSubmitting = true
        errorMessage = nil
        let succeeded: Bool
        switch mode {
        case .create:
            succeeded = await model.findOrCreateConversation(with: selectedUserIDs)
        case .addMembers(let conversation):
            succeeded = await model.addMembers(selectedUserIDs, to: conversation)
        }
        isSubmitting = false
        if succeeded {
            dismiss()
        } else {
            errorMessage = "Unable to update this direct message. Please try again."
        }
    }
}

enum DMUserSearch {
    static func normalized(_ query: String) -> String? {
        let trimmed = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let strippedMention = trimmed.first == "@" ? String(trimmed.dropFirst()) : trimmed
        return strippedMention.isEmpty ? nil : strippedMention
    }

    static func matches(_ user: User, query: String) -> Bool {
        searchableFields(for: user).contains { field in
            field.localizedCaseInsensitiveContains(query)
        }
    }

    private static func searchableFields(for user: User) -> [String] {
        [user.username, user.nameplate]
            .compactMap { value in
                guard let value, !value.isEmpty else { return nil }
                return value
            }
    }
}

private struct DMMemberSummary: View {
    let conversation: Conversation
    let model: AppModel

    var body: some View {
        HStack(spacing: 8) {
            ForEach(model.otherMembers(in: conversation).prefix(4)) { user in
                UserAvatar(user: user, size: 28)
            }
            Text(model.displayName(for: conversation))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
    }
}

#Preview("New DM") {
    NavigationStack {
        DMComposerSheet(model: AppModel(dependencies: .localScaffold(environment: .preview)), mode: .create)
    }
}
