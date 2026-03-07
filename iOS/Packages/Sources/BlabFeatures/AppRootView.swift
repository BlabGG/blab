import SwiftUI
import Observation
import BlabCore
import BlabUI

public struct AppRootView: View {
    @Bindable private var model: AppModel

    public init(model: AppModel) {
        self.model = model
    }

    public var body: some View {
        NavigationSplitView {
            List(model.savedServers, selection: selectedServerBinding) { server in
                Button {
                    Task { await model.selectServer(server.id) }
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(server.name)
                            .font(.headline)
                        Text(server.url.absoluteString)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                .tag(server.id)
            }
            .navigationTitle("Servers")
        } content: {
            Group {
                if case let .failed(message) = model.bootstrapState {
                    BlabFeatureCard(title: "Server bootstrap failed", detail: message, systemImage: "exclamationmark.triangle")
                        .padding()
                } else if model.roomSections.isEmpty {
                    ProgressView()
                } else {
                    List {
                        serverSummarySection

                        ForEach(model.roomSections) { section in
                            Section(section.title) {
                                ForEach(section.rooms) { room in
                                    Button {
                                        Task { await model.selectRoom(room.id) }
                                    } label: {
                                        HStack {
                                            Label(room.name, systemImage: symbol(for: room.type))
                                            Spacer()
                                            let unreadCount = model.unreadCount(for: room.id)
                                            if unreadCount > 0 {
                                                Text("\(unreadCount)")
                                                    .font(.caption2.weight(.bold))
                                                    .padding(.horizontal, 8)
                                                    .padding(.vertical, 4)
                                                    .background(Capsule().fill(Color.accentColor.opacity(0.18)))
                                            }
                                        }
                                    }
                                    .foregroundStyle(model.roomID == room.id ? Color.accentColor : Color.primary)
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Browse")
        } detail: {
            RoomTimelineView(model: model)
        }
        .task {
            guard model.savedServers.isEmpty else { return }
            await model.start()
        }
    }

    private var selectedServerBinding: Binding<String?> {
        Binding(
            get: { model.serverID },
            set: { newValue in
                guard let newValue else { return }
                Task { await model.selectServer(newValue) }
            }
        )
    }

    @ViewBuilder
    private var serverSummarySection: some View {
        if let bootstrap = model.selectedBootstrap {
            Section("Current Server") {
                VStack(alignment: .leading, spacing: 6) {
                    Text(bootstrap.serverSettings.serverName)
                        .font(.headline)
                    Text("Signed in as \(bootstrap.user.username) on \(model.environment.environmentName)")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
                .padding(.vertical, 4)
            }
        }
    }

    private func symbol(for roomKind: RoomKind) -> String {
        switch roomKind {
        case .voice:
            return "speaker.wave.2"
        case .text:
            return "number"
        case .dm:
            return "person.crop.circle"
        }
    }
}

private struct RoomTimelineView: View {
    @Bindable var model: AppModel

    var body: some View {
        VStack(spacing: 0) {
            header
            Divider()
            content
            Divider()
            composer
        }
    }

    @ViewBuilder
    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(model.selectedRoom?.name ?? "Select a room")
                .font(.title2.bold())
                .accessibilityIdentifier("room-title")
            Text("Observation-backed app state, protocol-backed services, and async workflows drive this slice.")
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(.thinMaterial)
    }

    @ViewBuilder
    private var content: some View {
        switch model.timelineState {
        case .idle, .loading:
            loadingTimelineView
        case let .failed(message):
            timelineFailureView(message: message)
        case let .loaded(messages):
            loadedTimelineView(messages: messages)
        }
    }

    private var composer: some View {
        HStack(alignment: .bottom, spacing: 12) {
            TextField("Message #\(model.selectedRoom?.name ?? "room")", text: $model.draftMessage, axis: .vertical)
                .textFieldStyle(.roundedBorder)
                .lineLimit(1...4)
                .accessibilityIdentifier("message-composer")

            Button("Send") {
                Task { await model.sendDraft() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(model.selectedRoom == nil || model.draftMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .padding(20)
        .background(.background)
    }

    private var loadingTimelineView: some View {
        VStack(spacing: 16) {
            ProgressView()
            Text("Loading timeline")
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func timelineFailureView(message: String) -> some View {
        BlabFeatureCard(title: "Timeline unavailable", detail: message, systemImage: "bolt.horizontal.circle")
            .padding()
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }

    private func loadedTimelineView(messages: [Message]) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                ForEach(messages) { message in
                    MessageRow(message: message)
                }
            }
            .padding(20)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

private struct MessageRow: View {
    let message: Message

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(message.username)
                    .font(.headline)
                Text(message.createdAt.formatted(date: .omitted, time: .shortened))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Text(message.content)
                .font(.body)
            if !message.mentions.isEmpty {
                Text("Mentions: \(message.mentions.joined(separator: ", "))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(.thinMaterial)
        )
    }
}

#Preview {
    AppRootView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
