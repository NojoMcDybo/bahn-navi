import SwiftUI
import WidgetKit

// Die drei Widgets. Liegt auch in der App, damit die Tests jede Lage als Bild ablegen können.

private let rot = Color(0xD70015)
/// Wie das iPhone das Widget gerade zeichnet. Ohne `farbig` (getönt oder Sperrbildschirm) zählt nur die Deckkraft: Flächen mit Schrift werden dann zu Rahmen.
struct Aussehen {
    var dunkel = false
    var farbig = true
    var mittel = false
    fileprivate var tinte: Color { !farbig ? .primary : dunkel ? .white : Color(0x0B0B0C) }
    fileprivate var leise: Color { !farbig ? .secondary : dunkel ? Color(0xB0B0B6) : Color(0x55555B) }
    fileprivate var rotText: Color { !farbig ? .primary : dunkel ? Color(0xFF8F87) : Color(0xC40013) }
    var grund: Color { dunkel ? Color(0x1C1C1E) : .white }
}
extension View {
    /// Rot hinterlegt, ohne Farbe umrandet
    @ViewBuilder fileprivate func schild(_ s: Aussehen, _ rund: CGFloat = 5) -> some View {
        if s.farbig { foregroundStyle(.white).background(rot, in: .rect(cornerRadius: rund)) } else { overlay { RoundedRectangle(cornerRadius: rund).strokeBorder(.primary, lineWidth: 1.5) } }
    }
}
extension WegInhalt {
    fileprivate var gleisText: String { gleis.isEmpty ? "\(steig) offen" : "\(steig) \(gleis)" }
    fileprivate var spaeter: String { spaet > 0 ? ", \(spaet) min später" : "" }
    /// Alles in einem Satz für VoiceOver, mit Uhrzeiten statt laufender Minuten
    func ansage(_ stand: String) -> String {
        let anfang = los ? "\(linie) nach \(richtung), Abfahrt \(wann) ab \(hier)\(spaeter), \(gleis.isEmpty ? "\(steig) noch offen" : gleisText)" : "Du sitzt in \(linie)"
        return [anfang, "Ankunft um \(uhr(an)) \(ziel)", umstieg, letzte ? "letzte gute Fahrt" : "", stand].filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

// MARK: A Dein nächster Zug
struct ZugWidget: View {
    let w: WegInhalt, stand: String, s: Aussehen
    /// Der echte Ort, wenn die App ihn schon einmal gezeigt hat
    let ort: UIImage?
    var body: some View {
        VStack(spacing: 0) {
            GeometryReader { g in
                ZStack(alignment: .bottomLeading) {
                    if s.farbig {
                        s.dunkel ? Color(0x141416) : Color.white
                        if let ort { Image(uiImage: ort).resizable().frame(width: 364, height: 74) }
                    }
                    // Nichts liegt vor dem Zug, vor seiner Spitze bleibt etwas Luft
                    let breit = min(380, g.size.width - (s.mittel ? 9 : 33))
                    if let b = Zugbilder.spitze(w.bild + (s.dunkel || !s.farbig ? "" : "-t"), breite: breit, hoehe: 42) {
                        Image(uiImage: b).resizable().widgetAccentedRenderingMode(.desaturated).frame(width: breit, height: 42).offset(y: 2)
                    }
                }.frame(width: g.size.width, height: g.size.height, alignment: .bottomLeading).clipped()
            }
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top, spacing: 8) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(titel).schrift(16, .bold)
                        (w.zaehlen ? s.mittel ? Text("in \(restText(w.bis))") : restText(w.bis) : Text(uhr(w.bis))).schrift(20, .bold).monospacedDigit()
                    }
                    Spacer(minLength: 0)
                    if w.los {
                        VStack(spacing: 0) { Text(w.steig).schrift(13).foregroundStyle(s.leise); Text(w.gleis.isEmpty ? "offen" : w.gleis).schrift(w.gleis.isEmpty ? 15 : 26, .bold) }.frame(maxWidth: s.mittel ? 64 : 48)
                    }
                }
                Text(unten).schrift(13).foregroundStyle(s.leise)
            }.padding(.horizontal, 14).padding(.top, 8).frame(height: 84, alignment: .top)
        }
        .lineLimit(1).foregroundStyle(s.tinte).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(w.ansage(stand))
    }
    private var titel: String { !s.mittel ? w.linie : w.los ? "\(w.linie) nach \(w.richtung)" : "\(w.linie), Ankunft \(w.ziel)" }
    private var unten: String {
        // Klein ist nur für eine Angabe Platz, die wichtigste gewinnt
        let hinweis = w.letzte ? "letzte gute Fahrt" : stand
        if !s.mittel, !hinweis.isEmpty { return hinweis }
        let zeit = !w.los ? "an \(w.wann)" : s.mittel ? "ab \(w.hier) \(w.wann)\(w.spaeter)" : w.wann + (w.spaet > 0 ? ", +\(w.spaet)" : "")
        return hinweis.isEmpty ? zeit : "\(zeit), \(hinweis)"
    }
}

