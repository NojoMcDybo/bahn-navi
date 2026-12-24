import SwiftUI
import WebKit

/// Eine mitgelieferte Webseite (Karte von oben, 3D-Karte oder Live-Hilfe) in der App. Die Dateien liegen im Paket unter web/.
@MainActor @Observable final class Netzseite: NSObject, WKNavigationDelegate, WKUIDelegate {
    let ansicht: WKWebView
    @ObservationIgnored var nachricht: ((Any) -> Void)?
    /// Was zu tun ist, wenn iOS die Seite beendet hat. Ohne Angabe lädt sie neu.
    @ObservationIgnored var beendet: (() -> Void)?
    /// Eine Textdatei aus dem Paket (Lizenzen), die über der Seite aufgeht
    struct Text: Identifiable { let id = UUID(); let inhalt: String }
    var text: Text?
    private let bruecke: Standortbruecke?

    /// `speicher`: Werte, die die Seite beim Start in ihrem Speicher finden soll. `huelle`: Die Seite meldet sich bei der App (`nachricht`). `standort`: Die Seite darf den Standort nutzen.
    init(_ seite: String, _ parameter: [String: String] = [:], speicher: [String: String] = [:], stil: String = "", huelle: Bool = false, standort: Bool = false) {
        let k = WKWebViewConfiguration()
        k.setURLSchemeHandler(Paket(), forURLScheme: "bahnnavi")
        k.applicationNameForUserAgent = "BahnNavi/0.1"
        k.allowsInlineMediaPlayback = true
        var skript = speicher.sorted { $0.key < $1.key }.map { "localStorage.setItem(\(Kern.json("bahn-navi:" + $0.key)), \(Kern.json($0.value)));" }.joined()
        if !stil.isEmpty { skript += "addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = \(Kern.json(stil)); document.head.append(s); });" }
        if standort { skript += URL(string: "bahnnavi://app/standort.js").flatMap(Netzseite.datei).flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? "" }
        if !skript.isEmpty { k.userContentController.addUserScript(WKUserScript(source: skript, injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        ansicht = WKWebView(frame: .zero, configuration: k)
        bruecke = standort ? Standortbruecke() : nil
        super.init()
        if let bruecke { bruecke.ansicht = ansicht; k.userContentController.addScriptMessageHandler(bruecke, contentWorld: .page, name: "standort") }
        if huelle { k.userContentController.add(Bote { [weak self] in self?.nachricht?($0) }, name: "huelle") }
        ansicht.navigationDelegate = self; ansicht.uiDelegate = self
        ansicht.scrollView.contentInsetAdjustmentBehavior = .never
        ansicht.isOpaque = false; ansicht.backgroundColor = .clear
        #if DEBUG
        ansicht.isInspectable = true
        #endif
        var u = URLComponents(string: "bahnnavi://app/\(seite)")!
        let alle = Beispiel.licht.map { parameter.merging(["licht": $0]) { $1 } } ?? parameter
        if !alle.isEmpty {
            u.queryItems = alle.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
            u.percentEncodedQuery = u.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        }
        ansicht.load(URLRequest(url: u.url!))
    }
    func js(_ text: String) { ansicht.evaluateJavaScript(text) }
    /// Die Seite ist zu. Ohne das liefe die Ortung weiter, bis iOS die Seite wegräumt.
    func ende() { bruecke?.ende() }

    /// Was gerade zuoberst liegt, dort gehen Rückfragen und das Teilen-Menü auf
    static func oben(_ v: UIView?) -> UIViewController? {
        var o = v?.window?.rootViewController
        while let p = o?.presentedViewController { o = p }
        return o
    }
    /// confirm() der Seite. Ohne das antwortet iOS still mit Nein.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage frage: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        guard let oben = Self.oben(webView) else { return false }
        return await withCheckedContinuation { k in
            let a = UIAlertController(title: nil, message: frage, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "Abbrechen", style: .cancel) { _ in k.resume(returning: false) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in k.resume(returning: true) })
            oben.present(a, animated: true)
        }
    }

    /// Wird der Speicher knapp, beendet iOS ruhende Seiten. Ohne Neuladen bliebe die Karte danach leer.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { if let beendet { beendet() } else { webView.reload() } }
    /// Fremde Seiten (Quellen, Lizenzen) gehören in Safari, nicht in die App.
    func webView(_ webView: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        if let u = a.request.url, u.scheme == "bahnnavi", a.targetFrame == nil { // eigener Link mit target=_blank: Die Seite darunter bleibt stehen
            text = Self.datei(u).flatMap { try? String(contentsOf: $0, encoding: .utf8) }.map { Text(inhalt: $0) }
            return .cancel
        }
        guard let u = a.request.url, u.scheme != "bahnnavi", u.scheme != "about", a.targetFrame?.isMainFrame ?? true else { return .allow }
        if u.scheme == "https", a.navigationType == .linkActivated { await UIApplication.shared.open(u) }
        return .cancel
    }

    /// Datei im Paket zu einer Adresse. Nichts außerhalb von web/, auch nicht über „..“.
    nonisolated static func datei(_ u: URL) -> URL? {
        guard let web = Bundle.main.resourceURL?.appending(path: "web").standardizedFileURL else { return nil }
        let d = web.appending(path: u.path(percentEncoded: false)).standardizedFileURL
        return d.pathComponents.starts(with: web.pathComponents) && d.pathComponents.count > web.pathComponents.count ? d : nil
    }

    private final class Bote: NSObject, WKScriptMessageHandler {
        let tun: (Any) -> Void
        init(_ tun: @escaping (Any) -> Void) { self.tun = tun }
        func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) { tun(m.body) }
    }
    private final class Paket: NSObject, WKURLSchemeHandler {
        private let arten = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "png": "image/png", "webp": "image/webp", "txt": "text/plain; charset=utf-8"]
        func webView(_ w: WKWebView, start auftrag: any WKURLSchemeTask) {
            guard let u = auftrag.request.url, let d = Netzseite.datei(u), let daten = try? Data(contentsOf: d),
                  let kopf = HTTPURLResponse(url: u, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": arten[d.pathExtension] ?? "application/octet-stream", "Content-Length": "\(daten.count)"])
            else { return auftrag.didFailWithError(URLError(.fileDoesNotExist)) }
            auftrag.didReceive(kopf); auftrag.didReceive(daten); auftrag.didFinish()
        }
        func webView(_ w: WKWebView, stop auftrag: any WKURLSchemeTask) {}
    }
}
struct NetzAnsicht: View {
    @Bindable var seite: Netzseite
    var body: some View {
        Netzflaeche(seite: seite).sheet(item: $seite.text) { t in
            NavigationStack {
                ScrollView { Text(t.inhalt).font(.caption.monospaced()).frame(maxWidth: .infinity, alignment: .leading).padding(16) }
                    .navigationTitle("Lizenzen").navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { seite.text = nil } } }
            }
        }
    }
}
private struct Netzflaeche: UIViewRepresentable {
    let seite: Netzseite
    func makeUIView(context: Context) -> WKWebView { seite.ansicht }
    func updateUIView(_ v: WKWebView, context: Context) {}
}

