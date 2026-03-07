import SwiftUI
import BlabCore
import BlabUI

public struct AppShellView: View {
    private let environment: AppEnvironment
    private let checklist: ScaffoldChecklist

    public init(environment: AppEnvironment, checklist: ScaffoldChecklist = .initial) {
        self.environment = environment
        self.checklist = checklist
    }

    public var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(environment.appName)
                            .font(.largeTitle.bold())
                        Text("A native Swift scaffold for multi-server chat, realtime rooms, and future voice + push work.")
                            .font(.body)
                            .foregroundStyle(.secondary)

                        HStack(spacing: 8) {
                            Text(environment.environmentName)
                                .font(.caption.weight(.semibold))
                            Circle()
                                .frame(width: 4, height: 4)
                            Text(environment.apiBaseURL.absoluteString)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .textSelection(.enabled)
                        }
                    }

                    BlabFeatureCard(
                        title: "Foundation-ready",
                        detail: checklist.items[0],
                        systemImage: "square.stack.3d.up"
                    )

                    BlabFeatureCard(
                        title: "Native-first architecture",
                        detail: "Local packages split core models, reusable UI, and feature surfaces for incremental delivery.",
                        systemImage: "shippingbox"
                    )

                    BlabFeatureCard(
                        title: "Next up",
                        detail: "Connect auth, bootstrap server state, and start shaping the room shell under BLAB-27 and follow-on tasks.",
                        systemImage: "arrow.right.circle"
                    )

                    Label(environment.deploymentTarget, systemImage: "hammer")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.secondary)

                    Label(environment.bundleIdentifier, systemImage: "shippingbox.circle")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .padding(20)
            }
            .navigationTitle("Blab")
        }
    }
}

#Preview {
    AppShellView(environment: .preview)
}
