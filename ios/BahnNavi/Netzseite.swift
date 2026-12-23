import SwiftUI
import WebKit

/// Eine mitgelieferte Webseite (3D-Karte oder Live-Hilfe) in der App. Die Dateien liegen im Paket unter web/.
@MainActor final class Netzseite: NSObject, WKNavigationDelegate, WKUIDelegate {
    let ansicht: WKWebView
    var nachricht: ((Any) -> Void)?

    /// `speicher`: Werte, die die Seite beim Start in ihrem Speicher finden soll. `huelle`: Die Seite meldet sich bei der App.
    init(_ seite: String, _ parameter: [String: String] = [:], speicher: [String: String] = [:], stil: String = "", huelle: Bool = false) {
        let k = WKWebViewConfiguration()
        k.setURLSchemeHandler(Paket(), forURLScheme: "bahnnavi")
        k.applicationNameForUserAgent = "BahnNavi/0.1"
        k.allowsInlineMediaPlayback = true
        var skript = speicher.sorted { $0.key < $1.key }.map { "localStorage.setItem(\(Kern.json("bahn-navi:" + $0.key)), \(Kern.json($0.value)));" }.joined()
        // In der App startet die sachliche Karte statt des Teppichs, bis jemand etwas anderes wählt
        skript += "localStorage.getItem('bahn-navi:welt') ?? localStorage.setItem('bahn-navi:welt', '{\"welt\":\"karte\"}');"
        if huelle { skript += "addEventListener('message', (e) => { if (e.source === window && e.data !== 'los') webkit.messageHandlers.huelle.postMessage(e.data); });" }
        if !stil.isEmpty { skript += "addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = \(Kern.json(stil)); document.head.append(s); });" }
        if !skript.isEmpty { k.userContentController.addUserScript(WKUserScript(source: skript, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        ansicht = WKWebView(frame: .zero, configuration: k)
        super.init()
        if huelle { k.userContentController.add(Bote { [weak self] in self?.nachricht?($0) }, name: "huelle") }
        ansicht.navigationDelegate = self; ansicht.uiDelegate = self
        ansicht.scrollView.contentInsetAdjustmentBehavior = .never
        ansicht.isOpaque = false; ansicht.backgroundColor = .clear
        #if DEBUG
        ansicht.isInspectable = true
        #endif
        var u = URLComponents(string: "bahnnavi://app/\(seite)")!
        if !parameter.isEmpty {
            u.queryItems = parameter.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
            u.percentEncodedQuery = u.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        }
        ansicht.load(URLRequest(url: u.url!))
    }
    func js(_ text: String) { ansicht.evaluateJavaScript(text) }

    /// Fremde Seiten (Quellen, Lizenzen) gehören in Safari, nicht in die App.
    func webView(_ webView: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let u = a.request.url, u.scheme != "bahnnavi", u.scheme != "about", a.targetFrame?.isMainFrame ?? true else { return .allow }
        if u.scheme == "https", a.navigationType == .linkActivated { await UIApplication.shared.open(u) }
        return .cancel
    }

    private final class Bote: NSObject, WKScriptMessageHandler {
        let tun: (Any) -> Void
        init(_ tun: @escaping (Any) -> Void) { self.tun = tun }
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { tun(m.body) }
    }
    private final class Paket: NSObject, WKURLSchemeHandler {
        private let arten = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "png": "image/png"]
        func webView(_ w: WKWebView, start auftrag: any WKURLSchemeTask) {
            guard let u = auftrag.request.url, let d = Bundle.main.url(forResource: u.lastPathComponent, withExtension: nil, subdirectory: "web"), let daten = try? Data(contentsOf: d),
                  let kopf = HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": arten[d.pathExtension] ?? "application/octet-stream", "Content-Length": "\(daten.count)"])
            else { return auftrag.didFailWithError(URLError(.fileDoesNotExist)) }
            auftrag.didReceive(kopf); auftrag.didReceive(daten); auftrag.didFinish()
        }
        func webView(_ w: WKWebView, stop auftrag: any WKURLSchemeTask) {}
    }
}
struct NetzAnsicht: UIViewRepresentable {
    let seite: Netzseite
    func makeUIView(context: Context) -> WKWebView { seite.ansicht }
    func updateUIView(_ v: WKWebView, context: Context) {}
}

/// Reiter „Karte“: der Zug aus dem Bild gleich in 3D.
struct KartenSeite: View {
    @Environment(Lager.self) private var lager
    @State private var seite: Netzseite?
    @State private var trip: String?
    var body: some View {
        ZStack {
            Color.grund.ignoresSafeArea()
            if let seite { NetzAnsicht(seite: seite).id(ObjectIdentifier(seite)).ignoresSafeArea() } else {
                ContentUnavailableView("Noch kein Zug", systemImage: "tram", description: Text("Such dir unter „Fahren“ eine Strecke, dann siehst du deinen Zug hier auf der Karte."))
            }
        }
        .onAppear(perform: laden).onChange(of: lager.zug?.tripId) { if lager.bereich == .karte { laden() } }
    }
    private func laden() {
        guard let t = lager.zug?.tripId, t != trip else { return }
        trip = t; seite = Netzseite("welt.html", ["trip": t], stil: "#info a { display: none }")
    }
}

/// Live-Hilfe: rechnet während der Fahrt jede Minute neu, ob ein früherer Ausstieg schneller ans Ziel führt.
struct LiveHilfe: View {
    @Environment(\.dismiss) private var zu
    @State private var seite: Netzseite
    init(zug: Abschnitt, ziel: Ort) {
        struct Zug: Encodable { let tripId, name, richtung: String }
        let z = Zug(tripId: zug.tripId ?? "", name: zug.voll ?? zug.name ?? "Zug", richtung: zug.richtung ?? "")
        _seite = State(initialValue: Netzseite("index.html", speicher: ["zug": Kern.json(z), "ziel": Kern.json(ziel), "plan": "null"], stil: "header h1 { display: none }"))
    }
    var body: some View {
        NavigationStack {
            NetzAnsicht(seite: seite).ignoresSafeArea(edges: .bottom)
                .navigationTitle("Live-Hilfe").navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { zu() } } }
        }
    }
}
