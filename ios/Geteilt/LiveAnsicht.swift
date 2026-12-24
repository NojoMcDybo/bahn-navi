import SwiftUI

// Sperrbildschirm und Dynamic Island. Liegt auch in der App, damit die Tests jede Lage als Bild ablegen können.

private let tinte = Color(0x0B0B0C), leise = Color(0x55555B), rot = Color(0xC40013)

private struct Haken: Shape {
    func path(in r: CGRect) -> Path { Path { p in p.move(to: .init(x: r.width * 0.12, y: r.height * 0.55)); p.addLine(to: .init(x: r.width * 0.38, y: r.height * 0.8)); p.addLine(to: .init(x: r.width * 0.88, y: r.height * 0.22)) } }
}
private struct Pfeil: Shape {
    func path(in r: CGRect) -> Path { Path { p in p.move(to: .init(x: 0, y: r.midY)); p.addLine(to: .init(x: r.maxX, y: r.midY)); p.move(to: .init(x: r.maxX - r.height / 2, y: 0)); p.addLine(to: .init(x: r.maxX, y: r.midY)); p.addLine(to: .init(x: r.maxX - r.height / 2, y: r.maxY)) } }
}
/// Der Zug von der Seite, vorab gemalt aus dem 3D-Modell (zugbilder.mjs): die vorderen 75 Meter, 380 mal 42 Punkte, Spitze rechts, 5 Punkte Luft davor.
/// Zugeschnitten auf die Größe, in der er erscheint: Ist ein Bild größer als seine Fläche, startet iOS die Live-Aktivität womöglich nicht.
enum Zugbilder {
    private static let erweiterung = Bundle.main.builtInPlugInsURL.flatMap { Bundle(url: $0.appending(path: "BahnNaviWidgets.appex")) }
    static func bild(_ name: String) -> UIImage? {
        (Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: "zuege") ?? erweiterung?.url(forResource: name, withExtension: "webp", subdirectory: "zuege")).flatMap { UIImage(contentsOfFile: $0.path()) }
    }
    /// Die vorderen `breite` Punkte, verkleinert auf `hoehe`
    static func spitze(_ name: String, breite: CGFloat, hoehe: CGFloat) -> UIImage? {
        guard let voll = bild(name)?.cgImage else { return nil }
        let je = CGFloat(voll.height) / hoehe, w = min(breite * je, CGFloat(voll.width))
        guard let vorn = voll.cropping(to: CGRect(x: CGFloat(voll.width) - w, y: 0, width: w, height: CGFloat(voll.height))) else { return nil }
        return UIImage(cgImage: vorn).preparingThumbnail(of: CGSize(width: (breite * 3).rounded(), height: (hoehe * 3).rounded()))
    }
}
extension Lage {
    /// „Gl. 1“
    fileprivate var gleisKurz: String { gleis.isEmpty ? linie : gleis.replacingOccurrences(of: "Gleis", with: "Gl.").replacingOccurrences(of: "Steig", with: "Stg.") }
    fileprivate var gleisTeile: (art: String, nummer: String)? { let t = gleis.split(separator: " ", maxSplits: 1).map(String.init); return t.count == 2 ? (t[0], t[1]) : nil }
    /// Alles in einem Satz für VoiceOver, mit Uhrzeiten statt laufender Minuten
    func ansage(veraltet: Bool, stand: Double) -> String {
        let zeit = art == .gleis ? "Abfahrt um \(uhr(ab))" : art == .raus ? "Ankunft um \(uhr(an))" : nil
        return [titel, zusatz, zeit, gleis.isEmpty ? nil : gleis, veraltet ? "Stand \(uhr(stand))" : nil].compactMap { $0 }.joined(separator: ", ")
    }
}

