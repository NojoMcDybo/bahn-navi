import Foundation
import WidgetKit
import UIKit

struct Stelle: Codable, Equatable { var lat, lon, t: Double }

/// Was die App den Widgets hinlegt. Die zuletzt gesammelte Fahrkarte steht am Ende von `sammlung`.
struct Geteilt: Codable, Equatable {
    var sammlung: [Karte] = []
    var verlauf: [Merkzettel] = []
    var ort: Stelle?
    var nurNah = false
}
/// Der gemeinsame Ordner von App und Widgets. Darin liegen nur Kopien: Fehlt die App-Gruppe, läuft die App wie immer, nur die Widgets bleiben leer.
enum Gruppe {
    static let ordner = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.de.nojo.bahnnavi")?.appending(path: "geteilt")

    static func lesen<T: Decodable>(_ name: String, _ ordner: URL?) -> T? { ordner.flatMap { try? Data(contentsOf: $0.appending(path: name)) }.flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    static func schreiben(_ x: some Encodable, _ name: String, _ ordner: URL?) { if let d = try? JSONEncoder().encode(x) { ablegen(d, name, ordner) } }
    /// Nicht ins Backup, wie alles, woraus die App den nächsten Zug rät
    private static func ablegen(_ d: Data, _ name: String, _ ordner: URL?) {
        guard var ordner else { return }
        var nurHier = URLResourceValues(); nurHier.isExcludedFromBackup = true
        try? FileManager.default.createDirectory(at: ordner, withIntermediateDirectories: true)
        guard (try? ordner.setResourceValues(nurHier)) != nil else { return }
        try? d.write(to: ordner.appending(path: name), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) // die Widgets lesen auch bei gesperrtem iPhone
    }
    /// Nur wenn sich etwas geändert hat, werden die Widgets neu gezeichnet
    static func teilen(_ g: Geteilt, _ ordner: URL? = Gruppe.ordner) {
        guard ordner != nil, (lesen("app.json", ordner) as Geteilt?) != g else { return }
        schreiben(g, "app.json", ordner); WidgetCenter.shared.reloadAllTimelines()
    }
    static func vergessen(_ ordner: URL? = Gruppe.ordner) { if let ordner { try? FileManager.default.removeItem(at: ordner) } }

    // MARK: Ortsbilder
    /// Punkte je Meter, wie die Zugbilder
    private static let je = 380.0 / 75
    /// Der Ort hinter dem Zug, unten links bündig, in der Größe des mittleren Widgets. `breite` ist die des Bilds in Metern.
    static func ortsbild(_ bild: UIImage, breite: Double, an p: Punkt, nacht: Bool, _ ordner: URL? = Gruppe.ordner) {
        guard let ordner, breite * je >= 364 else { return } // reicht nicht über das ganze Widget
        let g = CGSize(width: 364, height: 74), w = breite * je, h = w * bild.size.height / bild.size.width, form = UIGraphicsImageRendererFormat(); form.scale = 3; form.opaque = false
        for x in orte(ordner) where x.nacht == nacht && abstand(x.ort, p) < 1 { try? FileManager.default.removeItem(at: x.datei) }
        ablegen(UIGraphicsImageRenderer(size: g, format: form).pngData { _ in bild.draw(in: CGRect(x: 0, y: g.height - h, width: w, height: h)) }, "ort_\(Int(jetzt))_\(p.lat)_\(p.lon)_\(nacht ? "nacht" : "tag").png", ordner)
        // Die letzten sechs Orte bei Tag und Nacht reichen
        for x in orte(ordner).sorted(by: { $0.t > $1.t }).dropFirst(12) { try? FileManager.default.removeItem(at: x.datei) }
    }
    /// Nur ein Bild von genau hier, höchstens 1 km daneben. Ein fremder Ort steht nie im Widget.
    static func ortsbild(an p: Punkt, nacht: Bool, _ ordner: URL? = Gruppe.ordner) -> UIImage? {
        guard let ordner else { return nil }
        return orte(ordner).filter { $0.nacht == nacht && abstand($0.ort, p) < 1 }.min { abstand($0.ort, p) < abstand($1.ort, p) }.flatMap { UIImage(contentsOfFile: $0.datei.path()) }
    }
    private static func abstand(_ a: Punkt, _ b: Punkt) -> Double { hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * cos(b.lat * .pi / 180)) }
    private static func orte(_ ordner: URL) -> [(datei: URL, t: Int, ort: Punkt, nacht: Bool)] {
        ((try? FileManager.default.contentsOfDirectory(at: ordner, includingPropertiesForKeys: nil)) ?? []).compactMap { u in
            let t = u.deletingPathExtension().lastPathComponent.split(separator: "_")
            guard t.count == 5, t[0] == "ort", let zeit = Int(t[1]), let lat = Double(t[2]), let lon = Double(t[3]) else { return nil }
            return (u, zeit, Punkt(lat: lat, lon: lon), t[4] == "nacht")
        }
    }
}
