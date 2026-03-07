import SwiftUI
import BlabCore
import BlabUI

struct MessageListView: View {
    @Bindable var model: AppModel

    var body: some View {
        switch model.timelineState {
        case .idle, .loading:
            VStack(spacing: 16) {
                ProgressView()
                Text("Loading timeline")
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        case let .failed(message):
            BlabFeatureCard(title: "Timeline unavailable", detail: message, systemImage: "bolt.horizontal.circle")
                .padding()
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        case let .loaded(messages):
            if messages.isEmpty {
                ContentUnavailableView("No messages yet", systemImage: "bubble.left.and.bubble.right", description: Text("Be the first to send a message."))
            } else {
                ScrollViewReader { proxy in
                    ScrollView {
                        LazyVStack(alignment: .leading, spacing: 14) {
                            ForEach(messages) { message in
                                MessageRow(message: message)
                                    .id(message.id)
                            }
                        }
                        .padding(20)
                    }
                    .scrollDismissesKeyboard(.interactively)
                    .onChange(of: messages.count) {
                        if let last = messages.last {
                            withAnimation {
                                proxy.scrollTo(last.id, anchor: .bottom)
                            }
                        }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
    }
}

#Preview {
    MessageListView(model: AppModel(dependencies: .localScaffold(environment: .preview)))
}
