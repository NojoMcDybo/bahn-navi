// Fahrkarten: aus einer Verbindung eine Karte machen, sammeln, gruppieren. Ohne Browser prüfbar.
import { kurz, minuten, ortsname, polylinie, strecke, zugName } from './kern.js';

const ms = (t) => new Date(t).getTime();
export const SCHIENE = ['HIGHSPEED_RAIL', 'LONG_DISTANCE', 'NIGHT_RAIL', 'REGIONAL_FAST_RAIL', 'REGIONAL_RAIL', 'SUBURBAN', 'SUBWAY', 'TRAM'];
export const VERHAELTNIS = Math.SQRT2; // DIN 476: Halbiert man das Blatt, bleibt das Seitenverhältnis gleich

const laenge = (l) => { try { return l.legGeometry?.points ? strecke(polylinie(l.legGeometry.points, l.legGeometry.precision)).laenge : 0; } catch { return 0; } };

/** Verbindung der Suche -> Fahrkarte. `null`, wenn sie ausfällt oder ganz ohne Fahrzeug auskommt. */
export function karteAus(it, von, nach) {
  if (it.legs.some((l) => l.cancelled)) return null;
  const fahrten = it.legs.filter((l) => l.tripId);
  if (!fahrten.length) return null;
  const abschnitte = it.legs.filter((l) => l.tripId || minuten(l.endTime, l.startTime) > 0).map((l) => (l.tripId ? {
    art: 'fahrt', name: kurz(zugName(l)), voll: zugName(l), tripId: l.tripId, mode: l.mode, linie: l.routeShortName ?? '', betreiber: l.agencyName ?? '', richtung: ortsname(l.headsign || l.tripTo?.name || l.to.name),
    von: l.from.name, nach: l.to.name, ort: { lat: l.from.lat, lon: l.from.lon }, ab: ms(l.startTime), an: ms(l.endTime), spaetAb: minuten(l.startTime, l.scheduledStartTime ?? l.startTime), spaetAn: minuten(l.endTime, l.scheduledEndTime ?? l.endTime),
    gleisAb: gleis(l.from.track), gleisAn: gleis(l.to.track), halte: (l.intermediateStops ?? []).length, live: !!l.realTime,
  } : { art: 'fuss', min: minuten(l.endTime, l.startTime) }));
  const ab = ms(it.startTime), an = ms(it.endTime);
  return {
    id: [...fahrten.map((l) => l.tripId), von.name, nach.name].join('|'), von, nach, ab, an, stand: null,
    spaetAb: abschnitte.find((a) => a.art === 'fahrt').spaetAb, spaetAn: abschnitte.findLast((a) => a.art === 'fahrt').spaetAn,
    umstiege: fahrten.length - 1, km: Math.round(fahrten.reduce((s, l) => s + laenge(l), 0) / 1000), abschnitte, striche: striche(fahrten, ab, an),
  };
}
const gleis = (g) => (g ? String(g).replace(/^(Gleis|Gl\.?|Bstg\.?|Steig)\s*/i, '').trim() : '');

/** Strichcode der Fahrt: jeder Halt ein Strich an seiner Uhrzeit, Ein-, Um- und Aussteigen dick. Werte: [Lage 0 bis 1, dick]. */
export function striche(fahrten, ab, an) {
  const lage = (t) => Math.round(Math.min(1, Math.max(0, (ms(t) - ab) / Math.max(an - ab, 1))) * 1000) / 1000;
  return fahrten.flatMap((l) => [[lage(l.startTime), 1], ...(l.intermediateStops ?? []).filter((h) => !h.cancelled).map((h) => [lage(h.arrival), 0]), [lage(l.endTime), 1]]);
}

export const zustand = (k, jetzt) => (jetzt < k.ab ? 'geplant' : jetzt < k.an ? 'unterwegs' : 'gefahren');
const schluessel = (k) => `${ortsname(k.von.name)}|${ortsname(k.nach.name)}`;

/** Gleiche Strecken zu einem Stapel, der zuletzt benutzte zuerst. */
export function stapel(sammlung) {
  const aus = new Map();
  for (const k of [...sammlung].sort((a, b) => b.ab - a.ab)) { const s = aus.get(schluessel(k)); if (s) s.zahl++; else aus.set(schluessel(k), { karte: k, zahl: 1 }); }
  return [...aus.values()];
}
export const sammeln = (sammlung, k) => (sammlung.some((x) => x.id === k.id) ? sammlung.map((x) => (x.id === k.id ? k : x)) : [...sammlung, k]);
/** Gezählt wird nur, was schon vorbei ist. */
export function summe(sammlung, jetzt) {
  const g = sammlung.filter((k) => zustand(k, jetzt) === 'gefahren');
  return { fahrten: g.length, km: g.reduce((s, k) => s + k.km, 0), min: g.reduce((s, k) => s + minuten(k.an, k.ab), 0) };
}
/** Der Zug für die Zeichnung und die 3D-Ansicht: der, in dem man gerade sitzt, sonst der nächste auf Schienen. */
export function zugDerKarte(k, jetzt) {
  const f = k.abschnitte.filter((a) => a.art === 'fahrt' && SCHIENE.includes(a.mode));
  return f.find((a) => jetzt < a.an) ?? f.at(-1) ?? null;
}
