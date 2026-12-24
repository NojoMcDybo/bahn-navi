// Alle Züge eines Ausschnitts und wo sie gerade sind. Rechnet nur, kennt weder Karte noch Netz.
import { polylinie, strecke, punktBei, wegAnteil, zugName, kurz } from './kern.js';

const KLASSE = { HIGHSPEED_RAIL: 'fern', LONG_DISTANCE: 'fern', NIGHT_RAIL: 'fern', REGIONAL_FAST_RAIL: 'regio', REGIONAL_RAIL: 'regio', SUBURBAN: 'stadt', SUBWAY: 'stadt', TRAM: 'stadt' };
const WARTET = 3 * 60000; // so lange steht ein Zug vor der ersten Abfahrt und nach der letzten Ankunft sichtbar am Bahnsteig

/** Antwort von map/trips -> Züge mit ihren Teilstrecken von Halt zu Halt. `alt` gibt schon entpackte Strecken weiter, `stellen` ist die Genauigkeit der Linien aus der Abfrage. Busse und Flugzeuge fallen heraus. */
export function flotte(antwort, alt = new Map(), stellen = 5) {
  const neu = new Map();
  for (const x of antwort) {
    const id = x.trips?.[0]?.tripId, klasse = KLASSE[x.mode]; if (!id || !klasse) continue;
    let z = neu.get(id); if (!z) neu.set(id, (z = { id, klasse, mode: x.mode, voll: zugName(x.trips[0]), name: kurz(zugName(x.trips[0])), linie: x.trips[0].routeShortName ?? '', teile: [] }));
    const schl = `${x.from.stopId}|${x.to.stopId}|${x.polyline.length}|${stellen}`;
    const ab = Date.parse(x.departure); if (z.teile.some((q) => q.ab === ab && q.schl === schl)) continue; // steht bei geteilter Abfrage in beiden Hälften
    z.teile.push({ schl, ab, an: Date.parse(x.arrival), von: x.from, nach: x.to, linie: x.polyline, stellen, spaet: Math.round((Date.parse(x.arrival) - Date.parse(x.scheduledArrival ?? x.arrival)) / 60000), live: !!x.realTime, str: alt.get(id)?.teile.find((q) => q.schl === schl)?.str });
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
export const entpacken = (q) => (q.str ??= strecke(polylinie(q.linie, q.stellen)));
export const meterBei = (q, t) => entpacken(q).laenge * (t <= q.ab ? 0 : wegAnteil((t - q.ab) / Math.max(1, q.an - q.ab), (q.an - q.ab) / 1000));
export const ortBei = (q, t) => punktBei(entpacken(q), meterBei(q, t));
/** Fahrtrichtung in Grad, 0 ist Norden, im Uhrzeigersinn. Über 120 m gemessen, damit der Pfeil in Weichen nicht zappelt, bei groben Linien über mehr. */
export function richtung(str, m, halb = 60) {
  const a = punktBei(str, Math.max(0, m - halb)), b = punktBei(str, Math.min(str.laenge, m + halb));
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

/** Namensschilder auf dem Bildschirm: Nur Züge, deren eigene Schilder sich überdecken würden, teilen sich eines. `zuege` nach Wichtigkeit sortiert: [{ id, k, n, x, y }], x/y ist der Zug.
 *  Verglichen wird immer mit dem wichtigsten Zug der Gruppe, sonst reißen Ketten die Schilder von ihren Zügen weg. Stößt ein fertiges Schild an ein anderes, rückt es unter den Zug, geht auch das nicht, ist es `weg`.
 *  `breite(teile, mehr)` misst ein Schild, `vorher` (id -> Gruppe) gibt `luft` Punkte Spielraum, sonst flackert es an der Grenze. Zurück kommt je Gruppe die Mitte x und die Oberkante u. */
export function schilder(zuege, breite, vorher = new Map(), { hoch = 20, ab = 10, luft = 4, namen = 3 } = {}) {
  const gruppen = [], fest = [], stossen = (ax, ay, ab_, bx, by, bb, r) => Math.abs(ax - bx) < (ab_ + bb) / 2 + r && Math.abs(ay - by) < hoch + r;
  for (const z of zuege) {
    const b = breite([z], 0), alt = vorher.get(z.id);
    const g = gruppen.find(({ alle: [h], b0 }) => stossen(h.x, h.y, b0, z.x, z.y, b, alt && alt === vorher.get(h.id) ? luft : 0));
    if (g) g.alle.push(z); else gruppen.push({ alle: [z], b0: b });
  }
  for (const g of gruppen) {
    const teile = g.alle.filter((z, i) => g.alle.findIndex((q) => q.k === z.k && q.n === z.n) === i).map(({ k, n }) => ({ k, n })), ys = g.alle.map((z) => z.y), alt = vorher.get(g.alle[0].id);
    g.teile = teile.slice(0, namen); g.mehr = teile.length - g.teile.length; g.b = breite(g.teile, g.mehr); g.x = g.alle.reduce((s, z) => s + z.x, 0) / g.alle.length;
    const oben = Math.min(...ys) - ab - hoch, unten = Math.max(...ys) + ab, frei = (u, r) => !fest.some((f) => stossen(f.x, f.u, f.b, g.x, u, g.b, r));
    const u = frei(oben, alt?.unten || alt?.weg ? luft : 0) ? oben : frei(unten, alt?.weg ? luft : 0) ? unten : undefined; // zurück nach oben erst mit Spielraum
    g.weg = u === undefined; g.u = u ?? oben; g.unten = g.u === unten;
    if (!g.weg) fest.push(g);
  }
  return gruppen;
}

/** Welche Züge zu einer Eingabe wie „RE3“, „re 3, S9“ oder „26“ passen, als Menge von ids. `null` ohne Eingabe. Gibt es den Namen genau so, zählt nur er, sonst alles, was so beginnt. */
export function finden(text, zuege) {
  const norm = (s) => s.toLowerCase().replace(/[^\p{L}\d]/gu, ''), worte = text.split(/[,/;+]|\sund\s/i).map(norm).filter(Boolean); if (!worte.length) return null;
  const namen = zuege.map((z) => [z.id, z.name.split(/[()]/).map(norm).filter(Boolean).flatMap((n) => [n, n.replace(/^\p{L}+/u, '')]).filter(Boolean)]); // „ICE 26“ hört auch auf „26“
  return new Set(worte.flatMap((w) => { const genau = namen.filter(([, n]) => n.includes(w)); return (genau.length ? genau : namen.filter(([, n]) => n.some((x) => x.startsWith(w)))).map(([id]) => id); }));
}
