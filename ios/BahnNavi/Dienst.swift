import CoreLocation
import Foundation

/// Fahrplan und Echtzeit von Transitous.
// shortcut: direkt gegen Transitous (nur offene, nicht kommerzielle Projekte, gedrosselt); vor echtem Betrieb eigenes MOTIS und eine Kontaktangabe im User-Agent
enum Dienst {
    struct Fehler: LocalizedError { let text: String; var errorDescription: String? { text } }

    static let nahverkehr = "REGIONAL_FAST_RAIL,REGIONAL_RAIL,SUBURBAN,SUBWAY,TRAM,BUS,FERRY"
    /// Was auf der Abfahrtstafel steht
    static let zuege = "HIGHSPEED_RAIL,LONG_DISTANCE,REGIONAL_FAST_RAIL,REGIONAL_RAIL,SUBURBAN"

    static func hole(_ pfad: String, _ parameter: [String: String]) async throws -> String {
        #if DEBUG
        if Beispiel.ohneNetz { throw Fehler(text: "Keine Verbindung zum Internet.") }
        #endif
        if let b = Beispiel.antwort(pfad, mehr: parameter["pageCursor"] != nil) { return b }
        var k = URLComponents(string: "https://api.transitous.org/api/\(pfad)")!
        k.queryItems = parameter.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        k.percentEncodedQuery = k.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        var anfrage = URLRequest(url: k.url!, timeoutInterval: 15)
        anfrage.setValue("BahnNavi/0.1 (iPhone)", forHTTPHeaderField: "User-Agent")
        for versuch in 0... {
            let ergebnis: (Data, URLResponse)
            do { ergebnis = try await URLSession.shared.data(for: anfrage) } catch let f as URLError where f.code != .cancelled {
                throw Fehler(text: f.code == .timedOut ? "Der Fahrplandienst antwortet nicht." : "Keine Verbindung zum Internet.")
            }
            let code = (ergebnis.1 as? HTTPURLResponse)?.statusCode ?? 0
            if code == 200 { return String(decoding: ergebnis.0, as: UTF8.self) }
            if code != 429 || versuch == 2 { throw Fehler(text: code == 429 ? "Der Fahrplandienst drosselt gerade. Versuch es gleich noch einmal." : "Der Fahrplandienst meldet Fehler \(code).") }
            try await Task.sleep(for: .seconds(1.5 * Double(1 << versuch)))
        }
        throw Fehler(text: "Der Fahrplandienst antwortet nicht.")
    }

    /// Schon erlaubt, noch nicht gefragt oder verboten. Fragt nicht nach.
    static var standortRecht: CLAuthorizationStatus { CLLocationManager().authorizationStatus }
    static func standort() async throws -> Ort {
        let sitzung = CLServiceSession(authorization: .whenInUse)
        defer { sitzung.invalidate() }
        for try await u in CLLocationUpdate.liveUpdates() {
            if u.authorizationDenied || u.authorizationDeniedGlobally { throw Fehler(text: "Der Standort ist für Bahn-Navi aus. Du kannst ihn in den Einstellungen erlauben.") }
            if let c = u.location?.coordinate { return Ort(name: "Mein Standort", lat: c.latitude, lon: c.longitude, id: "\(c.latitude),\(c.longitude)", hier: true) }
        }
        throw Fehler(text: "Der Standort ist gerade nicht verfügbar.")
    }
}

