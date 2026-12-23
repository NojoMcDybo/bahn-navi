// Aus den Wegen aller Linien und Fahrten ein kleines Netz machen: jede Strecke nur einmal, geglättet und gepackt. Läuft in werkzeug/routen.mjs, nicht im Browser.
import { polylinie } from './kern.js';

const GRAD = 111320, KX = GRAD * Math.cos((51 * Math.PI) / 180), ZELLE = 60, SCHRITT = 50; // Meter; auf 51 Grad genau, am Rand Deutschlands rund 5 % daneben
const xy = (p) => [p.lon * KX, p.lat * GRAD], zelle = (x, y) => `${Math.floor(x / ZELLE)}|${Math.floor(y / ZELLE)}`;

/** Punkte alle SCHRITT Meter. */
function abtasten(p) {
  const aus = [p[0]]; let rest = SCHRITT;
  for (let i = 1; i < p.length; i++) {
    let [ax, ay] = p[i - 1]; const [bx, by] = p[i]; let d = Math.hypot(bx - ax, by - ay);
    while (d >= rest) { const t = rest / d; ax += (bx - ax) * t; ay += (by - ay) * t; aus.push([ax, ay]); d -= rest; rest = SCHRITT; }
    rest -= d;
  }
  aus.push(p.at(-1));
  return aus;
}
/** Douglas-Peucker ohne Rekursion: lässt Punkte weg, die höchstens `tol` Meter neben der Linie liegen. */
export function glaetten(p, tol) {
  const da = new Uint8Array(p.length); da[0] = da[p.length - 1] = 1; const offen = [[0, p.length - 1]];
  while (offen.length) {
    const [a, b] = offen.pop(), [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, l2 = dx * dx + dy * dy; let m = tol, k = -1;
    for (let i = a + 1; i < b; i++) { const t = l2 ? Math.min(1, Math.max(0, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / l2)) : 0, d = Math.hypot(p[i][0] - ax - dx * t, p[i][1] - ay - dy * t); if (d > m) { m = d; k = i; } }
    if (k > 0) { da[k] = 1; offen.push([a, k], [k, b]); }
  }
  return p.filter((_, i) => da[i]);
}
/** Gegenstück zu polylinie() aus kern.js. */
export function packen(punkte, stellen = 4) {
  let a = 0, b = 0, aus = ''; const f = 10 ** stellen, wert = (v) => { let x = v < 0 ? -v * 2 - 1 : v * 2; while (x >= 32) { aus += String.fromCharCode((x % 32) + 95); x = Math.floor(x / 32); } aus += String.fromCharCode(x + 63); };
  for (const p of punkte) { const x = Math.round(p.lat * f), y = Math.round(p.lon * f); wert(x - a); wert(y - b); a = x; b = y; }
  return aus;
}
/** Wege [[{lat, lon}]] -> dieselben Wege ohne Doppelungen. Nebengleise und Gegenrichtung liegen näher als ein Rasterfeld und zählen als dieselbe Strecke. */
export function einmal(wege, tol = 15) {
  const belegt = new Set(), aus = [];
  const frei = ([x, y]) => { for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) if (belegt.has(zelle(x + i * ZELLE, y + j * ZELLE))) return false; return true; };
  for (const w of wege) {
    if (w.length < 2) continue;
    const p = abtasten(w.map(xy)), neu = p.map(frei);
    for (let a = 0; a < p.length; a++) {
      if (!neu[a]) continue;
      let b = a; while (b + 1 < p.length && neu[b + 1]) b++;
      if (b - a >= 4) aus.push(glaetten(p.slice(Math.max(0, a - 3), b + 4), tol).map(([x, y]) => ({ lat: y / GRAD, lon: x / KX }))); // etwas in die vorhandene Strecke hinein, sonst klafft an Weichen eine Lücke
      a = b;
    }
    for (const [x, y] of p) belegt.add(zelle(x, y));
  }
  return aus;
}
/** Strecken einer Antwort von map/routes (Linien) oder map/trips (Fahrten) in einer der Arten. Außerhalb des Kastens abgeschnitten. */
export function wegeAus(antwort, arten, k) {
  const aus = [], stuecke = Array.isArray(antwort) ? antwort.filter((x) => arten.includes(x.mode)).map((x) => ({ points: x.polyline, precision: 5 })) : antwort.polylines.filter((x) => x.routeIndexes.some((i) => arten.includes(antwort.routes[i]?.mode))).map((x) => x.polyline);
  for (const q of stuecke) {
    let teil = []; const zu = () => { if (teil.length > 1) aus.push(teil); teil = []; };
    for (const p of polylinie(q.points, q.precision)) { if (teil.length && Math.hypot(...xy(p).map((v, i) => v - xy(teil.at(-1))[i])) > 5000) zu(); /* Luftlinie: die Quelle kennt hier das Gleis nicht */ if (p.lat > k.sued && p.lat < k.nord && p.lon > k.west && p.lon < k.ost) teil.push(p); else zu(); }
    zu();
  }
  return aus.sort((a, b) => b.length - a.length);
}
