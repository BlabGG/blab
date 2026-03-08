import SwiftUI
import BlabCore

struct RoomRowView: View {
    let room: Room
    let displayName: String
    let unreadCount: Int
    let isSelected: Bool
    var hasUnread: Bool = false

    var body: some View {
        HStack {
            Label(displayName, systemImage: symbol(for: room.type))
            Spacer()
            if unreadCount > 0 {
                Text("\(unreadCount)")
                    .font(.caption2.weight(.bold))
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(Capsule().fill(Color.red))
                    .foregroundStyle(.white)
            } else if hasUnread {
                Circle()
                    .fill(.primary)
                    .frame(width: 8, height: 8)
            }
        }
        .foregroundStyle(isSelected ? Color.accentColor : Color.primary)
        .opacity(room.type == .voice ? 0.5 : 1.0)
        .disabled(room.type == .voice)
    }

    private func symbol(for roomKind: RoomKind) -> String {
        switch roomKind {
        case .voice: "speaker.wave.2"
        case .text: "number"
        case .dm: "person.crop.circle"
        }
    }
}

#Preview {
    List {
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[0], displayName: "general", unreadCount: 3, isSelected: false)
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[0], displayName: "general", unreadCount: 0, isSelected: true)
        RoomRowView(room: PreviewFixtures.bootstrap.rooms[2], displayName: "standup", unreadCount: 0, isSelected: false, hasUnread: true)
    }
}