// MARK: B Abfahrtstafel
/// Immer dunkel, wie die Anzeige am Bahnsteig
struct TafelWidget: View {
    let t: TafelInhalt, stand: String
    var s: Aussehen
    init(t: TafelInhalt, stand: String, s: Aussehen) { self.t = t; self.stand = stand; self.s = s; self.s.dunkel = true }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack { Text(t.name); Spacer(minLength: 4); Text(stand).layoutPriority(1) }.schrift(13).foregroundStyle(s.leise)
            ForEach(s.mittel ? t.mittel : t.klein, id: \.self) { z in Spacer(minLength: 2); zeile(z) }
            if (s.mittel ? t.mittel : t.klein).count < 3 { Spacer(minLength: 0) }
        }.padding(.horizontal, 14).padding(.vertical, 12).lineLimit(1).foregroundStyle(s.tinte).dynamicTypeSize(.large)
    }
    private func zeile(_ z: Abfahrt) -> some View {
        let dein = z.dein == true
        return HStack(spacing: s.mittel ? 8 : 6) {
            Text(uhr(z.ab)).monospacedDigit().frame(width: 44, alignment: .leading)
            Text(z.linie).schrift(13, .bold).padding(.horizontal, 3).padding(.vertical, 3).frame(width: 52).schild(s)
            if s.mittel { Text(z.richtung) }
            Spacer(minLength: 0)
            Text(z.gleis.isEmpty ? "–" : s.mittel ? "Gl. \(z.gleis)" : z.gleis)
        }
        .schrift(15, dein ? .heavy : .medium)
        .overlay(alignment: .leading) { if dein { Capsule().fill(s.farbig ? Color(0xFF4A55) : .primary).frame(width: 4).offset(x: -9) } }
        .accessibilityElement(children: .ignore).accessibilityLabel("\(uhr(z.ab)), \(z.linie) nach \(z.richtung), \(z.gleis.isEmpty ? "Gleis noch offen" : "Gleis \(z.gleis)")\(z.spaet > 0 ? ", \(z.spaet) min später" : "")\(dein ? ", dein Zug" : "")")
    }
}

