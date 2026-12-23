import SwiftUI

// MARK: Formen aus dem Rechenkern
struct Zeichnung {
    struct Form { let k: String; let pfad: Path; let text: String?; let ort: CGPoint; let von, bis: Double }
    /// Formen mit gemeinsamem Ausschnitt (Wagenkasten) oder gemeinsamer Achse (Windrad)
    struct Bund { let schnitt: Path?; let achse: CGPoint?; let formen: [Form] }
    struct Ebene { let tempo: Double; let bunde: [Bund] }
    struct Zug { let laenge: Double; let bunde: [Bund] }

    private struct RohForm: Decodable { let k: String?; let o: String; let p: [Double]; let t: String? }
    private struct RohBund: Decodable { let schnitt: RohForm?; let achse: [Double]?; let teile: [RohForm] }
    private struct RohEbene: Decodable { let tempo: Double; let gruppen: [RohBund] }
    private struct RohZug: Decodable { let laenge: Double; let gruppen: [RohBund] }

    /// Einheiten: 10 sind ein Meter. Die Landschaft wiederholt sich nach `breite`, die Schiene liegt auf `schiene`.
    static let breite = 1600.0, schiene = 218.0
    @MainActor static let landschaft: [Ebene] = ((try? Kern.ruf("landschaft") as [RohEbene]) ?? []).map { Ebene(tempo: $0.tempo, bunde: $0.gruppen.map(bund)) }
    @MainActor static func zug(_ z: Abschnitt?) -> Zug? { (try? Kern.ruf("zugBild", Kern.json(z)) as RohZug).map { Zug(laenge: $0.laenge, bunde: $0.gruppen.map(bund)) } }

    private static func bund(_ g: RohBund) -> Bund {
        Bund(schnitt: g.schnitt.map(pfad), achse: g.achse.map { CGPoint(x: $0[0], y: $0[1]) }, formen: g.teile.map { f in
            let ort = CGPoint(x: f.p[0], y: f.p[1])
            if f.t != nil { return Form(k: "", pfad: Path(), text: f.t, ort: ort, von: ort.x, bis: ort.x) }
            let p = pfad(f), r = p.boundingRect
            return Form(k: f.k ?? "", pfad: p, text: nil, ort: ort, von: r.minX, bis: r.maxX)
        })
    }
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

/// Alles, was sich an der Landschaft bewegen lässt, als ein Wert zum Animieren.
struct Lage: VectorArithmetic {
    var w = SIMD8<Double>()
    /// Punkte je Einheit
    var e: Double { get { w[0] } set { w[0] = newValue } }
    /// Höhe der Schiene und Lage der Zugspitze im Bild
    var schiene: Double { get { w[1] } set { w[1] = newValue } }
    var spitze: Double { get { w[2] } set { w[2] = newValue } }
    var zugX: Double { get { w[3] } set { w[3] = newValue } }
    var zugY: Double { get { w[4] } set { w[4] = newValue } }
    /// 0 steht, 1 ist ganz weggeklappt
    var falten: Double { get { w[5] } set { w[5] = newValue } }
    var zugDa: Double { get { w[6] } set { w[6] = newValue } }

    static var zero: Lage { Lage() }
    static func + (a: Lage, b: Lage) -> Lage { Lage(w: a.w + b.w) }
    static func - (a: Lage, b: Lage) -> Lage { Lage(w: a.w - b.w) }
    mutating func scale(by f: Double) { w *= f }
    var magnitudeSquared: Double { (w * w).sum() }
}

/// Der gezeichnete Zug vor fünf Ebenen, die unterschiedlich schnell vorbeiziehen.
struct Landschaft: View, Animatable {
    var lage: Lage
    var zug: Zeichnung.Zug?
    var ruhe: Double
    var laeuft: Bool
    @Environment(\.colorScheme) private var schema
    var animatableData: Lage { get { lage } set { lage = newValue } }

    var body: some View {
        let ebenen = Zeichnung.landschaft
        TimelineView(.animation(minimumInterval: 1 / 60, paused: !laeuft)) { t in
            Canvas { ctx, groesse in malen(ctx, groesse, t.date.timeIntervalSinceReferenceDate, ebenen) }
        }
    }

