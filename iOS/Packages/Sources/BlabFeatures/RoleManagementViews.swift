import SwiftUI
import BlabCore

struct RolesManagementView: View {
    @Bindable var model: AppModel
    @State private var isCreating = false
    @State private var createdRoleID: String?
    @State private var errorMessage: String?

    private var roles: [Role] {
        model.selectedBootstrap?.roles.sorted { $0.position < $1.position } ?? []
    }

    var body: some View {
        Group {
            if model.canManageRoles {
                Form {
                    Section {
                        Button {
                            Task { await createRole() }
                        } label: {
                            Label(isCreating ? "Creating Role" : "Create Role", systemImage: "plus")
                        }
                        .disabled(isCreating)
                        .accessibilityIdentifier("roles-create-button")
                    }

                    Section {
                        if roles.isEmpty {
                            ContentUnavailableView("No Roles", systemImage: "person.badge.shield.checkmark")
                        } else {
                            ForEach(roles) { role in
                                NavigationLink {
                                    RoleEditorView(model: model, roleID: role.id)
                                } label: {
                                    RoleListRow(role: role, memberCount: model.roleMemberCount(for: role))
                                }
                                .accessibilityIdentifier("role-row-\(role.id)")
                            }
                            .onMove { source, destination in
                                Task { await model.moveRoles(fromOffsets: source, toOffset: destination) }
                            }
                        }
                    } header: {
                        Text("Roles")
                    }
                }
            } else {
                ContentUnavailableView(
                    "Roles Unavailable",
                    systemImage: "lock",
                    description: Text("You need permission to manage roles.")
                )
            }
        }
        .navigationTitle("Roles")
        .toolbar {
            #if os(iOS)
            if model.canManageRoles, roles.count > 1 {
                ToolbarItem(placement: .primaryAction) {
                    EditButton()
                }
            }
            #endif
        }
        .navigationDestination(
            isPresented: Binding(
                get: { createdRoleID != nil },
                set: { if !$0 { createdRoleID = nil } }
            )
        ) {
            if let createdRoleID {
                RoleEditorView(model: model, roleID: createdRoleID)
            }
        }
        .alert(
            "Unable to Update Roles",
            isPresented: Binding(
                get: { errorMessage != nil },
                set: { if !$0 { errorMessage = nil } }
            )
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(errorMessage ?? "")
        }
    }

    private func createRole() async {
        isCreating = true
        errorMessage = nil
        do {
            let role = try await model.createRole()
            createdRoleID = role.id
        } catch {
            errorMessage = "Failed to create role."
        }
        isCreating = false
    }
}

private struct RoleEditorView: View {
    @Bindable var model: AppModel
    let roleID: String

    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var color = ""
    @State private var icon = ""
    @State private var displaySeparately = false
    @State private var mentionable = false
    @State private var manageChannels = false
    @State private var manageServerSettings = false
    @State private var manageRoles = false
    @State private var manageMessages = false
    @State private var manageEmojis = false
    @State private var memberIDs = Set<String>()
    @State private var selectedMemberID = ""
    @State private var isLoadingMembers = false
    @State private var isSaving = false
    @State private var isDeleting = false
    @State private var errorMessage: String?
    @State private var showsDeleteConfirmation = false

    private var role: Role? {
        model.role(withID: roleID)
    }

    private var permissions: RolePermissions {
        RolePermissions(
            manageChannels: manageChannels,
            manageServerSettings: manageServerSettings,
            manageRoles: manageRoles,
            manageMessages: manageMessages,
            manageEmojis: manageEmojis
        )
    }

    private var isDirty: Bool {
        guard let role else { return false }
        return name.trimmingCharacters(in: .whitespacesAndNewlines) != role.name
            || color.trimmingCharacters(in: .whitespacesAndNewlines) != role.color
            || icon.trimmingCharacters(in: .whitespacesAndNewlines) != role.icon
            || displaySeparately != role.displaySeparately
            || mentionable != role.mentionable
            || permissions != role.permissions
    }

    private var users: [User] {
        model.currentServerUsers
    }

    private var memberUsers: [User] {
        users.filter { memberIDs.contains($0.id) }
    }

