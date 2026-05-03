import Foundation

struct NameplateOption: Identifiable, Equatable {
    let id: String
    let label: String

    static let none = NameplateOption(id: "", label: "None")

    static let options: [NameplateOption] = [
        .none,
        NameplateOption(id: "minecraft", label: "Minecraft Vibe"),
        NameplateOption(id: "rdr2", label: "Red Dead Redemption 2"),
        NameplateOption(id: "gta5", label: "Grand Theft Auto 5"),
        NameplateOption(id: "hl2", label: "Half Life 2"),
        NameplateOption(id: "doom", label: "Doom"),
        NameplateOption(id: "diehard", label: "Die Hard"),
        NameplateOption(id: "patagonia", label: "Patagonia"),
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