    private func malen(_ ctx: GraphicsContext, _ g: CGSize, _ t: Double, _ ebenen: [Zeichnung.Ebene]) {
        let dunkel = schema == .dark, himmel = Color(dunkel ? 0x141416 : 0xFFFFFF), da = 1 - grenze(lage.falten * 2 - 1)
        var h = ctx; h.opacity = da
        h.fill(Path(CGRect(origin: .zero, size: g)), with: .color(himmel))
        // Sonne oder Mond geht mit, aber langsamer als die Landschaft
        let breit = Double(g.width), r: Double = dunkel ? 28 : 42, mx: Double = breit - 86, my: Double = ruhe * 0.4 + 0.2 * (lage.schiene - ruhe)
        func kreis(_ x: Double, _ y: Double) -> Path {
            let links: Double = mx + x - r, oben: Double = my + y - r
            return Path(ellipseIn: CGRect(x: links, y: oben, width: 2 * r, height: 2 * r))
        }
        h.fill(kreis(0, 0), with: .color(dunkel ? .white : .rot))
        if dunkel { h.fill(kreis(-15, -7), with: .color(himmel)) }

        for (i, ebene) in ebenen.enumerated() {
            // Von vorn nach hinten klappen die Ebenen an der Schiene um wie in einem Aufklappbuch
            let f = grenze(lage.falten * 1.9 - Double(ebenen.count - 1 - i) * 0.2), sicht = breit / lage.e
            guard f < 1 else { continue }
            let weg = (t * 170 * ebene.tempo).truncatingRemainder(dividingBy: Zeichnung.breite)
            var c = ctx
            c.opacity = 1 - grenze((f - 0.7) / 0.3)
            c.translateBy(x: 0, y: lage.schiene)
            c.scaleBy(x: lage.e, y: lage.e * cos(f * 88 * .pi / 180))
            c.translateBy(x: -weg, y: -Zeichnung.schiene)
            for kachel in 0...1 {
                var k = c; let x = Double(kachel) * Zeichnung.breite
                k.translateBy(x: x, y: 0)
                zeichnen(ebene.bunde, k, weg - x, weg - x + sicht, t, dunkel)
            }
        }
        h.fill(Path(CGRect(x: 0, y: lage.schiene, width: g.width, height: max(0, g.height - lage.schiene))), with: .color(Color(dunkel ? 0x000000 : 0x0B0B0C)))
        guard let zug, lage.zugDa > 0 else { return }
        var z = ctx; z.opacity = lage.zugDa
        let m = lage.e * 10, links = lage.spitze + lage.zugX - zug.laenge * m
        z.translateBy(x: links, y: lage.schiene + lage.zugY)
        z.scaleBy(x: m, y: m)
        z.translateBy(x: 0, y: -7.94)
        zeichnen(zug.bunde, z, -links / m, (breit - links) / m, t, dunkel)
    }
    private func zeichnen(_ bunde: [Zeichnung.Bund], _ ctx: GraphicsContext, _ von: Double, _ bis: Double, _ t: Double, _ dunkel: Bool) {
        for b in bunde {
            var c = ctx, a = von, e = bis
            if let s = b.schnitt { let r = s.boundingRect; if r.maxX < von || r.minX > bis { continue }; c.clip(to: s) }
            if let p = b.achse {
                if p.x < von - 32 || p.x > bis + 32 { continue }
                c.translateBy(x: p.x, y: p.y); c.rotate(by: .degrees((t * 360 / 7 + p.x).truncatingRemainder(dividingBy: 360))); a = -32; e = 32
            }
            for f in b.formen where f.bis >= a - 20 && f.von <= e + 20 {
                if let text = f.text { c.draw(Text(text).font(.system(size: 11, weight: .bold)).foregroundStyle(.black), at: f.ort, anchor: .bottom); continue }
                let s = Self.stil(f.k, dunkel)
                if let voll = s.voll { c.fill(f.pfad, with: .color(voll)) }
                if let rand = s.rand { c.stroke(f.pfad, with: .color(rand), lineWidth: s.dick) }
            }
        }
    }
    private func grenze(_ x: Double) -> Double { min(1, max(0, x)) }

    private typealias Stil = (voll: Color?, rand: Color?, dick: Double)
    private static let hell = stile(false), dunkel = stile(true)
    private static func stil(_ k: String, _ d: Bool) -> Stil { (d ? dunkel : hell)[k] ?? (nil, nil, 0) }
    private static func stile(_ d: Bool) -> [String: Stil] {
        func f(_ h: UInt32, _ n: UInt32) -> Stil { (Color(d ? n : h), nil, 0) }
        let linie = Color(d ? 0x8A8A90 : 0x0B0B0C), rand = Color(d ? 0x8A8A8A : 0x111111)
        return [
            "e1": f(0xE9E9EE, 0x252529), "e2": f(0xD3D3D9, 0x37373D), "e3": f(0xA5A5AD, 0x54545C), "e4": f(0x5C5C63, 0x2A2A2E), "dach": f(0x77777F, 0x45454C),
            "hf": f(0xEEEEEE, 0xFFE9B0), "f": f(0x2C2C2E, 0xFFE9B0), "ro": f(0xD70015, 0xD70015), "r": f(0xD70015, 0xD70015), "w": f(0xFFFFFF, 0xFFFFFF), "s": f(0x111111, 0x111111),
            "b": f(0x161616, 0x161616), "g": f(0x333333, 0x333333), "d": f(0xBDBDC2, 0xBDBDC2), "t": f(0xDEDEDF, 0xDEDEDF), "l": f(0xFFFFFF, 0xFFFFFF),
            "um": (nil, rand, 0.07), "bg": (nil, rand, 0.1), "rad": (Color(d ? 0x222222 : 0x111111), Color(0x777777), 0.08), "mast": (nil, linie, 1.5), "draht": (nil, linie, 0.6),
        ]
    }
}
private extension Color {
    init(_ h: UInt32) { self.init(red: Double(h >> 16 & 255) / 255, green: Double(h >> 8 & 255) / 255, blue: Double(h & 255) / 255) }
}
