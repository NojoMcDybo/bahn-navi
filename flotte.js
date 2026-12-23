// Alle Züge eines Ausschnitts und wo sie gerade sind. Rechnet nur, kennt weder Karte noch Netz.
import { polylinie, strecke, punktBei, wegAnteil, zugName, kurz } from './kern.js';

const KLASSE = { HIGHSPEED_RAIL: 'fern', LONG_DISTANCE: 'fern', NIGHT_RAIL: 'fern', REGIONAL_FAST_RAIL: 'regio', REGIONAL_RAIL: 'regio', SUBURBAN: 'stadt', SUBWAY: 'stadt', TRAM: 'stadt' };
const WARTET = 3 * 60000; // so lange steht ein Zug vor der ersten Abfahrt und nach der letzten Ankunft sichtbar am Bahnsteig

/** Antwort von map/trips -> Züge mit ihren Teilstrecken von Halt zu Halt. `alt` gibt schon entpackte Strecken weiter. Busse und Flugzeuge fallen heraus. */
export function flotte(antwort, alt = new Map()) {
  const neu = new Map();
  for (const x of antwort) {
    const id = x.trips?.[0]?.tripId, klasse = KLASSE[x.mode]; if (!id || !klasse) continue;
    let z = neu.get(id); if (!z) neu.set(id, (z = { id, klasse, mode: x.mode, voll: zugName(x.trips[0]), name: kurz(zugName(x.trips[0])), linie: x.trips[0].routeShortName ?? '', teile: [] }));
    const schl = `${x.from.stopId}|${x.to.stopId}|${x.polyline.length}`;
    const ab = Date.parse(x.departure); if (z.teile.some((q) => q.ab === ab && q.schl === schl)) continue; // steht bei geteilter Abfrage in beiden Hälften
    z.teile.push({ schl, ab, an: Date.parse(x.arrival), von: x.from, nach: x.to, linie: x.polyline, spaet: Math.round((Date.parse(x.arrival) - Date.parse(x.scheduledArrival ?? x.arrival)) / 60000), live: !!x.realTime, str: alt.get(id)?.teile.find((q) => q.schl === schl)?.str });
  }
  for (const z of neu.values()) z.teile.sort((a, b) => a.ab - b.ab);
  return neu;
}
/** Teilstrecke, auf der der Zug zum Zeitpunkt t fährt oder vor der er wartet. `null`, wenn er nicht unterwegs ist. */
export function teilBei(z, t) {
  const i = z.teile.findIndex((q) => t < q.an);
  if (i < 0) { const q = z.teile.at(-1); return t - q.an < WARTET ? q : null; }
  return i > 0 || z.teile[i].ab - t < WARTET ? z.teile[i] : null;
}
/** Entpacken kostet Zeit, deshalb erst, wenn der Zug wirklich gezeigt wird. */
export const entpacken = (q) => (q.str ??= strecke(polylinie(q.linie)));
export const meterBei = (q, t) => entpacken(q).laenge * (t <= q.ab ? 0 : wegAnteil((t - q.ab) / Math.max(1, q.an - q.ab), (q.an - q.ab) / 1000));
export const ortBei = (q, t) => punktBei(entpacken(q), meterBei(q, t));
/** Fahrtrichtung in Grad, 0 ist Norden, im Uhrzeigersinn. Über 120 m gemessen, damit der Pfeil in Weichen nicht zappelt. */
export function richtung(str, m) {
  const a = punktBei(str, Math.max(0, m - 60)), b = punktBei(str, Math.min(str.laenge, m + 60));
  return (Math.atan2((b.lon - a.lon) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180 / Math.PI + 360) % 360;
}
/** Der Zug als Linie auf dem Gleis, Spitze zuletzt. Kurz nach dem Halt ragt er nicht in die vorige Teilstrecke, dort ist er kürzer gezeichnet. */
export function umriss(q, t, laenge) {
  const m = meterBei(q, t), von = Math.max(0, m - laenge), n = Math.max(1, Math.ceil((m - von) / 40));
  return Array.from({ length: n + 1 }, (_, i) => punktBei(q.str, von + ((m - von) * i) / n));
}
/** Liegt die Teilstrecke grob im Ausschnitt? Geht ohne Entpacken, mit Rand für Bögen. */
export function nahe(q, { west, sued, ost, nord }, rand = 0.15) {
  return Math.max(q.von.lon, q.nach.lon) > west - rand && Math.min(q.von.lon, q.nach.lon) < ost + rand && Math.max(q.von.lat, q.nach.lat) > sued - rand && Math.min(q.von.lat, q.nach.lat) < nord + rand;
}