// MARK: C Dein Weg
struct WegWidget: View {
    let w: WegInhalt, stand: String, s: Aussehen
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 0) { Text(w.ziel).schrift(13).foregroundStyle(s.leise); Text(uhr(w.an)).schrift(38, .bold).monospacedDigit().tracking(-1) }
                Spacer(minLength: 8)
                if s.mittel { VStack(alignment: .trailing, spacing: 0) { los.multilineTextAlignment(.trailing); Text(w.los ? "\(w.linie) \(w.wann), \(w.gleisText)" : "\(w.linie), du bist unterwegs").schrift(13).foregroundStyle(s.leise) } }
            }
            Spacer(minLength: 2)
            WegStrich(weg: w.weg, s: s)
            Spacer(minLength: 2)
            if s.mittel {
                HStack {
                    Text(uhr(w.ab)); Spacer(minLength: 4)
                    (w.letzte ? Text("Letzte gute Fahrt").foregroundStyle(s.rotText).bold() + Text(", \(stand.isEmpty ? umstiege : stand)") : Text(mitte)).foregroundStyle(s.leise)
                    Spacer(minLength: 4); Text(uhr(w.an))
                }.schrift(13, .semibold)
            } else {
                los
                Text(w.letzte ? "letzte gute Fahrt" : !stand.isEmpty ? stand : w.los ? "\(w.linie), \(w.gleisText)" : w.linie).schrift(13, w.letzte ? .bold : .regular).foregroundStyle(w.letzte ? s.rotText : s.leise)
            }
        }.padding(.horizontal, 15).padding(.vertical, 13).lineLimit(1).foregroundStyle(s.tinte).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(w.ansage(stand))
    }
    private var mitte: String { stand.isEmpty ? w.umstieg : stand }
    private var umstiege: String { let n = w.weg.filter { !$0.linie.isEmpty }.count - 1; return n < 1 ? "ohne Umstieg" : n == 1 ? "1 Umstieg" : "\(n) Umstiege" }
    private var los: some View { (w.zaehlen ? Text("\(w.los ? "Los" : "Da") in \(restText(w.bis))") : Text("\(w.los ? "Los" : "Da") \(w.wann)")).schrift(15, .semibold).monospacedDigit() }
}
/// Jeder Zug ein Balken, so lang wie seine Fahrt, das Warten gestrichelt. Passen die Namen nicht hinein, werden die Balken schmal und alle Linien stehen darunter.
private struct WegStrich: View {
    let weg: [Stueck], s: Aussehen
    var body: some View {
        let linien = weg.map(\.linie).filter { !$0.isEmpty }, innen = linien.count <= (s.mittel ? 5 : 2)
        VStack(alignment: .leading, spacing: 3) {
            GeometryReader { g in
                let mind: CGFloat = innen ? 44 : 8, zuege = CGFloat(linien.count), frei = max(0, g.size.width - zuege * mind - (CGFloat(weg.count) - zuege) * 12), alle = CGFloat(max(1, weg.reduce(0) { $0 + $1.min }))
                HStack(spacing: 0) {
                    ForEach(Array(weg.enumerated()), id: \.offset) { _, x in
                        let mehr = frei * CGFloat(x.min) / alle
                        if x.linie.isEmpty {
                            Strichel().stroke(s.farbig ? Color(0x77777F) : .secondary, style: .init(lineWidth: 3, dash: [4, 4])).frame(width: 6 + mehr, height: 3).padding(.horizontal, 3)
                        } else if innen {
                            Text(x.linie).schrift(13, .bold).padding(.horizontal, 2).frame(width: mind + mehr, height: 22).schild(s)
                        } else { Capsule().fill(s.farbig ? rot : .primary).frame(width: mind + mehr, height: 7) }
                    }
                }.frame(height: g.size.height)
            }.frame(height: innen ? 26 : 7)
            if !innen { Text(linien.joined(separator: ", ")).schrift(13, .bold) }
        }
    }
}
private struct Strichel: Shape { func path(in r: CGRect) -> Path { Path { p in p.move(to: .init(x: 0, y: r.midY)); p.addLine(to: .init(x: r.maxX, y: r.midY)) } } }

// MARK: Fahrkarte
/// Was auf der kleinen Karte steht, ohne Grund darunter. `dunkel` heißt helle Schrift für schwarzen Grund, mit Hell und Dunkel am iPhone hat das nichts zu tun.
struct KleineKarte: View {
    let k: KarteInhalt
    var farbig = true
    var dunkel = false
    /// Weniger Platz, für die Karte im Schlitz
    var eng = false
    /// Vom Falz bis zum unteren Rand der Angaben, damit die Abrisslöcher genau auf dem Falz sitzen
    static let abriss: CGFloat = 20
    var body: some View {
        let s = Aussehen(dunkel: dunkel, farbig: farbig)
        let leise = dunkel && farbig ? Color(0xC0C0C6) : s.leise, linien = dunkel && farbig ? Color(0xFF6961) : s.rotText, umstieg = dunkel ? Color(0xFF4A55) : rot
        VStack(alignment: .leading, spacing: 0) {
            // Die Linien gehen vor: Reicht der Platz nicht, wird erst das Datum kürzer und fällt dann weg
            ViewThatFits(in: .horizontal) { kopf(k.datum, linien, leise); kopf(k.tag, linien, leise); kopf("", linien, leise) }
            Spacer(minLength: 1)
            Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: eng ? 7 : 9, verticalSpacing: eng ? 1 : 2) {
                GridRow { Text(k.ab).fixedSize(); Text(k.von).frame(maxWidth: .infinity, alignment: .leading) }
                GridRow { Text(k.an).fixedSize(); Text(k.nach).frame(maxWidth: .infinity, alignment: .leading) }
            }.font(.system(size: eng ? 15 : 17, weight: .bold)).minimumScaleFactor(0.85).monospacedDigit() // lange Namen lieber kürzen als klein schreiben
            Spacer(minLength: 2)
            // Umstiege sind rot und dick, so bleiben sie auch ohne Farbe zu erkennen
            Canvas { c, g in for x in k.striche { let b = g.width * (x.um ? 0.02 : 0.008); c.fill(Path(CGRect(x: x.x * (g.width - b), y: 0, width: b, height: g.height)), with: .color(x.um && farbig ? umstieg : s.tinte)) } }.frame(height: eng ? 18 : 24)
            Spacer(minLength: 3)
            Strichel().stroke(farbig ? Color(dunkel ? 0x6B6B72 : 0xB8B8BE) : .secondary, style: .init(lineWidth: 1.5, dash: [4, 3])).frame(height: 1.5).padding(.horizontal, -4)
            HStack { Text(k.dauer); Spacer(minLength: 4); Text(k.gleis) }.foregroundStyle(leise).frame(height: Self.abriss, alignment: .bottom)
        }.schrift(12).lineLimit(1).foregroundStyle(s.tinte).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(k.satz)
    }
    private func kopf(_ datum: String, _ linien: Color, _ leise: Color) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) { Text(k.linien).schrift(eng ? 12 : 13, .bold).foregroundStyle(linien); Spacer(minLength: datum.isEmpty ? 0 : 6); Text(datum).foregroundStyle(leise) }
    }
}

