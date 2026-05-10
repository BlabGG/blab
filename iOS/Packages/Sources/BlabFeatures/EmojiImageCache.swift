import Foundation
import SwiftUI
import BlabCore

#if canImport(UIKit)
import UIKit
typealias PlatformImage = UIImage
#elseif canImport(AppKit)
import AppKit
typealias PlatformImage = NSImage
#endif

@MainActor
@Observable
public final class EmojiImageCache {
    private(set) var images: [String: PlatformImage] = [:]
    private(set) var revision = 0
    private var loadTask: Task<Void, Never>?

    func load(emojis: [Emoji]) {
        loadTask?.cancel()
        loadTask = Task {
            let results = await withTaskGroup(
                of: (String, PlatformImage?).self,
                returning: [String: PlatformImage].self
            ) { group in
                for emoji in emojis {
                    guard let url = URL(string: emoji.imageUrl), !emoji.imageUrl.isEmpty else { continue }
                    let variantURL = url.blabImageVariant(width: 64)
                    group.addTask {
                        do {
                            let (data, _) = try await URLSession.shared.data(from: variantURL)
                            guard let image = PlatformImage(data: data) else { return (emoji.name, nil) }
                            let scaled = Self.scaleImage(image, toHeight: 20)
                            return (emoji.name, scaled)
                        } catch {
                            return (emoji.name, nil)
                        }
                    }
                }
                var map: [String: PlatformImage] = [:]
                for await (name, image) in group {
                    if let image { map[name] = image }
                }
                return map
            }
            guard !Task.isCancelled else { return }
            images = results
            revision += 1
        }
    }

    func image(named name: String) -> PlatformImage? {
        images[name]
    }

    func emojiText(named name: String) -> Text? {
        guard let image = images[name] else { return nil }
        #if canImport(UIKit)
        return Text(Image(uiImage: image)).baselineOffset(-3)
        #elseif canImport(AppKit)
        return Text(Image(nsImage: image)).baselineOffset(-3)
        #endif
    }

    private nonisolated static func scaleImage(_ image: PlatformImage, toHeight targetHeight: CGFloat) -> PlatformImage {
        let scale = targetHeight / image.size.height
        let newSize = CGSize(width: image.size.width * scale, height: targetHeight)
        #if canImport(UIKit)
        let renderer = UIGraphicsImageRenderer(size: newSize)
        return renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: newSize))
        }
        #elseif canImport(AppKit)
        let newImage = NSImage(size: newSize)
        newImage.lockFocus()
        image.draw(in: NSRect(origin: .zero, size: newSize),
                   from: NSRect(origin: .zero, size: image.size),
                   operation: .sourceOver, fraction: 1.0)
        newImage.unlockFocus()
        return newImage
        #endif
    }
}
