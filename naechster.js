// Welchen Zug nimmt man als Nächstes? Gerechnet wird nur aus dem, was auf dem Gerät liegt: gesammelte und gedruckte Fahrten und der Standort.
import { kurz, ortsname, zugName } from './kern.js';
import { SCHIENE } from './fahrkarte.js';

const STUNDE = 3600000, TAG = 24 * STUNDE, HALB = 45 * TAG; // nach HALB zählt eine Fahrt nur noch halb
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111.2, (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180));
const strecke = (von, nach) => `${ortsname(von.name) || von.name}|${ortsname(nach.name) || nach.name}`, wochenende = (t) => [0, 6].includes(new Date(t).getDay());

/** Fahrkarte -> was man sich davon merkt: der Bahnhof, an dem der erste Zug abfährt, das Ziel und der Zug. Die Startadresse bleibt draußen. */
export function merkzettel(k, gewicht = 1) {
  const f = k.abschnitte.find((a) => a.art === 'fahrt' && SCHIENE.includes(a.mode)); if (!f?.ort || !(k.nach?.lat)) return null;
  const { name, voll, mode, linie, betreiber, richtung, ort } = f;
  return { t: f.ab, w: gewicht, von: { name: f.von, ...ort, id: `${ort.lat},${ort.lon}` }, nach: { name: k.nach.name, lat: k.nach.lat, lon: k.nach.lon, id: k.nach.id }, zug: { name, voll, mode, linie, betreiber, richtung, ort } };
}
/** Je Strecke und Tag ein Eintrag: Wer am Rad durch zehn Abfahrten blättert, ist nicht zehnmal gefahren. */
export const merkeFahrt = (verlauf, e) => (e ? [...verlauf.filter((x) => strecke(x.von, x.nach) !== strecke(e.von, e.nach) || new Date(x.t).toDateString() !== new Date(e.t).toDateString()), e].slice(-200) : verlauf);

/** Strecken nach Wahrscheinlichkeit: wie oft und wie kürzlich gefahren, ähnliche Uhrzeit, Werktag oder Wochenende, Nähe zum Bahnhof. Am Ziel zählt auch der Rückweg. */
export function strecken(eintraege, { jetzt, ort }) {
  const aus = new Map();
  const dazu = (von, nach, zug, wert, t) => {
    if (ort) { const d = km(ort, von); if (d > 10) return; wert *= d < 1.5 ? 1 : Math.exp((1.5 - d) / 3); }
    const s = strecke(von, nach), x = aus.get(s) ?? aus.set(s, { von, nach, zug: null, wert: 0, t: 0 }).get(s); x.wert += wert; if (t >= x.t) Object.assign(x, { t, von, nach, zug: zug ?? x.zug });
  };
  for (const e of eintraege) {
    const a = new Date(jetzt), b = new Date(e.t), h = Math.abs(a.getHours() * 60 + a.getMinutes() - b.getHours() * 60 - b.getMinutes()) / 60, uhr = Math.exp(-((Math.min(h, 24 - h) / 1.5) ** 2));
    const wert = e.w * 0.5 ** (Math.max(0, jetzt - e.t) / HALB) * (wochenende(jetzt) === wochenende(e.t) ? 1 : 0.5);
    dazu(e.von, e.nach, e.zug, wert * (0.3 + 0.7 * uhr), e.t); if (ort) dazu(e.nach, e.von, null, wert * 0.4, 0);
  }
  return [...aus.values()].sort((a, b) => b.wert - a.wert);
}
/** Was oben steht: `karte` eine gespeicherte Fahrt, `strecke` eine gewohnte, `ort` nur der Standort, sonst nichts davon. */
export function naechster({ sammlung, verlauf, ort, jetzt }) {
  const offen = sammlung.filter((k) => k.an > jetzt).sort((a, b) => a.ab - b.ab)[0]; if (offen && offen.ab - jetzt < 3 * STUNDE) return { karte: offen };
  const alle = [...verlauf, ...sammlung.map((k) => merkzettel(k, k.ab <= jetzt ? 3 : 1))].filter(Boolean), [beste] = strecken(alle, { jetzt, ort });
  if (offen && !(ort && beste?.wert >= 1)) return { karte: offen }; // eine Fahrt von morgen weicht nur einer echten Gewohnheit am jetzigen Ort
  return beste ? { strecke: beste } : ort ? { ort } : {};
}
/** Ohne eigene Fahrten in der Nähe: die Linie, die hier am häufigsten fährt, und davon die nächste Abfahrt. Liegen zwei fast gleichauf, geht die S-Bahn vor, sie ist eher der tägliche Weg. */
export function umgebung(abfahrten, jetzt) {
  const da = abfahrten.filter((x) => x.tripId && !x.cancelled && !x.place.cancelled && SCHIENE.includes(x.mode) && new Date(x.place.departure) > jetzt + 60000), linie = (x) => kurz(zugName(x)), zahl = {};
  for (const x of da) zahl[linie(x)] = (zahl[linie(x)] ?? 0) + (x.mode === 'SUBURBAN' ? 1.25 : 1);
  const x = da.sort((a, b) => zahl[linie(b)] - zahl[linie(a)] || new Date(a.place.departure) - new Date(b.place.departure))[0]; if (!x) return null;
  const p = x.place, ab = new Date(p.departure).getTime();
  return { tripId: x.tripId, voll: zugName(x), name: linie(x), mode: x.mode, linie: x.routeShortName ?? '', betreiber: x.agencyName ?? '', richtung: ortsname(x.headsign) || x.headsign, von: p.name, ort: { lat: p.lat, lon: p.lon }, ab, spaetAb: Math.round((ab - new Date(p.scheduledDeparture ?? p.departure)) / 60000), gleisAb: p.track ?? '', live: !!x.realTime };
}