/// Reiter „Karte“: alle Züge von oben, der eigene hervorgehoben. Antippen führt weiter in die 3D-Karte.
/// Auf anderen Reitern bleibt die Seite offen und ruht, 3D im selben Fenster kostet zu viel Speicher und geht zu.
struct KartenSeite: View {
    @Environment(Lager.self) private var lager
    @State private var seite: Netzseite?
    @State private var trip: String?
    var body: some View {
        ZStack {
            Color.grund.ignoresSafeArea()
            if let seite { NetzAnsicht(seite: seite).id(ObjectIdentifier(seite)).ignoresSafeArea() }
        }
        .onAppear(perform: laden).onDisappear { if seite?.ansicht.url?.path() == "/welt.html" { seite = nil } }
        .onChange(of: meiner) { if lager.bereich == .karte { laden() } }
    }
    /// Nur ein Zug mit Fahrkarte ist der eigene. Der ICE im Bild wechselt von selbst und darf die Karte nicht neu laden.
    private var meiner: String? { lager.zugKarte == nil ? nil : lager.zug?.tripId }
    private func laden() {
        let t = meiner
        guard seite == nil || t != trip else { seite?.js("localStorage.setItem('bahn-navi:von', \(Kern.json(lager.lichtOrt)))"); return }
        trip = t; seite = Netzseite("karte.html", t.map { ["trip": $0] } ?? [:], speicher: ["von": lager.lichtOrt])
    }
}

/// Live-Hilfe: rechnet während der Fahrt jede Minute neu, ob ein früherer Ausstieg schneller ans Ziel führt.
struct LiveHilfe: View {
    @Environment(\.dismiss) private var zu
    @State private var seite: Netzseite
    init(zug: Abschnitt, ziel: Ort, lichtOrt: String) {
        struct Zug: Encodable { let tripId, name, richtung: String }
        let z = Zug(tripId: zug.tripId ?? "", name: zug.voll ?? zug.name ?? "Zug", richtung: zug.richtung ?? "")
        _seite = State(initialValue: Netzseite("index.html", speicher: ["zug": Kern.json(z), "ziel": Kern.json(ziel), "plan": "null", "von": lichtOrt], stil: "header h1 { display: none }", standort: true))
    }
    var body: some View {
        NavigationStack {
            NetzAnsicht(seite: seite).ignoresSafeArea(edges: .bottom)
                .navigationTitle("Live-Hilfe").navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fertig") { zu() } } }
        }.onDisappear { seite.ende() }
    }
}
