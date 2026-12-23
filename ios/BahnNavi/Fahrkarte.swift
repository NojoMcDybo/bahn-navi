import SwiftUI

/// Obere oder untere Hälfte der Karte, mit halben Löchern an der Knickkante.
struct Kartenform: Shape {
    var oben = true, unten = true
    func path(in r: CGRect) -> Path {
        let rund = 22.0, loch = 9.0
        var p = UnevenRoundedRectangle(topLeadingRadius: oben ? rund : 0, bottomLeadingRadius: unten ? rund : 0, bottomTrailingRadius: unten ? rund : 0, topTrailingRadius: oben ? rund : 0, style: .continuous).path(in: r)
        for (da, y) in [(!oben, r.minY), (!unten, r.maxY)] where da {
            for x in [r.minX, r.maxX] { p = p.subtracting(Path(ellipseIn: CGRect(x: x - loch, y: y - loch, width: 2 * loch, height: 2 * loch))) }
        }
        return p
    }
}
/// Jeder Halt ein Strich an seiner Uhrzeit, Ein-, Um- und Aussteigen rot und dick.
struct Strichcode: View {
    let striche: [[Double]]
    var body: some View {
        Canvas { ctx, g in
            for s in striche where s.count == 2 {
                let dick = s[1] == 1, b = dick ? 4.0 : 1.5
                ctx.fill(Path(CGRect(x: s[0] * (g.width - b), y: 0, width: b, height: g.height)), with: .color(dick ? .rot : .black))
            }
        }
        .accessibilityHidden(true)
    }
}

/// Die gedruckte Karte. Der Kopf ist ein halbes Blatt (1 zu √2), der Weg immer ein Vielfaches davon, so bleibt jeder Knick im Raster.
struct Fahrkarte: View {
    let karte: Karte
    let breite: CGFloat
    var gefaltet = false
    /// Platz rechts im Papier, auf der Startseite liegt dort das Rad
    var rechts: CGFloat = 20
    @State private var inhalt: CGFloat = 0
    private var halb: CGFloat { breite / CGFloat(2).squareRoot() }
    private var teile: CGFloat { max(1, ((inhalt + 58) / halb).rounded(.up)) }

    var body: some View {
        VStack(spacing: 0) {
            kopf.padding(.leading, 20).padding(.trailing, rechts).padding(.vertical, 16).frame(width: breite, height: halb)
                .background { Kartenform(unten: gefaltet).fill(Color.white.shadow(.drop(color: .black.opacity(0.16), radius: 12, y: 6))) }
            weg.frame(width: breite, height: halb * teile, alignment: .top)
                .background { Kartenform(oben: false).fill(Color.white.shadow(.drop(color: .black.opacity(0.16), radius: 12, y: 6))) }
                .overlay(alignment: .top) { Knick().stroke(Color(white: 0.78), style: StrokeStyle(lineWidth: 1.5, dash: [5, 4])).frame(height: 1.5).padding(.horizontal, 16) }
                .rotation3DEffect(.degrees(gefaltet ? 90 : 0), axis: (1, 0, 0), anchor: .top, perspective: 0.5).opacity(gefaltet ? 0 : 1)
        }
        .foregroundStyle(.black).environment(\.colorScheme, .light).dynamicTypeSize(...DynamicTypeSize.xLarge).monospacedDigit()
    }
    private struct Knick: Shape { func path(in r: CGRect) -> Path { Path { $0.move(to: CGPoint(x: r.minX, y: r.midY)); $0.addLine(to: CGPoint(x: r.maxX, y: r.midY)) } } }