    private var nonMemberUsers: [User] {
        users.filter { !memberIDs.contains($0.id) }
    }

    var body: some View {
        Group {
            if let role {
                Form {
                    identitySection(for: role)
                    displaySection
                    permissionsSection
                    membersSection(for: role)
                    deleteSection(for: role)

                    if let errorMessage {
                        Section {
                            Text(errorMessage)
                                .foregroundStyle(.red)
                        }
                    }
                }
                .navigationTitle(role.name)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(isSaving ? "Saving" : "Save") {
                            Task { await save(role) }
                        }
                        .disabled(!isDirty || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || isSaving || isDeleting)
                    }
                }
                .task(id: role.id) {
                    syncFromRole(role)
                    await loadMembers(for: role)
                }
                .alert("Delete Role?", isPresented: $showsDeleteConfirmation) {
                    Button("Delete Role", role: .destructive) {
                        Task { await deleteRole() }
                    }
                    Button("Cancel", role: .cancel) {}
                } message: {
                    Text("This removes the role from the server.")
                }
            } else {
                ContentUnavailableView("Role Missing", systemImage: "person.crop.circle.badge.questionmark")
                    .navigationTitle("Role")
            }
        }
    }

    private func identitySection(for role: Role) -> some View {
        Section("Identity") {
            TextField("Name", text: $name)
                .onChange(of: name) { _, value in
                    if value.count > 64 {
                        name = String(value.prefix(64))
                    }
                }

            HStack(spacing: 12) {
                TextField("Color", text: $color)
                    .roleTextInput()
                    .onChange(of: color) { _, value in
                        if value.count > 16 {
                            color = String(value.prefix(16))
                        }
                    }

                RoleColorDot(color: color, size: 22)
            }

            TextField("Icon", text: $icon)
                .onChange(of: icon) { _, value in
                    if value.count > 4 {
                        icon = String(value.prefix(4))
                    }
                }

            if role.isSystem {
                Label("System Role", systemImage: "checkmark.seal")
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var displaySection: some View {
        Section("Display") {
            Toggle("Display Separately", isOn: $displaySeparately)
            Toggle("Mentionable", isOn: $mentionable)
        }
    }

    private var permissionsSection: some View {
        Section("Permissions") {
            Toggle("Manage Channels", isOn: $manageChannels)
            Toggle("Manage Server Settings", isOn: $manageServerSettings)
            Toggle("Manage Roles", isOn: $manageRoles)
            Toggle("Manage Messages", isOn: $manageMessages)
            Toggle("Manage Emojis", isOn: $manageEmojis)
        }
    }

    @ViewBuilder
    private func membersSection(for role: Role) -> some View {
        if role.isEveryone {
            Section("Members") {
                Label("\(users.count) members", systemImage: "person.3")
                    .foregroundStyle(.secondary)
            }
        } else {
            Section("Members") {
                if isLoadingMembers {
                    ProgressView()
                } else if memberUsers.isEmpty {
                    Text("No members")
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(memberUsers) { user in
                        RoleMemberRow(user: user)
                            .swipeActions {
                                Button(role: .destructive) {
                                    Task { await removeMember(user.id) }
                                } label: {
                                    Label("Remove", systemImage: "minus.circle")
                                }
                            }
                    }
                }

                if !nonMemberUsers.isEmpty {
                    Picker("Add Member", selection: $selectedMemberID) {
                        Text("Select Member").tag("")
                        ForEach(nonMemberUsers) { user in
                            Text(user.username).tag(user.id)
                        }
                    }
                    .disabled(isLoadingMembers)
                    .onChange(of: selectedMemberID) { _, userID in
                        guard !userID.isEmpty else { return }
                        Task { await addMember(userID) }
                    }
                }
            }
        }
    }

    @ViewBuilder
    private func deleteSection(for role: Role) -> some View {
        if !role.isSystem {
            Section {
                Button("Delete Role", role: .destructive) {
                    showsDeleteConfirmation = true
                }
                .disabled(isDeleting)
            }
        }
    }

    private func syncFromRole(_ role: Role) {
        name = role.name
        color = role.color
        icon = role.icon
        displaySeparately = role.displaySeparately
        mentionable = role.mentionable
        manageChannels = role.permissions.manageChannels
        manageServerSettings = role.permissions.manageServerSettings
        manageRoles = role.permissions.manageRoles
        manageMessages = role.permissions.manageMessages
        manageEmojis = role.permissions.manageEmojis
        errorMessage = nil
    }

    private func loadMembers(for role: Role) async {
        if role.isEveryone {
            memberIDs = Set(users.map(\.id))
            return
        }
        isLoadingMembers = true
        do {
            memberIDs = Set(try await model.listRoleMembers(roleID: role.id))
        } catch {
            errorMessage = "Failed to load role members."
            memberIDs = []
        }
        isLoadingMembers = false
    }

    private func save(_ role: Role) async {
        guard isDirty else { return }
        isSaving = true
        errorMessage = nil
        do {
            let mutation = RoleMutation(
                name: name,
                color: color,
                icon: icon,
                position: role.position,
                displaySeparately: displaySeparately,
                mentionable: mentionable,
                permissions: permissions
            )
            _ = try await model.updateRole(roleID: role.id, mutation: mutation)
        } catch {
            errorMessage = "Failed to save role."
        }
        isSaving = false
    }

    private func addMember(_ userID: String) async {
        selectedMemberID = ""
        guard !memberIDs.contains(userID) else { return }
        errorMessage = nil
        do {
            try await model.addRoleMember(roleID: roleID, userID: userID)
            memberIDs.insert(userID)
        } catch {
            errorMessage = "Failed to add member."
        }
    }

    private func removeMember(_ userID: String) async {
        guard memberIDs.contains(userID) else { return }
        errorMessage = nil
        do {
            try await model.removeRoleMember(roleID: roleID, userID: userID)
            memberIDs.remove(userID)
        } catch {
            errorMessage = "Failed to remove member."
        }
    }

    private func deleteRole() async {
        isDeleting = true
        errorMessage = nil
        do {
            try await model.deleteRole(roleID: roleID)
            dismiss()
        } catch {
            errorMessage = "Failed to delete role."
        }
        isDeleting = false
    }
}

private struct RoleListRow: View {
    let role: Role
    let memberCount: Int

    var body: some View {
        HStack(spacing: 12) {
            RoleColorDot(color: role.color, size: 16)

            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(.body.weight(.semibold))
                    .lineLimit(1)

                Text("\(memberCount) members")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Spacer(minLength: 0)

            if role.isSystem {
                Text("System")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(.secondary)
                    .textCase(.uppercase)
            }
        }
        .padding(.vertical, 2)
    }

    private var title: String {
        role.icon.isEmpty ? role.name : "\(role.icon) \(role.name)"
    }
}

private struct RoleMemberRow: View {
    let user: User

    var body: some View {
        HStack(spacing: 12) {
            UserAvatar(user: user, size: 34)

            Text(user.username)
                .font(.body.weight(.semibold))
                .lineLimit(1)

            Spacer(minLength: 0)
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(user.username)
    }
}

private struct RoleColorDot: View {
    let color: String
    let size: CGFloat

    var body: some View {
        Circle()
            .fill(fill)
            .frame(width: size, height: size)
            .overlay {
                Circle()
                    .stroke(.separator.opacity(0.28), lineWidth: 1)
            }
            .accessibilityHidden(true)
    }

    private var fill: Color {
        Color(roleHex: color) ?? .secondary.opacity(0.28)
    }
}

private extension Color {
    init?(roleHex: String) {
        var hex = roleHex.trimmingCharacters(in: .whitespacesAndNewlines)
        if hex.hasPrefix("#") {
            hex.removeFirst()
        }
        guard hex.count == 6,
              let value = UInt64(hex, radix: 16)
        else { return nil }

        let red = Double((value >> 16) & 0xff) / 255.0
        let green = Double((value >> 8) & 0xff) / 255.0
        let blue = Double(value & 0xff) / 255.0
        self.init(red: red, green: green, blue: blue)
    }
}

private extension View {
    @ViewBuilder
    func roleTextInput() -> some View {
        #if os(iOS)
        self
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
        #else
        self
        #endif
    }
}