/// Feste Antworten für Bilder und Tests (Startwert -beispiel), damit sie nicht vom Netz abhängen. In der fertigen App immer aus.
enum Beispiel {
    #if DEBUG
    static let an = ProcessInfo.processInfo.arguments.contains("-beispiel")
    /// Startwert „-licht tag“ oder „-licht nacht“ für Bilder, wie ?licht= im Web
    static let licht = UserDefaults.standard.string(forKey: "licht")
    /// Startwert „-strecke“: echte Suche von Hamm nach Köln, für den Test des Zugwechsels
    static let strecke = ProcessInfo.processInfo.arguments.contains("-strecke")
    /// Startwert „-ohnenetz“: Der Fahrplandienst ist nicht zu erreichen, gewohnt ist die S9 von Bottrop nach Essen
    static let ohneNetz = ProcessInfo.processInfo.arguments.contains("-ohnenetz")
    /// Startwert „-frisch“ wie beim allerersten Öffnen. Was sich die App in einem Test merkt, stört so keinen anderen.
    static let frisch = an || strecke || ohneNetz || ProcessInfo.processInfo.arguments.contains("-frisch")
    #else
    static let an = false
    static let licht: String? = nil
    static let frisch = false
    #endif
    static let s9 = Merkzettel(t: jetzt - 86_400_000, w: 1, von: Ort(name: "Bottrop Hbf", lat: 51.5096, lon: 6.9369, id: "51.5096,6.9369"), nach: Ort(name: "Essen Hbf", lat: 51.4514, lon: 7.0147, id: "51.4514,7.0147"), zug: Abschnitt(name: "S9", voll: "S9", mode: "SUBURBAN", linie: "S9", richtung: "Hagen", ort: Punkt(lat: 51.5096, lon: 6.9369)))
    static let hamm = Ort(name: "Hamm (Westf) Hbf", lat: 51.678, lon: 7.808, id: "hamm"), koeln = Ort(name: "Köln Hbf", lat: 50.943, lon: 6.958, id: "koeln")
    static func antwort(_ pfad: String, mehr: Bool = false) -> String? {
        guard an else { return nil }
        func z(_ m: Double) -> String { Date.now.addingTimeInterval(m * 60).formatted(.iso8601) }
        func halt(_ n: String, _ g: String) -> String { #"{"name":"\#(n)","track":"\#(g)","lat":51.6,"lon":7.8,"stopId":"x"}"# }
        func fahrt(_ id: String, _ mode: String, _ a: Double, _ b: Double, _ von: String, _ nach: String, _ spaet: Double) -> String {
            #"{"tripId":"\#(id)","displayName":"\#(id)","routeShortName":"35","mode":"\#(mode)","headsign":"\#(nach)","startTime":"\#(z(a))","endTime":"\#(z(b))","scheduledStartTime":"\#(z(a - spaet))","scheduledEndTime":"\#(z(b))","realTime":true,"from":\#(halt(von, "10")),"to":\#(halt(nach, "7")),"intermediateStops":[{"arrival":"\#(z(a + (b - a) * 0.4))"},{"arrival":"\#(z(a + (b - a) * 0.7))"}]}"#
        }
        func reise(_ a: Double, _ b: Double, _ l: String...) -> String { #"{"startTime":"\#(z(a))","endTime":"\#(z(b))","legs":[\#(l.joined(separator: ","))]}"# }
        switch pfad {
        case "v6/plan":
            let direkt = reise(12, 100, fahrt("IC 2442", "LONG_DISTANCE", 12, 100, hamm.name, koeln.name, 7))
            let um = reise(20, 118, fahrt("RE7", "REGIONAL_RAIL", 20, 58, hamm.name, "Hagen Hbf", 0), fahrt("RE4", "REGIONAL_RAIL", 61, 118, "Hagen Hbf", koeln.name, 0))
            func weitere(_ t: Double...) -> String { t.map { a in reise(a, a + 88, fahrt("IC \(2500 + Int(a))", "LONG_DISTANCE", a, a + 88, hamm.name, koeln.name, 0)) }.joined(separator: ",") }
            return mehr ? #"{"itineraries":[\#(weitere(102, 132, 162, 192))]}"# : #"{"itineraries":[\#(direkt),\#(um),\#(weitere(42, 72))],"nextPageCursor":"mehr"}"#
        case "v6/stoptimes":
            func ab(_ l: String, _ m: Double) -> String { #"{"tripId":"\#(l) \#(Int(m))","displayName":"\#(l)","routeShortName":"\#(l)","mode":"\#(l.hasPrefix("S") ? "SUBURBAN" : "REGIONAL_RAIL")","headsign":"Hagen Hbf","realTime":true,"place":{"name":"Bottrop Hbf","lat":51.51,"lon":6.94,"departure":"\#(z(m))","scheduledDeparture":"\#(z(m))","track":"1"}}"# }
            return #"{"stopTimes":[\#([ab("RE14", 6), ab("S9", 11), ab("S9", 31), ab("RE14", 36)].joined(separator: ","))]}"#
        case "v6/map/trips":
            return #"[{"mode":"HIGHSPEED_RAIL","departure":"\#(z(-20))","arrival":"\#(z(40))","from":\#(halt("Hannover Hbf", "1")),"to":\#(halt("Berlin-Spandau", "2")),"trips":[{"tripId":"ICE 241","displayName":"ICE 241","routeShortName":"10"}]}]"#
        default:
            return #"[{"type":"STOP","id":"koeln","name":"Köln Hbf","lat":50.943,"lon":6.958,"areas":[{"name":"Köln","default":true}]}]"#
        }
    }
}
