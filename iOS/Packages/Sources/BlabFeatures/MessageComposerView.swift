import SwiftUI

struct MessageComposerView: View {
    @Bindable var model: AppModel

    var body: some View {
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
}

#Preview {
    MessageComposerView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
