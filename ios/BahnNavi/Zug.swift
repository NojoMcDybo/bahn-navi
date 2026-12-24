import SwiftUI

/// Ein Bild von einem Ort ohne Zug und Sonne, `je` Punkte je Meter, `b` Punkte breit, darin 30 Meter Höhe über der Schiene. Macht welt.js (knipsen).
struct Ortsbild: Codable, Equatable {
    let bild: String
    let je, b: Double
    var ui: UIImage? { bild.firstIndex(of: ",").flatMap { Data(base64Encoded: String(bild[bild.index(after: $0)...])) }.flatMap { UIImage(data: $0) } }
    /// Mitgeliefert für das allererste Öffnen: eigene Aufnahme aus Winterberg
    static func mitgeliefert(nacht: Bool) -> UIImage? { URL(string: "bahnnavi://app/bilder/ort-\(nacht ? "nacht" : "tag").webp").flatMap(Netzseite.datei).flatMap { UIImage(contentsOfFile: $0.path()) } }
}
/// Hinter dem Zug, solange die Webansicht noch lädt: genau das Ersatzbild, mit dem sie danach übernimmt (fuellerStellen in huelle.js).
struct Ersatzbild: View {
    let eigen: (Ortsbild, UIImage)?
    let breit, e, ruhe: CGFloat
    @Environment(\.colorScheme) private var schema
    var body: some View {
        let weite: CGFloat = eigen.map { CGFloat($0.0.b / $0.0.je) } ?? 0, passt = weite * e * 10 >= breit - 1 // sonst reicht das eigene Bild nicht bis zum Rand
        if let bild = passt ? eigen?.1 : Ortsbild.mitgeliefert(nacht: schema == .dark) {
            let w: CGFloat = (passt ? weite : 1120 / 12.5) * e * 10, h = w * bild.size.height / bild.size.width
            Image(uiImage: bild).resizable().frame(width: w, height: h).offset(y: ruhe - h).frame(width: breit, alignment: .leading)
                .blendMode(passt ? .normal : schema == .dark ? .lighten : .darken) // Der Himmel im Bild ist durchsichtig, im eigenen schon durch huelle.js. Dahinter bleibt die Sonne.
        }
    }
}

/// Himmel mit Sonne oder Mond und der Boden unter der Schiene, in denselben Maßen wie in der 3D-Ansicht (welt.js, GESTIRN).
struct Himmel: View {
    let ruhe: CGFloat, schiene: CGFloat
    @Environment(\.colorScheme) private var schema
    var body: some View {
        let dunkel = schema == .dark, himmel = Color(dunkel ? 0x141416 : 0xFFFFFF), r: CGFloat = dunkel ? 28 : 42
        return ZStack(alignment: .topTrailing) {
            himmel
            Circle().fill(dunkel ? Color.white : Color.rot).overlay { if dunkel { Circle().fill(himmel).offset(x: -15, y: -7) } }
                .frame(width: 2 * r, height: 2 * r).clipShape(.circle).padding(.trailing, 44).padding(.top, ruhe * 0.4 - (dunkel ? 14 : 0) - r)
            Self.boden.padding(.top, schiene)
        }
    }
    static let boden = Color(0x0B0B0C)
}
extension Color {
    init(_ h: UInt32) { self.init(red: Double(h >> 16 & 255) / 255, green: Double(h >> 8 & 255) / 255, blue: Double(h & 255) / 255) }
}
