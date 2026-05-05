import Foundation

public enum BlabImageVariantWidths {
    public static let avatars = [64, 128, 256]
    public static let serverIcons = [64, 128, 256]
    public static let serverBanners = [320, 640, 960, 1280]
    public static let emojis = [64]
}

public extension URL {
    func blabImageVariant(width requestedWidth: Int) -> URL {
        BlabImageVariantURL.url(for: self, width: requestedWidth)
    }

    func blabImageVariant(fittingPixelWidth pixelWidth: Double, candidates: [Int]) -> URL {
        guard let width = BlabImageVariantURL.preferredWidth(for: pixelWidth, candidates: candidates) else {
            return self
        }
        return blabImageVariant(width: width)
    }
}

private enum BlabImageVariantURL {
    private static let generatedDirectories = Set(["avatars", "server-icons", "server-banners", "emojis"])
    private static let generatedBasenames = Set(["64", "128", "256", "320", "640", "960", "1280"])
    private static let generatedWidths = Set([64, 128, 256, 320, 640, 960, 1280])
    private static let supportedExtensions = Set(["jpg", "jpeg", "png"])

    static func url(for url: URL, width requestedWidth: Int) -> URL {
        guard generatedWidths.contains(requestedWidth),
              var components = URLComponents(url: url, resolvingAgainstBaseURL: false) ?? URLComponents(string: url.relativeString)
        else { return url }

        let imagePath = components.path
        guard isGeneratedMediaPath(imagePath) else { return url }

        let nsPath = imagePath as NSString
        let ext = nsPath.pathExtension.lowercased()
        guard supportedExtensions.contains(ext) else { return url }

        let filename = nsPath.lastPathComponent as NSString
        let basename = filename.deletingPathExtension
        guard generatedBasenames.contains(basename) else { return url }

        let normalizedExt = ext == "jpeg" ? "jpg" : ext
        let directory = nsPath.deletingLastPathComponent
        let nextFilename = "\(requestedWidth).\(normalizedExt)"
        components.path = (directory as NSString).appendingPathComponent(nextFilename)
        return components.url ?? url
    }

    static func preferredWidth(for pixelWidth: Double, candidates: [Int]) -> Int? {
        let sorted = candidates.filter { generatedWidths.contains($0) }.sorted()
        guard let largest = sorted.last else { return nil }
        let target = max(1, Int(ceil(pixelWidth)))
        return sorted.first { $0 >= target } ?? largest
    }

    private static func isGeneratedMediaPath(_ path: String) -> Bool {
        let components = path.split(separator: "/").map(String.init)
        return components.contains { generatedDirectories.contains($0) }
    }
}
