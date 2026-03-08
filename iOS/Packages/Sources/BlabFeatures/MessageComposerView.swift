import SwiftUI

struct MessageComposerView: View {
    @Bindable var model: AppModel

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            TextField("Message \(composerPlaceholder)", text: $model.draftMessage, axis: .vertical)
                .textFieldStyle(.plain)
                .lineLimit(1...4)
                .accessibilityIdentifier("message-composer")

            Button("Send") {
                Task { await model.sendDraft() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(model.selectedRoom == nil || model.draftMessage.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .glassEffect(.regular, in: .capsule)
        .padding(.horizontal, 12)
        .padding(.bottom, 4)
    }

    private var composerPlaceholder: String {
        guard let room = model.selectedRoom else { return "#room" }
        if room.type == .dm {
            return model.displayName(for: room)
        }
        return "#\(room.name)"
    }
}

#Preview {
    let model = AppModel(dependencies: .localScaffold(environment: .preview))
    model.configureForPreview()
    return MessageComposerView(model: model)
}
