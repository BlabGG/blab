import Foundation

struct NameplateOption: Identifiable, Equatable {
    let id: String
    let label: String

    static let none = NameplateOption(id: "", label: "None")

    static let options: [NameplateOption] = [
        .none,
        NameplateOption(id: "pixel-meadow", label: "Pixel Meadow"),
        NameplateOption(id: "frontier-sunset", label: "Frontier Sunset"),
        NameplateOption(id: "neon-coast", label: "Neon Coast"),
        NameplateOption(id: "industrial-hazard", label: "Industrial Hazard"),
        NameplateOption(id: "volcanic-rift", label: "Volcanic Rift"),
        NameplateOption(id: "duct-crawl", label: "Duct Crawl"),
        NameplateOption(id: "alpine-sky", label: "Alpine Sky"),
    ]
}

enum NameplateCatalog {
    private static let availableIDs = Set(NameplateOption.options.map(\.id).filter { !$0.isEmpty })

    static func artworkURL(for id: String) -> URL? {
        guard availableIDs.contains(id) else { return nil }
        return Bundle.module.url(forResource: id, withExtension: "svg", subdirectory: "Nameplates")
            ?? Bundle.module.url(forResource: id, withExtension: "svg")
    }
}