/// „Frisch gedruckt“: Die Karte hängt aus dem roten Schlitz, durch die Abrisslöcher sieht man den Hintergrund.
struct DruckWidget: View {
    let k: KarteInhalt
    var farbig = true
    private static let rand: CGFloat = 8
    var body: some View {
        let form = Abrisskarte(loch: Self.rand + KleineKarte.abriss)
        KleineKarte(k: k, farbig: farbig, eng: true).padding(.horizontal, 11).padding(.top, 14).padding(.bottom, Self.rand)
            // Getönt zählt nur die Deckkraft: Auf vollem Papier wäre die Schrift weg, deshalb nur der Umriss
            .background { if farbig { form.fill(.white).shadow(color: .black.opacity(0.3), radius: 5, y: 4) } else { form.stroke(.primary, lineWidth: 1.5) } }
            .padding(.horizontal, 17).padding(.top, 18).padding(.bottom, 12)
            .overlay(alignment: .top) { Capsule().fill(farbig ? rot : .primary).frame(height: 7).padding(.horizontal, 9).padding(.top, 14) }
    }
}
private struct Abrisskarte: Shape {
    /// Höhe der Löcher über dem unteren Rand
    let loch: CGFloat
    func path(in r: CGRect) -> Path {
        var p = UnevenRoundedRectangle(bottomLeadingRadius: 12, bottomTrailingRadius: 12).path(in: r)
        for x in [r.minX, r.maxX] { p = p.subtracting(Path(ellipseIn: CGRect(x: x - 6, y: r.maxY - loch - 6, width: 12, height: 12))) }
        return p
    }
}

// MARK: Sperrbildschirm
/// Drei Zeilen im Kreis
struct RundWidget: View {
    let e: Eintrag, art: Widgetart
    var body: some View {
        VStack(spacing: 0) {
            switch e.inhalt {
            case .weg(let w) where art == .zug: Text(w.linie); (w.zaehlen ? restText(w.bis) : Text(uhr(w.bis))).schrift(17, .bold).monospacedDigit().multilineTextAlignment(.center); Text(w.los ? w.gleis.isEmpty ? "Abfahrt" : "Gl. \(w.gleis)" : "Ankunft")
            case .weg(let w): Text("da um"); Text(uhr(w.an)).schrift(20, .bold).monospacedDigit()
            case .tafel(let t): Text(t.eins.gleis.isEmpty ? t.eins.linie : "Gleis"); Text(t.eins.gleis.isEmpty ? uhr(t.eins.ab) : t.eins.gleis).schrift(24, .bold)
            case .leer, .karte: Text("Bahn"); Text("–").schrift(20, .bold)
            }
        }.schrift(12, .semibold).lineLimit(1).padding(6).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(e.ansage)
    }
}
/// Zwei oder drei Zeilen unter der Uhr
struct EckWidget: View {
    let e: Eintrag, art: Widgetart
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            switch e.inhalt {
            case .weg(let w) where art == .zug:
                (w.zaehlen ? Text("\(w.linie) in \(restText(w.bis))") : Text("\(w.linie) \(w.wann)")).schrift(16, .bold).monospacedDigit()
                Text(w.los ? "\(w.gleisText), \(uhr(w.bis)) Uhr" : "Ankunft \(w.ziel)"); if w.letzte { Text("letzte gute Fahrt") } else if !e.stand.isEmpty { Text(e.stand) }
            case .weg(let w):
                Text("\(uhr(w.an)) \(w.ziel)").schrift(16, .bold)
                w.zaehlen ? Text("\(w.los ? "los" : "da") in \(restText(w.bis))").monospacedDigit() : Text("los \(w.wann)"); if w.letzte { Text("letzte gute Fahrt") } else if !e.stand.isEmpty { Text(e.stand) }
            case .tafel(let t):
                Text("\(uhr(t.eins.ab)) \(t.eins.linie)").schrift(16, .bold); Text(t.eins.richtung); Text(e.stand.isEmpty ? t.name : e.stand)
            case .karte(let k): Text(k.satz).lineLimit(3)
            case .leer(let l): Text(l.titel).schrift(14, .bold).lineLimit(2); Text(l.rat.replacingOccurrences(of: " in der App", with: "")).schrift(12).lineLimit(2)
            }
        }.schrift(14).lineLimit(1).frame(maxWidth: .infinity, alignment: .leading).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(e.ansage)
    }
}