// MARK: Sperrbildschirm
/// Eine Fahrkarte: Jeder Halt wird gelocht, am Ziel kommt der Stempel.
struct LiveKarte: View {
    let stand: Fahrt.ContentState, veraltet: Bool
    var body: some View {
        let l = stand.jetzt(veraltet: veraltet)
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(l.linie).schrift(14, .bold).foregroundStyle(.white).padding(.horizontal, 8).padding(.vertical, 2).background(Color(0xD70015), in: .rect(cornerRadius: 5))
                    Spacer(minLength: 8)
                    Text(veraltet ? "Stand \(uhr(stand.stand))" : l.richtung.isEmpty ? "" : "nach \(l.richtung)").foregroundStyle(leise)
                }
                Spacer(minLength: 4)
                if l.art == .raus || l.art == .stopp {
                    Text(l.titel).schrift(20, .bold); Text(l.zusatz).schrift(14).foregroundStyle(leise)
                } else {
                    HStack(spacing: 8) {
                        halt(l.ab, l.von, .leading)
                        Pfeil().stroke(tinte, style: .init(lineWidth: 2, lineCap: .round, lineJoin: .round)).frame(width: 20, height: 11)
                        halt(l.an, l.nach, .trailing)
                    }
                }
                Spacer(minLength: 4)
                Lochung(halte: l.halte, vorbei: l.vorbei)
            }
            .schrift(13).padding(.vertical, 13).padding(.leading, 16).padding(.trailing, 12)
            Perforation().stroke(Color(0xB8B8BE), style: .init(lineWidth: 2, dash: [5, 5])).frame(width: 2).padding(.vertical, 12)
                .overlay(alignment: .top) { kerbe.offset(y: -9) }.overlay(alignment: .bottom) { kerbe.offset(y: 9) }
            abriss(l).padding(6).frame(width: 92)
        }
        .lineLimit(1).foregroundStyle(tinte).frame(height: 148).background(.white).clipped().dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(l.ansage(veraltet: veraltet, stand: stand.stand))
    }
    private var kerbe: some View { Circle().fill(Color(0xC9C9CF)).frame(width: 18, height: 18) }
    private func halt(_ t: Double, _ ort: String, _ seite: HorizontalAlignment) -> some View {
        VStack(alignment: seite, spacing: 0) { Text(uhr(t)).schrift(22, .bold).monospacedDigit(); Text(ort).foregroundStyle(leise) }.frame(maxWidth: .infinity, alignment: seite == .leading ? .leading : .trailing)
    }
    @ViewBuilder private func abriss(_ l: Lage) -> some View {
        if l.art == .da {
            VStack(spacing: 0) { Text(l.nach); Text(uhr(l.an)) }.schrift(15, .bold).foregroundStyle(rot).padding(.vertical, 7).padding(.horizontal, 6)
                .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(Color(0xD70015), lineWidth: 3) }.rotationEffect(.degrees(-9))
        } else if let bis = l.bis {
            VStack(spacing: 2) {
                if let g = l.gleisTeile {
                    Text(g.art).schrift(13).foregroundStyle(leise)
                    Text(g.nummer).schrift(42, .bold)
                    restText(bis).schrift(17, .semibold).multilineTextAlignment(.center)
                } else {
                    Text("noch").schrift(13).foregroundStyle(leise)
                    restText(bis).schrift(25, .bold).multilineTextAlignment(.center)
                }
                if l.spaet > 0 { Text("+\(l.spaet) min").schrift(13, .semibold).foregroundStyle(rot) }
            }
        } else { Text("Neu\nsuchen").schrift(17, .bold).multilineTextAlignment(.center).lineLimit(2) }
    }
}
private struct Perforation: Shape { func path(in r: CGRect) -> Path { Path { p in p.move(to: .init(x: r.midX, y: 0)); p.addLine(to: .init(x: r.midX, y: r.maxY)) } } }
/// Gelocht ist voll, der letzte Halt davor größer und mit Kern, damit es nicht nur an der Farbe hängt.
private struct Lochung: View {
    let halte, vorbei: Int
    var body: some View {
        let d: CGFloat = halte > 10 ? 9 : 12
        HStack(spacing: 0) {
            ForEach(0..<halte, id: \.self) { i in
                if i > 0 { Spacer(minLength: 0) }
                Circle().strokeBorder(tinte, lineWidth: 2).background(i < vorbei ? tinte : .clear, in: .circle).frame(width: d, height: d)
                    .overlay { if i == vorbei - 1, vorbei < halte { Circle().fill(Color(0xD70015)).padding(-2).overlay { Circle().fill(.white).padding(d / 3) } } }
            }
        }.frame(height: 16)
    }
}

