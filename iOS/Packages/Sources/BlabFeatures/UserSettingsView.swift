import SwiftUI
import PhotosUI
import UniformTypeIdentifiers
import BlabCore

#if os(macOS)
import AppKit
#else
import UIKit
#endif

struct UserSettingsView: View {
    @Bindable var model: AppModel
    @State private var nameplate = ""
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var pendingAvatarData: Data?
    @State private var pendingAvatarPreview: PlatformImage?
    @State private var pendingAvatarFilename = "avatar.jpg"
    @State private var pendingAvatarMimeType = "image/jpeg"
    @State private var shouldRemoveAvatar = false
    @State private var isSaving = false
    @State private var isLoadingPhoto = false
    @State private var errorMessage: String?

    private let maxAvatarBytes = 5 * 1024 * 1024

    private var currentUser: User? {
        model.selectedBootstrap?.user
    }

    private var selectedNameplate: NameplateOption {
        NameplateOption.options.first(where: { $0.id == nameplate }) ?? .none
    }

    private var serverName: String {
        model.selectedServer?.name ?? ""
    }

    private var isDirty: Bool {
        guard let currentUser else { return false }
        return nameplate != (currentUser.nameplate ?? "")
            || pendingAvatarData != nil
            || shouldRemoveAvatar
    }

