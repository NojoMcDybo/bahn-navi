import SwiftUI

// MARK: Formen aus dem Rechenkern
struct Zeichnung {
    /// `k`: Klasse aus grund.css. S-Bahnen bringen stattdessen ihre echte Farbe mit (sbahn.js), dann steht sie in `farbe`.
    struct Form { let k: String; let farbe: Color?; let pfad: Path; let von, bis: Double }
    /// Formen mit gemeinsamem Ausschnitt (Wagenkasten)
    struct Bund { let schnitt: Path?; let formen: [Form] }
    let laenge: Double
    let bunde: [Bund]

    private struct RohForm: Decodable { let k: String?; let o: String; let p: [Double] }
    private struct RohBund: Decodable { let schnitt: RohForm?; let teile: [RohForm] }
    private struct Roh: Decodable { let laenge: Double; let gruppen: [RohBund] }

    /// Seitenansicht in Metern, vorn ist rechts
    @MainActor static func zug(_ z: Abschnitt?) -> Zeichnung? {
        (try? Kern.ruf("zugBild", Kern.json(z)) as Roh).map { r in
            Zeichnung(laenge: r.laenge, bunde: r.gruppen.map { g in
                Bund(schnitt: g.schnitt.map(pfad), formen: g.teile.map { f in
                    let p = pfad(f), b = p.boundingRect, k = f.k ?? ""
                    return Form(k: k, farbe: farbe(k), pfad: p, von: b.minX, bis: b.maxX)
                })
            })
        }
    }
    static func farbe(_ k: String) -> Color? { k.hasPrefix("#") ? UInt32(k.dropFirst(), radix: 16).map { Color($0) } : nil }
    private static func pfad(_ f: RohForm) -> Path {
        var i = 0
        func punkt() -> CGPoint { defer { i += 2 }; return CGPoint(x: f.p[i], y: f.p[i + 1]) }
        return Path { p in
            for b in f.o {
                switch b {
                case "M": p.move(to: punkt())
                case "L": p.addLine(to: punkt())
                case "Q": let c = punkt(); p.addQuadCurve(to: punkt(), control: c)
                case "C": let c = punkt(), d = punkt(); p.addCurve(to: punkt(), control1: c, control2: d)
                default: p.closeSubpath()
                }
            }
        }
    }
}

/// Was sich am gezeichneten Zug bewegen lässt, als ein Wert zum Animieren.
struct Lage: VectorArithmetic {
    var w = SIMD4<Double>()
    /// Punkte je Meter
    var je: Double { get { w[0] } set { w[0] = newValue } }
    /// Höhe der Schiene im Bild
    var schiene: Double { get { w[1] } set { w[1] = newValue } }
    /// So weit ist der Zug von seinem Platz entfernt, links ist negativ
    var x: Double { get { w[2] } set { w[2] = newValue } }

    static var zero: Lage { Lage() }
    static func + (a: Lage, b: Lage) -> Lage { Lage(w: a.w + b.w) }
    static func - (a: Lage, b: Lage) -> Lage { Lage(w: a.w - b.w) }
    mutating func scale(by f: Double) { w *= f }
    var magnitudeSquared: Double { (w * w).sum() }
}

/// Der gezeichnete Zug, sonst nichts. Dahinter steht der echte Ort (Szene) oder nur der Himmel.
struct Zugbild: View, Animatable {
    let zug: Zeichnung
    var lage: Lage
    /// Hier steht die Zugspitze
    let spitze: Double
    @Environment(\.colorScheme) private var schema
    var animatableData: Lage { get { lage } set { lage = newValue } }

    var body: some View { Canvas { ctx, g in malen(ctx, g.width) } }

    private func malen(_ ctx: GraphicsContext, _ breit: Double) {
        let links = spitze + lage.x - zug.laenge * lage.je, von = -links / lage.je, bis = (breit - links) / lage.je, dunkel = schema == .dark
        guard bis > 0, von < zug.laenge else { return }
        var z = ctx
        z.translateBy(x: links, y: lage.schiene); z.scaleBy(x: lage.je, y: lage.je); z.translateBy(x: 0, y: -7.94)
        for b in zug.bunde {
            var c = z
            if let s = b.schnitt { let r = s.boundingRect; if r.maxX < von || r.minX > bis { continue }; c.clip(to: s) }
            for f in b.formen where f.bis >= von - 1 && f.von <= bis + 1 {
                if let farbe = f.farbe { c.fill(f.pfad, with: .color(farbe)); continue }
                guard let s = (dunkel ? Self.dunkel : Self.hell)[f.k] else { continue }
                if let voll = s.voll { c.fill(f.pfad, with: .color(voll)) }
                if let rand = s.rand { c.stroke(f.pfad, with: .color(rand), lineWidth: s.dick) }
            }
        }
    }

    private typealias Stil = (voll: Color?, rand: Color?, dick: Double)
    private static let hell = stile(false), dunkel = stile(true)
    private static func stile(_ d: Bool) -> [String: Stil] {
        func f(_ h: UInt32) -> Stil { (Color(h), nil, 0) }
        let rand = Color(d ? 0x8A8A8A : 0x111111)
        return [
            "f": f(d ? 0xFFE9B0 : 0x2C2C2E), "ro": f(0xD70015), "r": f(0xD70015), "w": f(0xFFFFFF), "s": f(0x111111), "b": f(0x161616), "g": f(0x333333), "d": f(0xBDBDC2), "t": f(0xDEDEDF), "l": f(0xFFFFFF),
            "um": (nil, rand, 0.07), "bg": (nil, rand, 0.1), "rad": (Color(0x111111), Color(0x777777), 0.08),
        ]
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
