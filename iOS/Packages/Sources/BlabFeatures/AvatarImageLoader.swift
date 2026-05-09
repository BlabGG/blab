import Foundation

@MainActor
final class AvatarImageLoader {
    static let shared = AvatarImageLoader()

    private var images: [URL: PlatformImage] = [:]
    private var failedURLs: Set<URL> = []
    private var inFlight: [URL: Task<PlatformImage?, Never>] = [:]

    private init() {}

    func cachedImage(for url: URL) -> PlatformImage? {
        images[url]
    }

    func image(for url: URL) async -> PlatformImage? {
        if let image = images[url] {
            return image
        }
        if failedURLs.contains(url) {
            return nil
        }
        if let task = inFlight[url] {
            return await task.value
        }

        let task = Task<PlatformImage?, Never> {
            do {
                let (data, response) = try await URLSession.shared.data(from: url)
                guard let httpResponse = response as? HTTPURLResponse,
                      (200..<300).contains(httpResponse.statusCode),
                      let image = PlatformImage(data: data)
                else {
                    return nil
                }
                return image
            } catch {
                return nil
            }
        }

        inFlight[url] = task
        let image = await task.value
        inFlight[url] = nil

        if let image {
            images[url] = image
        } else {
            failedURLs.insert(url)
        }
        return image
    }
}
