import SwiftUI
import WebKit
import BlabCore

struct ServerBannerImageView: View {
    let source: Source
    var variantWidths: [Int] = BlabImageVariantWidths.serverBanners
    @Environment(\.displayScale) private var displayScale

    enum Source: Equatable {
        case url(URL)
        case data(Data, mimeType: String)
    }

    var body: some View {
        Group {
            if requiresWebRendering {
                ServerBannerWebView(html: html)
            } else {
                nativeImage
            }
        }
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    private var requiresWebRendering: Bool {
        switch source {
        case .url(let url):
            let ext = url.pathExtension.lowercased()
            return ext == "gif" || ext == "svg"
        case .data(_, let mimeType):
            let normalized = mimeType.lowercased()
            return normalized == "image/gif" || normalized == "image/svg+xml"
        }
    }

    @ViewBuilder
    private var nativeImage: some View {
        switch source {
        case .url(let url):
            GeometryReader { proxy in
                let variantURL = url.blabImageVariant(
                    fittingPixelWidth: Double(proxy.size.width * displayScale),
                    candidates: variantWidths
                )
                AsyncImage(url: variantURL) { phase in
                    if let image = phase.image {
                        image
                            .resizable()
                            .scaledToFill()
                    } else {
                        Color.clear
                    }
                }
            }
        case .data(let data, _):
            if let image = PlatformImage(data: data) {
                ServerBannerPlatformImageView(image: image)
            } else {
                ServerBannerWebView(html: html)
            }
        }
    }

    private var html: String {
        let src: String
        switch source {
        case .url(let url):
            src = url.absoluteString
        case .data(let data, let mimeType):
            src = "data:\(mimeType);base64,\(data.base64EncodedString())"
        }

        return """
        <!doctype html>
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>
              html, body {
                width: 100%;
                height: 100%;
                margin: 0;
                overflow: hidden;
                background: transparent;
              }
              img {
                position: fixed;
                inset: 0;
                width: 100%;
                height: 100%;
                object-fit: cover;
              }
            </style>
          </head>
          <body><img src="\(src.htmlAttributeEscaped)" alt=""></body>
        </html>
        """
    }
}

private struct ServerBannerPlatformImageView: View {
    let image: PlatformImage

    var body: some View {
        #if canImport(UIKit)
        Image(uiImage: image)
            .resizable()
            .scaledToFill()
        #elseif canImport(AppKit)
        Image(nsImage: image)
            .resizable()
            .scaledToFill()
        #endif
    }
}

#if os(iOS)
private struct ServerBannerWebView: UIViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.load(html: html, in: webView)
    }

    @MainActor
    final class Coordinator {
        private var loadedHTML: String?

        func load(html: String, in webView: WKWebView) {
            guard loadedHTML != html else { return }
            loadedHTML = html
            webView.loadHTMLString(html, baseURL: nil)
        }
    }
}
#elseif os(macOS)
private struct ServerBannerWebView: NSViewRepresentable {
    let html: String

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeNSView(context: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        webView.setValue(false, forKey: "drawsBackground")
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        context.coordinator.load(html: html, in: webView)
    }

    @MainActor
    final class Coordinator {
        private var loadedHTML: String?

        func load(html: String, in webView: WKWebView) {
            guard loadedHTML != html else { return }
            loadedHTML = html
            webView.loadHTMLString(html, baseURL: nil)
        }
    }
}
#endif

private extension String {
    var htmlAttributeEscaped: String {
        replacingOccurrences(of: "&", with: "&amp;")
            .replacingOccurrences(of: "\"", with: "&quot;")
            .replacingOccurrences(of: "<", with: "&lt;")
            .replacingOccurrences(of: ">", with: "&gt;")
    }
}
