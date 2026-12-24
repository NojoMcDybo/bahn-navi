// Was die iPhone-App vom gemeinsamen Rechenkern braucht. Läuft in JavaScriptCore, also ohne Browser und ohne Netz.
import { minuten, ortsname as ohneBahnhof, kurz, UMSTIEG_MIN, zugName, sonnenhoehe } from '../../kern.js';
import { karteAus, stapel, sammeln, summe, zustand, zugDerKarte } from '../../fahrkarte.js';
import { merkzettel, merkeFahrt, naechster, umgebung } from '../../naechster.js';
import { begleitbar, begleitung, meldungen, auffrischen, gefragt } from './begleiten.js';
import { wahl, tafelFrage, nachtFrage, letzteGute, abfahrten, zeitplan, kleineKarte } from './widgets.js';

export { stapel, sammeln, summe, zustand, zugDerKarte, minuten, merkzettel, merkeFahrt, naechster, begleitbar, begleitung, meldungen, auffrischen, gefragt, wahl, tafelFrage, nachtFrage, letzteGute, abfahrten, zeitplan, kleineKarte };

/** Stuttgart heißt in den Daten nur „Hauptbahnhof“, dann bleibt der Name stehen. */
export const ortsname = (n) => ohneBahnhof(n) || n;
/** Hell oder dunkel, dieselbe Regel wie istNacht in teile.js. Die Datei selbst braucht einen Browser, kern.test.js vergleicht beide. */
export const istNacht = (t, ort) => sonnenhoehe(t, ort ?? { lat: 51.2, lon: 10.4 }) < -0.83;

// ---------- Suche ----------
/** Aus dem Standort wird die Haltestelle, an der man einsteigt. So landet nie eine Privatadresse in der Sammlung. */
const startHalt = (it, von) => { const h = it.legs.find((l) => l.tripId)?.from; return von.hier && h ? { name: h.name, lat: h.lat, lon: h.lon, id: h.stopId ?? `${h.lat},${h.lon}` } : von; };
export function verbindungen(antwort, von, nach, jetzt, zahl = 4) {
  const karten = (antwort.itineraries ?? []).map((it) => karteAus(it, startHalt(it, von), nach)).filter(Boolean).map((k) => ({ ...k, stand: jetzt })).sort((a, b) => a.ab - b.ab || a.an - b.an).slice(0, zahl);
  // Gedruckt wird die früheste Ankunft, bei Gleichstand die spätere Abfahrt
  const beste = karten.reduce((b, k, i) => (k.an < karten[b].an || (k.an === karten[b].an && k.ab > karten[b].ab) ? i : b), 0);
  return { karten, beste, weiter: antwort.nextPageCursor || null, zuFuss: !karten.length && !!antwort.direct?.length };
}
export function treffer(orte) {
  const gesehen = new Set();
  return orte.map((o) => ({ ort: { name: o.name, lat: o.lat, lon: o.lon, id: o.type === 'STOP' ? o.id : `${o.lat},${o.lon}` }, neben: (o.areas ?? []).find((a) => a.default)?.name ?? '' }))
    .filter((x) => !gesehen.has(x.ort.name + x.neben) && gesehen.add(x.ort.name + x.neben)).slice(0, 12);
}
/** Ohne eigene Fahrt zeigt die Startseite den ICE mit dem längsten Abschnitt, der gerade wirklich unterwegs ist. */
export function laufend(zuege, jetzt) {
  const x = zuege.filter((x) => x.mode === 'HIGHSPEED_RAIL' && x.trips[0]?.tripId && /^ICE/.test(zugName(x.trips[0])) && new Date(x.departure) <= jetzt).sort((a, b) => minuten(b.arrival, b.departure) - minuten(a.arrival, a.departure))[0];
  if (!x) return null;
  const voll = zugName(x.trips[0]);
  return { tripId: x.trips[0].tripId, voll, name: kurz(voll), mode: x.mode, linie: x.trips[0].routeShortName ?? '', betreiber: '', ort: { lat: x.from.lat, lon: x.from.lon }, naechster: ortsname(x.to.name) };
}

// ---------- Dein nächster Zug, Ablauf wie zugWaehlen in start.js ----------
/** Antwort auf die Suche nach der gewohnten Strecke -> { zug, karte }: am liebsten der gewohnte Zug, sonst die nächste Abfahrt. */
export function gewohnt(antwort, { von, nach, zug }, jetzt) {
  const alle = verbindungen(antwort, von, nach, jetzt).karten.map((karte) => ({ zug: zugDerKarte(karte, jetzt), karte })).filter((x) => x.zug?.ab > jetzt);
  return alle.find((x) => x.zug.name === zug?.name) ?? alle[0] ?? null;
}
export const inDerNaehe = (antwort, jetzt) => umgebung(antwort.stopTimes ?? [], jetzt);

// ---------- Fahrkarte ----------
/** Zeilen des Wegs in der Reihenfolge, in der sie auf der Karte stehen. */
export function weg(k) {
  const f = k.abschnitte.filter((a) => a.art === 'fahrt'), aus = []; let vor = null, fuss = 0;
  const wechsel = (text, knapp = false) => aus.push({ art: 'wechsel', text, knapp });
  for (const a of k.abschnitte) {
    if (a.art === 'fuss') { fuss += a.min; continue; }
    if (vor) { const um = minuten(a.ab, vor.an); wechsel(um < 0 ? 'Anschluss verpasst' : `${um} min umsteigen${um < UMSTIEG_MIN ? ', knapp' : ''}`, um < UMSTIEG_MIN); } else if (fuss) wechsel(`${fuss} min zu Fuß zum Start`);
    aus.push({ art: 'halt', zeit: a.ab, spaet: a.spaetAb, text: ortsname(a.von), gleis: a.gleisAb });
    aus.push({ art: 'zug', text: `${a.name}${a.richtung ? ` nach ${a.richtung}` : ''}${a.halte ? `, ${a.halte} ${a.halte === 1 ? 'Halt' : 'Halte'} dazwischen` : ''}` });
    aus.push({ art: 'halt', zeit: a.an, spaet: a.spaetAn, text: ortsname(a.nach), gleis: a.gleisAn });
    vor = a; fuss = 0;
  }
  if (fuss) wechsel(`${fuss} min zu Fuß zum Ziel`);
  return { zeilen: aus, echtzeit: f.every((a) => a.live) ? 'mit Echtzeit' : f.some((a) => a.live) ? 'teils Fahrplan' : 'nur Fahrplan' };
}
