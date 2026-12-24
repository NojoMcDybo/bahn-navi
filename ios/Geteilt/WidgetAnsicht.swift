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
/// Zählt von selbst herunter
private func rest(_ bis: Double) -> Text { let ziel = datum(bis); return Text(timerInterval: min(.now, ziel)...ziel, countsDown: true, showsHours: true) }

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
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(titel).font(.system(size: 16, weight: .bold))
                    (w.zaehlen ? s.mittel ? Text("in \(rest(w.bis))") : rest(w.bis) : Text(uhr(w.bis))).font(.system(size: 20, weight: .bold)).monospacedDigit()
                    Text(unten).font(.system(size: 13)).foregroundStyle(s.leise)
                }
                Spacer(minLength: 0)
                if w.los {
                    VStack(spacing: 0) { Text(w.steig).font(.system(size: 13)).foregroundStyle(s.leise); Text(w.gleis.isEmpty ? "offen" : w.gleis).font(.system(size: w.gleis.isEmpty ? 15 : 26, weight: .bold)) }.frame(maxWidth: s.mittel ? 64 : 48)
                }
            }.padding(.horizontal, 14).padding(.top, 8).frame(height: 84, alignment: .top)
        }
        .lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(s.tinte).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(w.ansage(stand))
    }
    private var titel: String { !s.mittel ? w.linie : w.los ? "\(w.linie) nach \(w.richtung)" : "\(w.linie), Ankunft \(w.ziel)" }
    private var unten: String {
        guard w.los else { return ["an \(w.wann)", stand].filter { !$0.isEmpty }.joined(separator: ", ") }
        if !s.mittel { return [w.letzte ? "letzte gute Fahrt" : w.wann + (w.spaet > 0 ? ", +\(w.spaet)" : ""), stand].filter { !$0.isEmpty }.joined(separator: ", ") }
        return ["ab \(w.hier) \(w.wann)\(w.spaeter)", w.letzte ? "letzte gute Fahrt" : "", stand].filter { !$0.isEmpty }.joined(separator: ", ")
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
            HStack { Text(t.name); Spacer(minLength: 4); Text(stand) }.font(.system(size: 13)).foregroundStyle(s.leise)
            ForEach(s.mittel ? t.mittel : t.klein, id: \.self) { z in Spacer(minLength: 2); zeile(z) }
            if (s.mittel ? t.mittel : t.klein).count < 3 { Spacer(minLength: 0) }
        }.padding(.horizontal, 14).padding(.vertical, 12).lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(s.tinte).dynamicTypeSize(.large)
    }
    private func zeile(_ z: Abfahrt) -> some View {
        let dein = z.dein == true
        return HStack(spacing: s.mittel ? 8 : 6) {
            Text(uhr(z.ab)).monospacedDigit().frame(width: 44, alignment: .leading)
            Text(z.linie).font(.system(size: 13, weight: .bold)).padding(.horizontal, 3).padding(.vertical, 3).frame(width: 52).schild(s)
            if s.mittel { Text(z.richtung) }
            Spacer(minLength: 0)
            Text(z.gleis.isEmpty ? "–" : s.mittel ? "Gl. \(z.gleis)" : z.gleis)
        }
        .font(.system(size: 15, weight: dein ? .heavy : .medium))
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
                VStack(alignment: .leading, spacing: 0) { Text(w.ziel).font(.system(size: 13)).foregroundStyle(s.leise); Text(uhr(w.an)).font(.system(size: 38, weight: .bold)).monospacedDigit().tracking(-1) }
                Spacer(minLength: 8)
                if s.mittel { VStack(alignment: .trailing, spacing: 0) { los.multilineTextAlignment(.trailing); Text(w.los ? "\(w.linie) \(w.wann), \(w.gleisText)" : "\(w.linie), du bist unterwegs").font(.system(size: 13)).foregroundStyle(s.leise) } }
            }
            Spacer(minLength: 2)
            WegStrich(weg: w.weg, s: s)
            Spacer(minLength: 2)
            if s.mittel {
                HStack {
                    Text(uhr(w.ab)); Spacer(minLength: 4)
                    (w.letzte ? Text("Letzte gute Fahrt").foregroundStyle(s.rotText).bold() + Text(mitte.isEmpty ? "" : ", \(mitte)") : Text(mitte)).foregroundStyle(s.leise)
                    Spacer(minLength: 4); Text(uhr(w.an))
                }.font(.system(size: 13, weight: .semibold))
            } else {
                los
                Text(w.letzte ? "letzte gute Fahrt" : !stand.isEmpty ? stand : w.los ? "\(w.linie), \(w.gleisText)" : w.linie).font(.system(size: 13, weight: w.letzte ? .bold : .regular)).foregroundStyle(w.letzte ? s.rotText : s.leise)
            }
        }.padding(.horizontal, 15).padding(.vertical, 13).lineLimit(1).minimumScaleFactor(0.6).foregroundStyle(s.tinte).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(w.ansage(stand))
    }
    private var mitte: String { stand.isEmpty ? w.umstieg : stand }
    private var los: some View { (w.zaehlen ? Text("\(w.los ? "Los" : "Da") in \(rest(w.bis))") : Text("\(w.los ? "Los" : "Da") \(w.wann)")).font(.system(size: 15, weight: .semibold)).monospacedDigit() }
}
/// Jeder Zug ein Balken, so lang wie seine Fahrt, das Warten gestrichelt
private struct WegStrich: View {
    let weg: [Stueck], s: Aussehen
    var body: some View {
        GeometryReader { g in
            let zuege = CGFloat(weg.filter { !$0.linie.isEmpty }.count), mind: CGFloat = s.mittel ? 34 : 8, frei = max(0, g.size.width - zuege * mind - (CGFloat(weg.count) - zuege) * 12), alle = CGFloat(max(1, weg.reduce(0) { $0 + $1.min }))
            HStack(spacing: 0) {
                ForEach(Array(weg.enumerated()), id: \.offset) { _, x in
                    let mehr = frei * CGFloat(x.min) / alle
                    if x.linie.isEmpty {
                        Strichel().stroke(s.farbig ? Color(0x77777F) : .secondary, style: .init(lineWidth: 3, dash: [4, 4])).frame(width: 6 + mehr, height: 3).padding(.horizontal, 3)
                    } else {
                        Text(s.mittel || weg.count <= 3 ? x.linie : " ").font(.system(size: 13, weight: .bold)).minimumScaleFactor(0.5).padding(.horizontal, 2).frame(width: mind + mehr, height: 22).schild(s)
                    }
                }
            }.frame(height: 26)
        }.frame(height: 26)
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
            HStack(alignment: .firstTextBaseline, spacing: 6) { Text(k.linien).font(.system(size: 13, weight: .bold)).foregroundStyle(linien); Spacer(minLength: 0); Text(k.datum).foregroundStyle(leise).layoutPriority(1) }
            Spacer(minLength: 1)
            Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: eng ? 7 : 9, verticalSpacing: eng ? 1 : 2) {
                GridRow { Text(k.ab).fixedSize(); Text(k.von).frame(maxWidth: .infinity, alignment: .leading) }
                GridRow { Text(k.an).fixedSize(); Text(k.nach).frame(maxWidth: .infinity, alignment: .leading) }
            }.font(.system(size: eng ? 15 : 17, weight: .bold)).monospacedDigit()
            Spacer(minLength: 2)
            // Umstiege sind rot und dick, so bleiben sie auch ohne Farbe zu erkennen
            Canvas { c, g in for x in k.striche { let b = g.width * (x.um ? 0.02 : 0.008); c.fill(Path(CGRect(x: x.x * (g.width - b), y: 0, width: b, height: g.height)), with: .color(x.um && farbig ? umstieg : s.tinte)) } }.frame(height: eng ? 18 : 24)
            Spacer(minLength: 3)
            Strichel().stroke(farbig ? Color(dunkel ? 0x6B6B72 : 0xB8B8BE) : .secondary, style: .init(lineWidth: 1.5, dash: [4, 3])).frame(height: 1.5).padding(.horizontal, -4)
            HStack { Text(k.dauer); Spacer(minLength: 4); Text(k.gleis) }.foregroundStyle(leise).frame(height: Self.abriss, alignment: .bottom)
        }.font(.system(size: 12)).lineLimit(1).minimumScaleFactor(0.55).foregroundStyle(s.tinte).dynamicTypeSize(.large)
        .accessibilityElement(children: .ignore).accessibilityLabel(k.satz)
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
            case .weg(let w) where art == .zug: Text(w.linie); (w.zaehlen ? rest(w.bis) : Text(uhr(w.bis))).font(.system(size: 17, weight: .bold)).monospacedDigit().multilineTextAlignment(.center); Text(w.los ? w.gleis.isEmpty ? "Abfahrt" : "Gl. \(w.gleis)" : "Ankunft")
            case .weg(let w): Text("da um"); Text(uhr(w.an)).font(.system(size: 20, weight: .bold)).monospacedDigit()
            case .tafel(let t): Text(t.eins.gleis.isEmpty ? t.eins.linie : "Gleis"); Text(t.eins.gleis.isEmpty ? uhr(t.eins.ab) : t.eins.gleis).font(.system(size: 24, weight: .bold))
            case .leer, .karte: Text("Bahn"); Text("–").font(.system(size: 20, weight: .bold))
            }
        }.font(.system(size: 12, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.5).padding(6).dynamicTypeSize(.large)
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
                (w.zaehlen ? Text("\(w.linie) in \(rest(w.bis))") : Text("\(w.linie) \(w.wann)")).font(.system(size: 16, weight: .bold)).monospacedDigit()
                Text(w.los ? "\(w.gleisText), \(uhr(w.bis)) Uhr" : "Ankunft \(w.ziel)"); if w.letzte { Text("letzte gute Fahrt") } else if !e.stand.isEmpty { Text(e.stand) }
            case .weg(let w):
                Text("\(uhr(w.an)) \(w.ziel)").font(.system(size: 16, weight: .bold))
                w.zaehlen ? Text("\(w.los ? "los" : "da") in \(rest(w.bis))").monospacedDigit() : Text("los \(w.wann)"); if w.letzte { Text("letzte gute Fahrt") } else if !e.stand.isEmpty { Text(e.stand) }
            case .tafel(let t):
                Text("\(uhr(t.eins.ab)) \(t.eins.linie)").font(.system(size: 16, weight: .bold)); Text(t.eins.richtung); Text(e.stand.isEmpty ? t.name : e.stand)
            case .karte(let k): Text(k.satz).lineLimit(3)
            case .leer(let l): Text(l.titel).font(.system(size: 14, weight: .bold)).lineLimit(2); Text(l.rat).lineLimit(1)
            }
        }.font(.system(size: 14)).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity, alignment: .leading).dynamicTypeSize(.large)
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
            Text(l.titel).font(.system(size: 16, weight: .bold)); Text(l.rat).font(.system(size: 13)).foregroundStyle(s.leise)
            if !stand.isEmpty { Text(stand).font(.system(size: 13)).foregroundStyle(s.leise) }
        }.minimumScaleFactor(0.7).foregroundStyle(s.tinte).padding(14).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading).dynamicTypeSize(.large).accessibilityElement(children: .combine)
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