// MARK: Nichts zu zeigen
extension Leer {
    var titel: String {
        switch self {
        case .app: "Öffne einmal Bahn-Navi"
        case .strecke: "Noch keine Strecke bekannt"
        case .hier: "Von hier kennt die App noch keine Strecke"
        case .bahnhof: "Kein Bahnhof bekannt"
        case .netz: "Gerade keine Verbindung"
        case .ende: "Keine Abfahrt gefunden"
        case .sammlung: "Noch keine Fahrkarte"
        }
    }
    var rat: String {
        switch self {
        case .app: "Danach geht es hier los."
        case .strecke, .hier: "Druck in der App eine Fahrkarte, dann steht hier dein Zug."
        case .bahnhof: "Erlaub in der App den Standort oder druck eine Fahrkarte."
        case .netz: "Das Widget versucht es gleich noch einmal."
        case .ende: "In der App kannst du später suchen."
        case .sammlung: "Druck in der App einen Fahrplan und tipp auf „Sammeln“."
        }
    }
}
struct LeerWidget: View {
    let l: Leer, stand: String, s: Aussehen
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(l.titel).schrift(16, .bold); Text(l.rat).schrift(13).foregroundStyle(s.leise)
            if !stand.isEmpty { Text(stand).schrift(13).foregroundStyle(s.leise) }
        }.foregroundStyle(s.tinte).padding(14).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).dynamicTypeSize(.large).accessibilityElement(children: .combine)
    }
}
extension Eintrag {
    var ansage: String {
        switch inhalt {
        case .weg(let w): w.ansage(stand)
        case .tafel(let t): "\(t.name), \(uhr(t.eins.ab)), \(t.eins.linie) nach \(t.eins.richtung)\(t.eins.gleis.isEmpty ? "" : ", Gleis \(t.eins.gleis)")\(stand.isEmpty ? "" : ", \(stand)")"
        case .karte(let k): k.satz
        case .leer(let l): "\(l.titel). \(l.rat)"
        }
    }
}
/// Klein oder mittel auf dem Home-Bildschirm
struct HomeWidget: View {
    let e: Eintrag, art: Widgetart, s: Aussehen
    var ordner = Gruppe.ordner
    var body: some View {
        switch e.inhalt {
        case .weg(let w) where art == .zug: ZugWidget(w: w, stand: e.stand, s: s, ort: s.farbig ? w.stelle.flatMap { Gruppe.ortsbild(an: $0, nacht: s.dunkel, ordner) } : nil)
        case .weg(let w): WegWidget(w: w, stand: e.stand, s: s)
        case .tafel(let t): TafelWidget(t: t, stand: e.stand, s: s)
        case .karte(let k) where art == .druck: DruckWidget(k: k, farbig: s.farbig)
        case .karte(let k): KleineKarte(k: k, farbig: s.farbig, dunkel: true).padding(.horizontal, 15).padding(.top, 14).padding(.bottom, 13)
        case .leer(let l): LeerWidget(l: l, stand: e.stand, s: Aussehen(dunkel: s.dunkel || art.istKarte, farbig: s.farbig, mittel: s.mittel))
        }
    }
    /// Getönt nimmt iOS den Hintergrund weg
    var grund: Color {
        if case .tafel = e.inhalt { return Color(0x0B0B0C) }
        return art.istKarte ? Color(0x0B0B0C) : s.grund // in Hell und Dunkel gleich
    }
}