    var body: some View {
        Form {
            if let currentUser {
                profileSection(for: currentUser)
                nameplateSection(for: currentUser)
            } else {
                ContentUnavailableView("User Unavailable", systemImage: "person.crop.circle.badge.exclamationmark")
            }

            if let errorMessage {
                Section {
                    Text(errorMessage)
                        .foregroundStyle(.red)
                }
            }
        }
        .navigationTitle("Settings")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Done") {
                    model.presentedSheet = nil
                }
                .disabled(isSaving)
            }
            ToolbarItem(placement: .confirmationAction) {
                Button(isSaving ? "Saving" : "Save") {
                    Task { await save() }
                }
                .disabled(!isDirty || isSaving || isLoadingPhoto)
            }
        }
        .overlay {
            if isLoadingPhoto {
                ProgressView()
                    .controlSize(.large)
                    .padding(24)
                    .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
        .task(id: currentUser?.id) {
            syncFromCurrentUser()
        }
        .onChange(of: selectedPhoto) { _, item in
            Task { await loadSelectedPhoto(item) }
        }
    }

    @ViewBuilder
    private func profileSection(for user: User) -> some View {
        let avatar = pendingAvatarPreview
        let isAvatarRemoved = shouldRemoveAvatar
        Section {
            HStack(spacing: 16) {
                PhotosPicker(selection: $selectedPhoto, matching: .images) {
                    AvatarPickerLabel(
                        user: user,
                        avatar: avatar,
                        isAvatarRemoved: isAvatarRemoved
                    )
                }
                .buttonStyle(.plain)
                .disabled(isSaving || isLoadingPhoto)

                VStack(alignment: .leading, spacing: 4) {
                    Text(user.username)
                        .font(.headline)
                        .lineLimit(1)
                    Text(serverName)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
            .padding(.vertical, 4)

            avatarAction(for: user)
        } header: {
            Text("Profile")
        }
    }

    @ViewBuilder
    private func avatarAction(for user: User) -> some View {
        if pendingAvatarData != nil {
            Button("Clear Selected Photo", role: .destructive) {
                clearPendingAvatar()
            }
        } else if user.avatarURL != nil, !shouldRemoveAvatar {
            Button("Remove Avatar", role: .destructive) {
                shouldRemoveAvatar = true
                errorMessage = nil
            }
        } else if shouldRemoveAvatar {
            Button("Keep Current Avatar") {
                shouldRemoveAvatar = false
            }
        }
    }

    @ViewBuilder
    private func nameplateSection(for user: User) -> some View {
        Section {
            Picker("Nameplate", selection: $nameplate) {
                ForEach(NameplateOption.options) { option in
                    Text(option.label).tag(option.id)
                }
            }

            NameplatePreview(
                user: user,
                option: selectedNameplate,
                avatar: pendingAvatarPreview,
                isAvatarRemoved: shouldRemoveAvatar
            )
            .padding(.vertical, 4)
        } header: {
            Text("Nameplate")
        }
    }

    private func syncFromCurrentUser() {
        guard let currentUser else { return }
        nameplate = currentUser.nameplate ?? ""
        clearPendingAvatar()
        shouldRemoveAvatar = false
        errorMessage = nil
    }

    private func clearPendingAvatar() {
        selectedPhoto = nil
        pendingAvatarData = nil
        pendingAvatarPreview = nil
        pendingAvatarFilename = "avatar.jpg"
        pendingAvatarMimeType = "image/jpeg"
    }

    private func loadSelectedPhoto(_ item: PhotosPickerItem?) async {
        guard let item else { return }
        isLoadingPhoto = true
        errorMessage = nil
        defer { isLoadingPhoto = false }

        do {
            guard let data = try await item.loadTransferable(type: Data.self) else {
                throw AvatarSelectionError.unreadable
            }
            let prepared = try prepareAvatarData(data, contentTypes: item.supportedContentTypes)
            pendingAvatarData = prepared.data
            pendingAvatarPreview = prepared.preview
            pendingAvatarFilename = prepared.filename
            pendingAvatarMimeType = prepared.mimeType
            shouldRemoveAvatar = false
        } catch let error as AvatarSelectionError {
            clearPendingAvatar()
            errorMessage = error.localizedDescription
        } catch {
            clearPendingAvatar()
            errorMessage = "Unable to load that image."
        }
    }

    private func prepareAvatarData(
        _ data: Data,
        contentTypes: [UTType]
    ) throws -> (data: Data, preview: PlatformImage, filename: String, mimeType: String) {
        guard let preview = PlatformImage(data: data) else {
            throw AvatarSelectionError.unreadable
        }

        if let allowedType = contentTypes.first(where: { $0.isBlabAvatarUploadType }),
           data.count <= maxAvatarBytes {
            return (
                data,
                preview,
                "avatar.\(allowedType.preferredFilenameExtension ?? "jpg")",
                allowedType.blabPreferredMIMEType
            )
        }

        guard let jpegData = preview.blabJPEGData(compressionQuality: 0.88) else {
            throw AvatarSelectionError.unreadable
        }
        guard jpegData.count <= maxAvatarBytes else {
            throw AvatarSelectionError.tooLarge
        }
        return (jpegData, preview, "avatar.jpg", "image/jpeg")
    }

    private func save() async {
        guard isDirty else { return }
        isSaving = true
        errorMessage = nil
        defer { isSaving = false }

        do {
            if shouldRemoveAvatar {
                _ = try await model.deleteAvatar()
            } else if let pendingAvatarData {
                _ = try await model.uploadAvatar(
                    data: pendingAvatarData,
                    filename: pendingAvatarFilename,
                    mimeType: pendingAvatarMimeType
                )
            }

            if nameplate != (model.selectedBootstrap?.user.nameplate ?? "") {
                _ = try await model.updateNameplate(nameplate)
            }
            model.presentedSheet = nil
        } catch {
            errorMessage = "Unable to save settings."
        }
    }
}

private struct NameplateOption: Identifiable, Equatable {
    let id: String
    let label: String
    let colors: [Color]

    static let none = NameplateOption(id: "", label: "None", colors: [])

    static let options: [NameplateOption] = [
        .none,
        NameplateOption(id: "minecraft", label: "Minecraft Vibe", colors: [.green.opacity(0.75), .brown.opacity(0.75)]),
        NameplateOption(id: "rdr2", label: "Red Dead Redemption 2", colors: [.red.opacity(0.78), .black.opacity(0.72)]),
        NameplateOption(id: "gta5", label: "Grand Theft Auto 5", colors: [.teal.opacity(0.72), .pink.opacity(0.68)]),
        NameplateOption(id: "hl2", label: "Half Life 2", colors: [.orange.opacity(0.76), .black.opacity(0.7)]),
        NameplateOption(id: "doom", label: "Doom", colors: [.red.opacity(0.82), .orange.opacity(0.7)]),
        NameplateOption(id: "diehard", label: "Die Hard", colors: [.blue.opacity(0.72), .gray.opacity(0.75)]),
        NameplateOption(id: "patagonia", label: "Patagonia", colors: [.purple.opacity(0.68), .orange.opacity(0.66), .blue.opacity(0.62)]),
    ]
}

private struct AvatarPickerLabel: View {
    let user: User
    let avatar: PlatformImage?
    let isAvatarRemoved: Bool

    var body: some View {
        AvatarPreviewImage(user: user, avatar: avatar, isAvatarRemoved: isAvatarRemoved, size: 88)
            .overlay(alignment: .bottomTrailing) {
                Image(systemName: "camera.fill")
                    .font(.caption.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(width: 28, height: 28)
                    .background(Circle().fill(Color.accentColor))
                    .overlay(Circle().stroke(.background, lineWidth: 2))
            }
    }
}

private struct AvatarPreviewImage: View {
    let user: User
    let avatar: PlatformImage?
    let isAvatarRemoved: Bool
    let size: CGFloat

    var body: some View {
        if isAvatarRemoved {
            UserAvatar(user: User(id: user.id, username: user.username, createdAt: user.createdAt), size: size)
        } else if let avatar {
            PlatformImageView(image: avatar)
                .frame(width: size, height: size)
                .clipShape(Circle())
        } else {
            UserAvatar(user: user, size: size)
        }
    }
}

private struct NameplatePreview: View {
    let user: User
    let option: NameplateOption
    let avatar: PlatformImage?
    let isAvatarRemoved: Bool

    var body: some View {
        HStack(spacing: 12) {
            AvatarPreviewImage(user: user, avatar: avatar, isAvatarRemoved: isAvatarRemoved, size: 36)

            Text(user.username)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .foregroundStyle(option.id.isEmpty ? Color.primary : Color.white)
                .shadow(color: option.id.isEmpty ? .clear : .black.opacity(0.45), radius: 2, x: 0, y: 1)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .fill(backgroundStyle)
        }
        .overlay {
            RoundedRectangle(cornerRadius: 8, style: .continuous)
                .stroke(.separator.opacity(0.2), lineWidth: 1)
        }
    }

    private var backgroundStyle: AnyShapeStyle {
        if option.colors.isEmpty {
            return AnyShapeStyle(.quaternary)
        }
        return AnyShapeStyle(
            LinearGradient(
                colors: option.colors,
                startPoint: .leading,
                endPoint: .trailing
            )
        )
    }
}

private struct PlatformImageView: View {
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

private enum AvatarSelectionError: LocalizedError {
    case unreadable
    case tooLarge

    var errorDescription: String? {
        switch self {
        case .unreadable:
            "Choose a JPEG, PNG, GIF, WebP, or another photo the app can convert."
        case .tooLarge:
            "Choose an image under 5 MB."
        }
    }
}

private extension UTType {
    var isBlabAvatarUploadType: Bool {
        conforms(to: .jpeg)
            || conforms(to: .png)
            || conforms(to: .gif)
            || identifier == "org.webmproject.webp"
            || identifier == "public.webp"
    }

    var blabPreferredMIMEType: String {
        if conforms(to: .jpeg) { return "image/jpeg" }
        if conforms(to: .png) { return "image/png" }
        if conforms(to: .gif) { return "image/gif" }
        return "image/webp"
    }
}

private extension PlatformImage {
    func blabJPEGData(compressionQuality: CGFloat) -> Data? {
        #if os(macOS)
        guard let tiffRepresentation,
              let bitmap = NSBitmapImageRep(data: tiffRepresentation)
        else { return nil }
        return bitmap.representation(using: .jpeg, properties: [.compressionFactor: compressionQuality])
        #else
        jpegData(compressionQuality: compressionQuality)
        #endif
    }
}