// MARK: Dynamic Island
/// Offen: Der Zug steht auf dem Gleis und rückt mit jedem neuen Stand weiter. Nichts liegt vor ihm.
struct LiveInsel: View {
    let stand: Fahrt.ContentState, veraltet: Bool
    @Environment(\.accessibilityReduceMotion) private var ruhig
    var body: some View {
        let l = stand.jetzt(veraltet: veraltet)
        VStack(spacing: 8) {
            GeometryReader { g in
                if let b = Zugbilder.spitze(l.bild, breite: 356, hoehe: 42) {
                    // Die Spitze (351 Punkte vom linken Bildrand) fährt von 110 bis kurz vor den rechten Rand
                    Image(uiImage: b).resizable().frame(width: 356, height: 42).offset(x: 110 + l.p * (min(g.size.width, 371) - 130) - 351).animation(ruhig ? nil : .smooth(duration: 1.6), value: l.p)
                }
            }.frame(height: 42).clipped().overlay(alignment: .bottom) { Color(0x77777F).frame(height: 2) }
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(l.titel).schrift(17, .semibold)
                    Text(l.kurz).schrift(14).foregroundStyle(Color(0xC9C9CF))
                    if veraltet { Text("Stand \(uhr(stand.stand))").schrift(12).foregroundStyle(Color(0xC9C9CF)) }
                }
                Spacer(minLength: 0)
                if l.art == .da { Haken().stroke(.white, style: .init(lineWidth: 3, lineCap: .round, lineJoin: .round)).frame(width: 28, height: 28) }
                if let bis = l.bis { spalte("noch") { restText(bis).multilineTextAlignment(.center) }.frame(width: mitStunde(bis) ? 92 : 64) }
                if let g = l.gleisTeile { spalte(g.art) { Text(g.nummer) }.frame(width: 44) }
            }.padding(.horizontal, 18)
        }
        .lineLimit(1).foregroundStyle(.white).padding(.bottom, 6).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(l.ansage(veraltet: veraltet, stand: stand.stand))
    }
    private func spalte<V: View>(_ oben: String, @ViewBuilder _ unten: () -> V) -> some View { VStack(spacing: 0) { Text(oben).schrift(12); unten().schrift(18, .bold) } }
}
/// Klein, links: je nach Lage Gleis, Zug oder eine kurze Ansage
struct LiveLinks: View {
    let l: Lage
    var body: some View {
        Group {
            switch l.art {
            case .gleis: schild(l.gleisKurz)
            case .zug:
                if let b = Zugbilder.spitze(l.bild, breite: 52, hoehe: 27) { Image(uiImage: b).resizable().frame(width: 52, height: 27).clipShape(.rect(cornerRadius: 6)) } else { schild(l.linie) }
            case .raus: Text("Raus").fontWeight(.bold)
            case .stopp: Text("Stopp").fontWeight(.bold)
            case .da: Haken().stroke(.white, style: .init(lineWidth: 3, lineCap: .round, lineJoin: .round)).frame(width: 20, height: 20)
            }
        }
        .schrift(15).lineLimit(1).foregroundStyle(.white).padding(.leading, 4)
        .accessibilityElement(children: .ignore).accessibilityLabel(l.art == .gleis ? "\(l.titel), \(l.gleis.isEmpty ? "Gleis noch offen" : l.gleis)" : l.titel)
    }
    private func schild(_ t: String) -> some View { Text(t).fontWeight(.semibold).foregroundStyle(tinte).padding(.horizontal, 7).padding(.vertical, 2).background(.white, in: .rect(cornerRadius: 6)).frame(maxWidth: 64) }
}
/// Klein, rechts, und die kleinste Form, wenn noch eine andere App in der Insel steht
struct LiveMinuten: View {
    let l: Lage
    var winzig = false
    var body: some View {
        Group {
            if let bis = l.bis {
                let lang = mitStunde(bis)
                // Ganz klein und ab einer Stunde steht „min“ unter der Zahl. Breiter als 50 geht nicht, sonst schiebt die Insel das Gleis links unter die Kamera.
                restText(bis).schrift(winzig || lang ? 12 : 15, .semibold).lineLimit(winzig || lang ? 2 : 1).multilineTextAlignment(winzig ? .center : .trailing).frame(width: winzig ? lang ? 42 : 28 : 50)
            } else if l.art == .stopp { Text(winzig ? "!" : l.linie).accessibilityLabel(l.titel) } else if winzig { Haken().stroke(.white, style: .init(lineWidth: 3, lineCap: .round, lineJoin: .round)).frame(width: 18, height: 18).accessibilityLabel(l.titel) } else { Text("Da") }
        }.schrift(winzig ? 12 : 15, .semibold).lineLimit(1).foregroundStyle(.white)
    }
}
