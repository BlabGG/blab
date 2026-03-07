import Foundation

public struct ScaffoldChecklist: Equatable, Sendable {
    public let items: [String]

    public init(items: [String]) {
        self.items = items
    }

    public static let initial = ScaffoldChecklist(items: [
        "SwiftUI app target wired to local packages",
        "Unit and UI test targets created",
        "Multi-package layout ready for feature work",
    ])
}
