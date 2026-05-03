import SwiftUI
import WebKit

struct NameplateBackgroundView: View {
    let nameplateID: String

    var body: some View {
        if let url = NameplateCatalog.artworkURL(for: nameplateID) {
            NameplateSVGView(svgURL: url)
                .allowsHitTesting(false)
                .accessibilityHidden(true)
                .mask {
                    LinearGradient(
                        stops: [
                            .init(color: .clear, location: 0.2),
                            .init(color: .black, location: 0.8),
                        ],
                        startPoint: .leading,
                        endPoint: .trailing
                    )
                }
        }
    }
}

private enum NameplateHTML {
    static func html(for svgURL: URL) -> String? {
        guard let svgData = try? Data(contentsOf: svgURL) else { return nil }
        let dataURL = "data:image/svg+xml;base64,\(svgData.base64EncodedString())"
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
          <body><img src="\(dataURL)" alt=""></body>
        </html>
        """
    }
}

#if os(iOS)
private struct NameplateSVGView: UIViewRepresentable {
    let svgURL: URL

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
        context.coordinator.load(svgURL: svgURL, in: webView)
    }

    @MainActor
    final class Coordinator {
        private var loadedURL: URL?

        func load(svgURL: URL, in webView: WKWebView) {
            guard loadedURL != svgURL else { return }
            guard let html = NameplateHTML.html(for: svgURL) else { return }
            loadedURL = svgURL
            webView.loadHTMLString(html, baseURL: nil)
        }
    }
}
#elseif os(macOS)
private struct NameplateSVGView: NSViewRepresentable {
    let svgURL: URL

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeNSView(context: Context) -> WKWebView {
        let webView = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
        webView.setValue(false, forKey: "drawsBackground")
        return webView
    }

    func updateNSView(_ webView: WKWebView, context: Context) {
        context.coordinator.load(svgURL: svgURL, in: webView)
    }

    @MainActor
    final class Coordinator {
        private var loadedURL: URL?

        func load(svgURL: URL, in webView: WKWebView) {
            guard loadedURL != svgURL else { return }
            guard let html = NameplateHTML.html(for: svgURL) else { return }
            loadedURL = svgURL
            webView.loadHTMLString(html, baseURL: nil)
        }
    }
}
#endif
