import SwiftUI
import BlabCore

struct EmojiPickerView: View {
    let customEmojis: [Emoji]
    let onSelect: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    private static let commonEmoji: [String] = [
        "\u{1F44D}", "\u{1F44E}", "\u{2764}\u{FE0F}", "\u{1F525}", "\u{1F389}", "\u{1F602}",
        "\u{1F60D}", "\u{1F914}", "\u{1F440}", "\u{1F64C}", "\u{1F4AF}", "\u{2705}",
        "\u{1F680}", "\u{1F44F}", "\u{1F622}", "\u{1F62E}", "\u{1F923}", "\u{1F4AA}",
        "\u{2B50}", "\u{1F64F}", "\u{1F60E}", "\u{1F91D}", "\u{1F480}", "\u{1FAE1}",
        "\u{1F973}", "\u{1F62D}", "\u{1F929}", "\u{1FAE0}", "\u{2728}", "\u{1F49C}",
    ]

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 12), count: 6)

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    LazyVGrid(columns: columns, spacing: 12) {
                        ForEach(Self.commonEmoji, id: \.self) { emoji in
                            Button {
                                onSelect(emoji)
                                dismiss()
                            } label: {
                                Text(emoji)
                                    .font(.title2)
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.plain)
                        }
                    }

                    if !customEmojis.isEmpty {
                        Divider()
                        Text("Server Emoji")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.secondary)
                        LazyVGrid(columns: columns, spacing: 12) {
                            ForEach(customEmojis) { emoji in
                                Button {
                                    onSelect(":\(emoji.name):")
                                    dismiss()
                                } label: {
                                    if let url = URL(string: emoji.imageUrl) {
                                        AsyncImage(url: url) { image in
                                            image.resizable().scaledToFit()
                                        } placeholder: {
                                            ProgressView()
                                        }
                                        .frame(width: 28, height: 28)
                                    }
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
                .padding()
            }
            .navigationTitle("Add Reaction")
            #if !os(macOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium])
    }
}

#Preview {
    EmojiPickerView(
        customEmojis: PreviewFixtures.bootstrap.emojis,
        onSelect: { _ in }
    )
}
