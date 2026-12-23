// Was die iPhone-App vom gemeinsamen Rechenkern braucht. Läuft in JavaScriptCore, also ohne Browser und ohne Netz.
import { minuten, ortsname, kurz, UMSTIEG_MIN, zugName, sonnenhoehe } from '../../kern.js';
import { karteAus, stapel, sammeln, summe, zustand, zugDerKarte } from '../../fahrkarte.js';
import { zugart, lackierung } from '../../zugarten.js';
import { EBENEN, zugZeichnen } from '../../zeichnung.js';

export { ortsname, stapel, sammeln, summe, zustand, zugDerKarte, minuten };

/** Hell oder dunkel, dieselbe Regel wie istNacht in teile.js. Die Datei selbst braucht einen Browser, kern.test.js vergleicht beide. */
export const istNacht = (t, ort) => sonnenhoehe(t, ort ?? { lat: 51.2, lon: 10.4 }) < -0.83;

// ---------- Suche ----------
/** Aus dem Standort wird die Haltestelle, an der man einsteigt. So landet nie eine Privatadresse in der Sammlung. */
const startHalt = (it, von) => { const h = it.legs.find((l) => l.tripId)?.from; return von.hier && h ? { name: h.name, lat: h.lat, lon: h.lon, id: h.stopId ?? `${h.lat},${h.lon}` } : von; };
export function verbindungen(antwort, von, nach, jetzt) {
  const karten = (antwort.itineraries ?? []).map((it) => karteAus(it, startHalt(it, von), nach)).filter(Boolean).map((k) => ({ ...k, stand: jetzt })).sort((a, b) => a.ab - b.ab || a.an - b.an).slice(0, 4);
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

// ---------- Fahrkarte ----------
/** Zeilen des Wegs in der Reihenfolge, in der sie auf der Karte stehen. */
export function weg(k) {
  const f = k.abschnitte.filter((a) => a.art === 'fahrt'), aus = []; let vor = null, fuss = 0;
  const wechsel = (text, knapp = false) => aus.push({ art: 'wechsel', text, knapp });
  for (const a of k.abschnitte) {
    if (a.art === 'fuss') { fuss += a.min; continue; }
    if (vor) { const um = minuten(a.ab, vor.an); wechsel(um < 0 ? 'Anschluss verpasst' : `${um} min umsteigen${um < UMSTIEG_MIN ? ', knapp' : ''}`, um < UMSTIEG_MIN); } else if (fuss) wechsel(`${fuss} min zu Fuß zum Start`);
    aus.push({ art: 'halt', zeit: a.ab, spaet: a.spaetAb, text: ortsname(a.von), gleis: a.gleisAb });
    aus.push({ art: 'zug', text: `${a.name} nach ${a.richtung}${a.halte ? `, ${a.halte} ${a.halte === 1 ? 'Halt' : 'Halte'} dazwischen` : ''}` });
    aus.push({ art: 'halt', zeit: a.an, spaet: a.spaetAn, text: ortsname(a.nach), gleis: a.gleisAn });
    vor = a; fuss = 0;
  }
  if (fuss) wechsel(`${fuss} min zu Fuß zum Ziel`);
  return { zeilen: aus, echtzeit: f.every((a) => a.live) ? 'mit Echtzeit' : f.some((a) => a.live) ? 'teils Fahrplan' : 'nur Fahrplan' };
}

// ---------- Zeichnung: SVG-Texte in einfache Formen für SwiftUI auflösen ----------
const KREIS = 0.5522847498;
/** Pfadtext in absolute Befehle M, L, Q, C, Z. Kann nur, was zeichnung.js benutzt (M L H V Q Z, groß und klein). */
function pfad(d) {
  const o = [], p = []; let x = 0, y = 0, sx = 0, sy = 0, b = '';
  const t = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [], zahl = (s) => { const n = Number(s); if (s === undefined || Number.isNaN(n)) throw new Error(`Pfad: ${d.slice(0, 60)}`); return n; };
  for (let i = 0; i < t.length;) {
    if (/[a-zA-Z]/.test(t[i])) b = t[i++];
    const g = b.toUpperCase(), rel = b !== g, rx = rel ? x : 0, ry = rel ? y : 0;
    if (g === 'Z') { o.push('Z'); x = sx; y = sy; continue; }
    if (g === 'H') x = rx + zahl(t[i++]); else if (g === 'V') y = ry + zahl(t[i++]);
    else if (g === 'Q') { p.push(rx + zahl(t[i++]), ry + zahl(t[i++])); x = rx + zahl(t[i++]); y = ry + zahl(t[i++]); }
    else if (g === 'M' || g === 'L') { x = rx + zahl(t[i++]); y = ry + zahl(t[i++]); }
    else throw new Error(`Pfadbefehl ${b}`);
    p.push(x, y); o.push(g === 'M' || g === 'Q' ? g : 'L');
    if (g === 'M') { sx = x; sy = y; b = rel ? 'l' : 'L'; }
  }
  return { o: o.join(''), p };
}
function ellipse(x, y, a, b) {
  const u = a * KREIS, v = b * KREIS;
  return { o: 'MCCCCZ', p: [x + a, y, x + a, y + v, x + u, y + b, x, y + b, x - u, y + b, x - a, y + v, x - a, y, x - a, y - v, x - u, y - b, x, y - b, x + u, y - b, x + a, y - v, x + a, y] };
}
function kasten(x, y, b, h, r) {
  if (!r) return { o: 'MLLLZ', p: [x, y, x + b, y, x + b, y + h, x, y + h] };
  const q = Math.min(r, b / 2, h / 2);
  return { o: 'MLQLQLQLQZ', p: [x + q, y, x + b - q, y, x + b, y, x + b, y + q, x + b, y + h - q, x + b, y + h, x + b - q, y + h, x + q, y + h, x, y + h, x, y + h - q, x, y + q, x, y, x + q, y] };
}
/** SVG -> Gruppen [{ schnitt, achse, teile: [{ k, o, p, t }] }]. `achse`: Mittelpunkt eines Windrads, dessen Teile sich darum drehen. */
export function flach(svg) {
  const gruppen = [], stapel = [{ m: [1, 0, 0, 1, 0, 0], schnitt: null, achse: null }], schnitte = {}; let inSchnitt = null;
  const mal = ([a, b, c, d, e, f], [g, h, i, j, k, l]) => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
  const wandel = (s) => { if (!s) return [1, 0, 0, 1, 0, 0]; const [, art, w] = s.match(/^(\w+)\(([^)]*)\)$/), n = w.split(/[ ,]+/).map(Number); if (art === 'translate') return [1, 0, 0, 1, n[0], n[1] ?? 0]; if (art !== 'rotate') throw new Error(`Wandlung ${art}`); const r = (n[0] * Math.PI) / 180; return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]; };
  const punkte = ({ o, p }, [a, b, c, d, e, f]) => { const q = []; for (let i = 0; i < p.length; i += 2) q.push(Math.round((a * p[i] + c * p[i + 1] + e) * 100) / 100, Math.round((b * p[i] + d * p[i + 1] + f) * 100) / 100); return { o, p: q }; };
  for (const [, zu, name, attr, leer, text] of svg.matchAll(/<(\/?)([\w]+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>([^<]*)/g)) {
    if (name === 'svg') continue;
    if (name === 'clipPath') { inSchnitt = zu ? null : attr.match(/id="([^"]+)"/)[1]; continue; }
    if (zu) { if (name === 'g') stapel.pop(); continue; }
    const a = Object.fromEntries([...attr.matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]])), z = (k) => Number(a[k] ?? 0), oben = stapel.at(-1), m = mal(oben.m, wandel(a.transform));
    if (name === 'g') { const dreht = a.class === 'rotor', s = a['clip-path']?.match(/#([^)]+)/)[1]; stapel.push({ m: dreht ? [1, 0, 0, 1, 0, 0] : m, schnitt: s ? schnitte[s] : oben.schnitt, achse: dreht ? [m[4], m[5]] : oben.achse }); if (leer) stapel.pop(); continue; }
    const f = name === 'path' ? pfad(a.d) : name === 'rect' ? kasten(z('x'), z('y'), z('width'), z('height'), z('rx')) : name === 'circle' ? ellipse(z('cx'), z('cy'), z('r'), z('r')) : name === 'ellipse' ? ellipse(z('cx'), z('cy'), z('rx'), z('ry'))
      : name === 'polygon' ? { o: '', p: a.points.split(/[ ,]+/).map(Number) } : name === 'text' ? { o: 'M', p: [z('x'), z('y')] } : null;
    if (!f) throw new Error(`Form ${name}`);
    if (name === 'polygon') f.o = `M${'L'.repeat(f.p.length / 2 - 1)}Z`;
    const g = punkte(f, m);
    if (inSchnitt) { schnitte[inSchnitt] = g; continue; }
    const letzte = gruppen.at(-1), ziel = letzte && letzte.schnitt === oben.schnitt && letzte.achse === oben.achse ? letzte : (gruppen.push({ schnitt: oben.schnitt, achse: oben.achse, teile: [] }), gruppen.at(-1));
    ziel.teile.push({ k: a.class, ...g, ...(name === 'text' && { t: text }) });
  }
  return gruppen;
}
/** Hügel bis Gleis. Die Büsche ganz vorn (`vorn`) fehlen, weil dort in der App die Anzeige steht. */
export const landschaft = () => EBENEN.filter((e) => e.tempo <= 1).map((e) => ({ tempo: e.tempo, tiefe: e.tiefe, gruppen: flach(e.bild()) }));
export function zugBild(z) {
  const art = zugart(z?.voll ?? 'ICE', z?.mode ?? 'HIGHSPEED_RAIL', { linie: z?.linie, q: z?.ort });
  return { laenge: art.laenge, gruppen: flach(zugZeichnen(art, lackierung(art, z?.betreiber))) };
}