    private var kopf: some View {
        let f = karte.fahrten
        return VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(f.count > 2 ? "\(f.count - 1) Umstiege" : f.compactMap(\.name).joined(separator: ", ")).fontWeight(.semibold).foregroundStyle(Color.rot)
                Spacer(); Text(tagText(karte.ab)).foregroundStyle(.secondary)
            }.font(.footnote).lineLimit(1)
            Spacer(minLength: 4)
            Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 10, verticalSpacing: 2) {
                zeile(karte.ab, karte.spaetAb, karte.von.name, f.first?.gleisAb)
                zeile(karte.an, karte.spaetAn, karte.nach.name, f.last?.gleisAn)
            }
            Spacer(minLength: 6)
            Strichcode(striche: karte.striche).frame(height: 32)
            Spacer(minLength: 6)
            HStack {
                Text("\(dauer(minuten(karte.an, karte.ab)))\(karte.km > 0 ? ", \(karte.km) km" : "")")
                Spacer(); Text("kein Fahrausweis").foregroundStyle(.secondary)
            }.font(.footnote).lineLimit(1)
        }
    }
    private func zeile(_ t: Double, _ spaet: Int, _ ort: String, _ gleis: String?) -> some View {
        GridRow {
            HStack(alignment: .firstTextBaseline, spacing: 3) { Text(uhr(t)).font(.title3.weight(.semibold)); Plus(spaet) }.fixedSize()
            Text(Kern.ortsname(ort)).font(.title3.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7).frame(maxWidth: .infinity, alignment: .leading)
            Text(gleisText(t, gleis)).font(.footnote).foregroundStyle(.secondary).fixedSize()
        }
    }
    /// Ankunft an einem anderen Tag steht beim Gleis
    private func gleisText(_ t: Double, _ gleis: String?) -> String {
        let anders = !Calendar.current.isDate(datum(t), inSameDayAs: datum(karte.ab))
        return [anders ? datum(t).formatted(.dateTime.weekday(.abbreviated).locale(Locale(identifier: "de_DE"))) : nil, gleis.flatMap { $0.isEmpty ? nil : "Gl. \($0)" }].compactMap { $0 }.joined(separator: " ")
    }

    private var weg: some View {
        let w = Kern.weg(karte)
        return VStack(alignment: .leading, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) { ForEach(Array(w.zeilen.enumerated()), id: \.offset) { i, z in WegZeile(z: z, erste: i == 0, letzte: i == w.zeilen.count - 1) } }
                .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { inhalt = $0 }
            Spacer(minLength: 8)
            Text("Stand \(uhr(karte.stand)), \(w.echtzeit)").font(.footnote).foregroundStyle(.secondary)
        }.padding(.leading, 20).padding(.trailing, rechts).padding(.vertical, 16)
    }
}
struct Plus: View {
    let min: Int
    init(_ min: Int) { self.min = min }
    var body: some View { if min > 0 { Text("+\(min)").font(.caption.weight(.semibold)).foregroundStyle(Color.rot).accessibilityLabel("\(min) Minuten später") } }
}
private struct WegZeile: View {
    let z: Weg.Zeile, erste: Bool, letzte: Bool
    private var halt: Bool { z.art == "halt" }
    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            HStack(spacing: 2) { if let t = z.zeit { Text(uhr(t)); Plus(z.spaet ?? 0) } }.frame(width: 66, alignment: .leading)
            ZStack { if halt { Circle().fill(.white).strokeBorder(.black, lineWidth: 3).frame(width: 13, height: 13).padding(.top, 3) } }.frame(width: 13)
            Text(z.text).font(halt ? .subheadline.weight(.semibold) : .footnote).foregroundStyle(z.knapp == true ? Color.rot : halt ? .black : .secondary)
                .fixedSize(horizontal: false, vertical: true).padding(.bottom, halt ? 4 : 10).padding(.top, halt ? 0 : 4)
            Spacer(minLength: 0)
            if let g = z.gleis, !g.isEmpty { Text("Gl. \(g)").foregroundStyle(.secondary) }
        }
        .font(.subheadline).fixedSize(horizontal: false, vertical: true)
        .background(alignment: .topLeading) { // die Linie, sie füllt die ganze Zeile
            if z.art != "wechsel" { Rectangle().fill(.black).frame(width: 3).frame(maxHeight: letzte ? 9 : .infinity).padding(.top, erste ? 9 : 0).padding(.leading, 81) }
        }
        .accessibilityElement(children: .combine)
    }
}
