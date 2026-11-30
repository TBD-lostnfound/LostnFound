import SwiftUI
import WebKit
@main struct FoundYouApp: App { var body: some Scene { WindowGroup { MobileRoot() } } }
struct MobileRoot: View {
    private let origin = Bundle.main.object(forInfoDictionaryKey: "FoundYouOrigin") as? String ?? ""
    var body: some View {
        if let url = URL(string: origin), url.scheme == "https", url.user == nil, url.password == nil, url.port == nil, url.query == nil, url.fragment == nil, !origin.contains(".invalid"), url.path.isEmpty || url.path == "/" {
            FoundYouWeb(origin: url).ignoresSafeArea(.container, edges: .bottom)
        } else { Text("Configure FOUNDYOU_ORIGIN with your deployed HTTPS FoundYou origin, then rebuild. See mobile/README.md.").padding() }
    }
}
struct FoundYouWeb: UIViewRepresentable {
    let origin: URL
    func makeCoordinator() -> Coordinator { Coordinator(origin: origin) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: origin.appendingPathComponent("account/reports")))
        return web
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
    class Coordinator: NSObject, WKNavigationDelegate {
        let origin: URL
        init(origin: URL) { self.origin = origin }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.cancel); return }
            if action.targetFrame?.isMainFrame == false { decisionHandler(.allow); return }
            if url.scheme == "https", url.host == origin.host, (url.port == nil || url.port == 443), url.user == nil, url.password == nil { decisionHandler(.allow); return }
            decisionHandler(.cancel)
            if url.scheme == "https" { UIApplication.shared.open(url) }
        }
    }
}
