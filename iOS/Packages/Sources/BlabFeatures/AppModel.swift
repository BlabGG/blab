import Foundation
import Observation
import BlabCore
import BlabNet

@MainActor
@Observable
public final class AppModel {
    public private(set) var savedServers: [SavedServer] = []
    public private(set) var bootstrapState: Loadable<ServerBootstrap> = .idle
    public private(set) var timelineState: Loadable<[Message]> = .idle
    public private(set) var route: AppRoute?
    public var draftMessage = ""

    private let dependencies: AppDependencies

    public init(dependencies: AppDependencies) {
        self.dependencies = dependencies
    }

    public var environment: AppEnvironment {
        dependencies.environment
    }

    public var selectedServer: SavedServer? {
        guard let serverID else { return nil }
        return savedServers.first(where: { $0.id == serverID })
    }

    public var selectedBootstrap: ServerBootstrap? {
        guard case let .loaded(bootstrap) = bootstrapState else { return nil }
        return bootstrap
    }

    public var selectedRoom: Room? {
        guard let roomID, let bootstrap = selectedBootstrap else { return nil }
        return bootstrap.rooms.first(where: { $0.id == roomID }) ?? bootstrap.conversations.first(where: { $0.room.id == roomID })?.room
    }

    public var serverID: String? {
        switch route {
        case let .room(serverID, _):
            return serverID
        case nil:
            return savedServers.first?.id
        }
    }

    public var roomID: String? {
        switch route {
        case let .room(_, roomID):
            return roomID
        case nil:
            return nil
        }
    }

    public var roomSections: [RoomListSection] {
        guard let bootstrap = selectedBootstrap else { return [] }

        let textRooms = bootstrap.rooms.filter { $0.type == .text }.sorted { lhs, rhs in
            if lhs.categoryID == rhs.categoryID {
                return lhs.position < rhs.position
            }
            return (lhs.categoryID ?? "") < (rhs.categoryID ?? "")
        }
        let categoriesByID = Dictionary(uniqueKeysWithValues: bootstrap.categories.map { ($0.id, $0) })
        let grouped = Dictionary(grouping: textRooms, by: { $0.categoryID ?? "uncategorized" })

        let categorySections = grouped
            .map { key, rooms in
                RoomListSection(
                    id: key,
                    title: categoriesByID[key]?.name ?? "Channels",
                    rooms: rooms.sorted { $0.position < $1.position }
                )
            }
            .sorted { lhs, rhs in
                let lhsPosition = categoriesByID[lhs.id]?.position ?? Int.max
                let rhsPosition = categoriesByID[rhs.id]?.position ?? Int.max
                return lhsPosition < rhsPosition
            }

        let dmRooms = bootstrap.conversations.map(\.room).sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        if dmRooms.isEmpty {
            return categorySections
        }

        return categorySections + [RoomListSection(id: "dms", title: "Direct Messages", rooms: dmRooms)]
    }

    public func start() async {
        do {
            let servers = try await dependencies.sessionStore.loadSavedServers().sorted { $0.order < $1.order }
            savedServers = servers
            guard !servers.isEmpty else {
                bootstrapState = .failed("No saved servers yet. Plug in auth next.")
                timelineState = .idle
                return
            }
            let activeURL = try await dependencies.sessionStore.activeServerURL()
            let target = servers.first(where: { $0.url == activeURL }) ?? servers.first!
            await selectServer(target.id)
        } catch {
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    public func selectServer(_ serverID: String) async {
        guard let server = savedServers.first(where: { $0.id == serverID }) else { return }

        bootstrapState = .loading
        timelineState = .idle
        route = nil
        draftMessage = ""

        do {
            let bootstrap = try await dependencies.serverService.bootstrap(for: server)
            bootstrapState = .loaded(bootstrap)

            if let firstRoom = firstPrimaryRoom(in: bootstrap) {
                route = .room(serverID: server.id, roomID: firstRoom.id)
                await loadTimeline(for: firstRoom.id, server: server)
            }
        } catch let error as APIError where error.isUnauthorized {
            try? await dependencies.sessionStore.updateServer(
                url: server.url,
                updates: SavedServerUpdate(token: "")
            )
            if let index = savedServers.firstIndex(where: { $0.id == serverID }) {
                savedServers[index].token = ""
            }
            bootstrapState = .failed("Session expired. Please log in again.")
        } catch {
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    public func selectRoom(_ roomID: String) async {
        guard let server = selectedServer ?? savedServers.first,
              let bootstrap = selectedBootstrap,
              bootstrap.rooms.contains(where: { $0.id == roomID }) || bootstrap.conversations.contains(where: { $0.room.id == roomID })
        else {
            return
        }

        route = .room(serverID: server.id, roomID: roomID)
        await loadTimeline(for: roomID, server: server)
    }

    private func loadTimeline(for roomID: String, server: SavedServer) async {
        timelineState = .loading

        do {
            let messages = try await dependencies.serverService.messages(for: roomID, server: server)
            timelineState = .loaded(messages.sorted { $0.createdAt < $1.createdAt })
        } catch {
            timelineState = .failed(error.localizedDescription)
        }
    }

    public func sendDraft() async {
        let trimmed = draftMessage.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let server = selectedServer ?? savedServers.first,
              let roomID
        else {
            return
        }

        do {
            let message = try await dependencies.serverService.sendMessage(trimmed, to: roomID, server: server)
            if case let .loaded(existing) = timelineState {
                timelineState = .loaded(existing + [message])
            } else {
                timelineState = .loaded([message])
            }
            draftMessage = ""
        } catch {
            timelineState = .failed(error.localizedDescription)
        }
    }

    public func unreadCount(for roomID: String) -> Int {
        selectedBootstrap?.mentionCounts[roomID] ?? 0
    }

    public func addServer(_ server: SavedServer) async {
        do {
            try await dependencies.sessionStore.addServer(server)
            savedServers.removeAll { $0.url == server.url }
            savedServers.append(server)
            savedServers.sort { $0.order < $1.order }
            await selectServer(server.id)
        } catch {
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    public func removeServer(_ url: URL) async {
        do {
            try await dependencies.sessionStore.removeServer(url: url)
            savedServers.removeAll { $0.url == url }
            if selectedServer == nil, let first = savedServers.first {
                await selectServer(first.id)
            } else if savedServers.isEmpty {
                bootstrapState = .failed("No saved servers yet. Plug in auth next.")
                timelineState = .idle
                route = nil
            }
        } catch {
            bootstrapState = .failed(error.localizedDescription)
        }
    }

    private func firstPrimaryRoom(in bootstrap: ServerBootstrap) -> Room? {
        bootstrap.rooms
            .filter { $0.type == .text }
            .sorted { lhs, rhs in
                if lhs.categoryID == rhs.categoryID {
                    return lhs.position < rhs.position
                }
                return (lhs.categoryID ?? "") < (rhs.categoryID ?? "")
            }
            .first ?? bootstrap.conversations.first?.room
    }
}
