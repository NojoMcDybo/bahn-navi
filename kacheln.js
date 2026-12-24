// Macht aus einer Vektorkachel von basemap.de Boden, Häuser, Bäume und Gleise. Alle Maße in Metern, Ursprung ist die Nordwestecke.
import * as THREE from 'three';
import { mergeGeometries } from './bib/BufferGeometryUtils.js';
import { VectorTile } from './bib/vector-tile.js';
import { einzeln } from './gleise.js';
import { kachelHolen, flaechenArt, nadelAnteil } from './vorrat.js';
import Pbf from './bib/pbf.js';

export const FARBEN = {
  teppich: { boden: '#8fbf7a', wohn: '#a8cf8c', gewerbe: '#c9b8d8', park: '#6fae62', wasser: '#5aa9d6', weg: '#8b93a3', rand: '#f1e6c8', strich: '#fff7e0', platz: '#e6d3a8', haus: ['#e8705a', '#f2b84b', '#5f9fd0', '#f4ead2', '#d98cb0', '#7cc0a8'], dach: ['#c84f3f', '#8d5a3b', '#46719c'], gleis: '#b98246' },
  holz: { boden: '#d9e3b4', wohn: '#e3e6bd', gewerbe: '#e8dcc6', park: '#a9cc8a', wasser: '#8fcbe0', weg: '#fbf3e2', rand: '#e4d9bd', strich: '#e2cfae', platz: '#f3e0bd', haus: ['#f7efe0', '#f3c9a5', '#f0d68a', '#b9d8cf', '#e9b3a6', '#cfd8ea'], dach: ['#e0785c', '#d99a4e', '#7fa8a0', '#c9707a'], gleis: '#c79a63' },
  // karte und kartenacht: nach dem Vorbild moderner Kartendienste. `fern` gilt ab der zweiten Stufe.
  karte: { boden: '#b5d98a', wohn: '#e6e3df', gewerbe: '#e2ddd6', park: '#a3cf78', wald: '#93c46d', wasser: '#5fbdf2', weg: '#75777f', rand: '#efedea', strich: '#ffffff', kante: '#f0c648', platz: '#dcd8d3', schotter: '#bdb6ad', haus: ['#e6dbd3', '#ece4dd', '#e0d8d2', '#e9ddd0'], dach: ['#efe7e0', '#e9dfd7', '#e3dad3'], gleis: '#8b8f96', baum: ['#8fbb78', '#9cc584', '#82ae6e'], nadel: ['#6f9d6a', '#7ba974'], stamm: '#a98672',
    fern: { boden: '#cdeaa4', wohn: '#f1eeea', gewerbe: '#ebe7e1', park: '#b2dc88', wald: '#a5d47c', weg: '#ffffff', rand: '#b9bccb', haupt: '#a9acc4', gleis: '#b4b1b6', platz: '#ebe7e1', ausland: '#f2efe6' } },
  kartenacht: { hell: 0.08, boden: '#1d5a50', wohn: '#3b3e4d', gewerbe: '#3f4150', park: '#1a5f4e', wald: '#165244', wasser: '#1d3a86', weg: '#23252f', rand: '#4d5163', strich: '#8f94a8', kante: '#b08f35', platz: '#444757', schotter: '#393a45', haus: ['#5a5f75', '#646980', '#53586c'], dach: ['#6a6f86', '#5f647a'], gleis: '#8c90a0', baum: ['#2a7a62', '#247058', '#32836b'], nadel: ['#1d604f', '#226b57'], stamm: '#5a5058',
    fern: { boden: '#0f5f5a', wohn: '#4a4d60', gewerbe: '#4a4d60', park: '#0c6a5a', wald: '#0a5a52', weg: '#8d90a8', rand: '#2d3a4c', haupt: '#9a9db6', gleis: '#5d6580', platz: '#4a4d60', ausland: '#1c2b3f' } },
};
/** Abstand der beiden Gleise einer zweigleisigen Strecke: sachlich wie in echt, bei Spielzeug etwas breiter. */
export const gleisabstand = (ernst) => (ernst ? 4.5 : 5.8);
const BAUM = ['#6fae5c', '#8cc063', '#5a9c6b', '#e8a95a'], HOLZ = '#e2b57a', RILLE = '#b07f48';

// ---------- Laden ----------
const QUELLE = { 12: 10, 6: 5 }; // diese Stufen werden aus der gröberen Kachel vergrößert, das spart viel Datenvolumen
const merken = (speicher, k, max, holen) => {
  if (!speicher.has(k)) {
    if (speicher.size >= max) speicher.delete(speicher.keys().next().value);
    speicher.set(k, holen().catch((e) => { speicher.delete(k); throw e; }));
  }
  return speicher.get(k);
};
const rohe = new Map(), fertige = new Map();
export const kachelDaten = (z, x, y, S) => merken(fertige, `${z}/${x}/${y}`, 60, () => lesen(z, x, y, S));
async function roh(k) {
  const b = await kachelHolen(k); return b && new VectorTile(new Pbf(b));
}
// Straßen je Stufe: [Muster, Breite]
const STRASSEN = { 14: [[/Autobahn|Bundes/i, 24], [/Landes|Kreis/, 19], [/./, 13]], 12: [[/autobahn/i, 18], [/Bundes/, 14], [/Landes|Kreis/, 10], [/Gemeinde/, 6]], 10: [[/autobahn/i, 15], [/Bundes/, 10], [/Landes/, 6]], 8: [[/autobahn/i, 11], [/Bundes/, 6]], 6: [[/autobahn/i, 7]] };
// Bauwerke, die man weit sieht: [Muster, Form, übliche Höhe in Metern, falls die Karte keine nennt]
const MARKEN = [[/Windrad/, 'windrad', 100], [/Schornstein/, 'schlot', 60], [/Funkturm|Fernmeldeturm/, 'funk', 120], [/Kühlturm/, 'kuehl', 90], [/Gasometer/, 'rund', 60], [/turm/i, 'turm', 32]];
const ORTAB = { 12: 400, 10: 4000, 8: 30000, 6: 150000 }; // ab so vielen Einwohnern bekommt ein Ort Namen und Häuser
async function lesen(z, x, y, S) {
  const d = { flaechen: [], wasser: [], strassen: [], gleise: [], tunnel: [], haeuser: [], marken: [], reihen: [], orte: [], land: null };
  const q = QUELLE[z] ?? z, n = 2 ** (z - q), v = await merken(rohe, `${q}/${Math.floor(x / n)}/${Math.floor(y / n)}`, 12, () => roh(`${q}/${Math.floor(x / n)}/${Math.floor(y / n)}`));
  if (!v) return d;
  const dx = (x % n) * S, dy = (y % n) * S;
  const alle = (name, f) => {
    const l = v.layers[name];
    for (let i = 0; i < (l?.length ?? 0); i++) {
      const m = l.feature(i), e = (S * n) / l.extent, ls = m.loadGeometry().map((r) => r.map((q) => [q.x * e - dx, q.y * e - dy]));
      if (n > 1) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const r of ls) for (const [a, b] of r) { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); } if (x1 < -30 || y1 < -30 || x0 > S + 30 || y0 > S + 30) continue; }
      f(m.properties, ls);
    }
  };
  if (z === 6) { d.land = []; alle('Hintergrund', (p, ringe) => d.land.push(ringe)); }
  for (const name of ['Siedlungsflaeche', 'Weitere_Nutzung_Flaeche', 'Vegetationsflaeche', 'Verkehrsflaeche', 'Gewaesserflaeche']) {
    alle(name, (p, ringe) => { const art = name === 'Gewaesserflaeche' ? 'wasser' : flaechenArt(p.klasse ?? ''); if (art) d.flaechen.push({ art, ringe, klasse: p.klasse ?? '' }); });
  }
  if (z < 14) alle('Gewaesserlinie', (p, ls) => d.wasser.push(...ls));
  const gesehen = new Set();
  alle('Verkehrslinie', (p, ls) => {
    const k = p.klasse ?? '', bahn = /^(Güter|Personen)verkehr$|bahn$/.test(k) && !/Autobahn|Seil|Schwebe/.test(k), tunnel = /Tunnel/.test(p.bauwerk ?? '');
    if (bahn) {
      if (z < 14 && /^Stra/.test(k)) return;
      for (const l of ls) { // Güter- und Personengleise stehen oft doppelt in der Karte
        const id = `${tunnel}${l.map((q) => q.map(Math.round)).join()}`; if (gesehen.has(id)) continue;
        gesehen.add(id); (tunnel ? d.tunnel : d.gleise).push(Object.assign(l, { zwei: p.anzahl === 2000, tief: tunnel, strom: /^Elektr/.test(p.typ ?? ''), strasse: /^(Stra|Stadt)/.test(k) }));
      }
      return;
    }
    if (tunnel || /weg|Nicht/i.test(k)) return;
    const b = STRASSEN[z].find(([m]) => m.test(k))?.[1];
    if (b) for (const l of ls) d.strassen.push({ l, b });
  });
  const hier = ([a, b]) => a >= 0 && b >= 0 && a < S && b < S; // am Rand gehört alles nur einer Kachel
  if (z < 14) { alle('Name_Punkt', (p, ls) => { if (p.klasse === 'Ort' && p.einwohnerzahl >= ORTAB[z] && hier(ls[0][0])) d.orte.push({ name: p.name, zahl: p.einwohnerzahl, q: ls[0][0] }); }); return d; }
  alle('Vegetationslinie', (p, ls) => { if (/^Baumreihe/.test(p.klasse ?? '')) for (const l of ls) d.reihen.push(...geteilt(l).filter(hier)); });
  const marke = (p, q) => { const art = MARKEN.find(([m]) => m.test(p.klasse ?? '')); if (art && hier(q)) d.marken.push({ q, art: art[1], h: p.hoehe > 10 ? p.hoehe : art[2] }); };
  alle('Bauwerkspunkt', (p, ls) => marke(p, ls[0][0]));
  alle('Bauwerksflaeche', (p, ringe) => { for (const r of ringe) { const l = r.length - 1, q = [0, 1].map((k) => r.slice(0, l).reduce((a, o) => a + o[k] / l, 0)); marke(p, q); if (d.marken.at(-1)?.q === q) d.marken.at(-1).r = Math.max(...r.map((o) => Math.hypot(o[0] - q[0], o[1] - q[1]))); } });
  alle('Gebaeudeflaeche', (p, ringe) => {
    if (/Unter/.test(p.lage ?? '')) return;
    for (const r of ringe) {
      const ring = r.slice(0, -1); let a = 0, x = 0, y = 0;
      ring.forEach((q, i) => { const w = ring[(i + 1) % ring.length]; a += q[0] * w[1] - w[0] * q[1]; x += q[0] / ring.length; y += q[1] / ring.length; });
      if (a > 30 && hier([x, y])) d.haeuser.push({ ring, mitte: [x, y], h: p.hoehe ?? 6, klasse: p.klasse ?? '' });
    }
  });
  return d;
}

// ---------- Hilfen ----------
const wuerfel = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const abstand = (q, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], u = Math.max(0, Math.min(1, ((q[0] - a[0]) * x + (q[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(q[0] - a[0] - u * x, q[1] - a[1] - u * y); };
const rahmen = new WeakMap(); // Umriss je Linie, damit weit entfernte Linien nur einen Vergleich kosten
const umriss = (l) => { let r = rahmen.get(l); if (!r) { r = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, y] of l) { if (x < r[0]) r[0] = x; if (y < r[1]) r[1] = y; if (x > r[2]) r[2] = x; if (y > r[3]) r[3] = y; } rahmen.set(l, r); } return r; };
export const anLinie = (q, linien, d) => {
  for (const l of linien) {
    const r = umriss(l); if (q[0] < r[0] - d || q[1] < r[1] - d || q[0] > r[2] + d || q[1] > r[3] + d) continue;
    for (let i = 1; i < l.length; i++) if (abstand(q, l[i - 1], l[i]) < d) return true;
  }
  return false;
};
const innen = (q, r) => { let j = false; for (let i = 0, k = r.length - 1; i < r.length; k = i++) if ((r[i][1] > q[1]) !== (r[k][1] > q[1]) && q[0] < ((r[k][0] - r[i][0]) * (q[1] - r[i][1])) / (r[k][1] - r[i][1]) + r[i][0]) j = !j; return j; };
const farbe = {}, F = (x) => (farbe[x] ??= new THREE.Color(x)), WEISS = new THREE.Color('#ffffff');

/** Dreiecke mit Farbe je Ecke. `fuss` ist die Hausmitte, um die ein Haus als Ganzes aufklappt. */
export class Haufen {
  p = []; n = []; c = []; u = []; m = []; fuss = [0, 0]; marke = false; // marke: Wahrzeichen, das in der Zeichnung auch von fern zu sehen ist (steckt in u)
  lampe = null; // [Streckenmeter, 1 Hauptsignal oder 0 Vorsignal], steckt auch in u
  drei(a, b, d, f, uv, mi) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], g = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], l = Math.hypot(...n);
    if (!(l > 1e-6)) return;
    [a, b, d].forEach((q, i) => { this.p.push(...q); this.n.push(n[0] / l, n[1] / l, n[2] / l); const o = q[1] < 0.1 ? 0.78 : 1; this.c.push(f.r * o, f.g * o, f.b * o); this.u.push(...(this.lampe ? [-10 - this.lampe[0], this.lampe[1]] : uv ? [uv[i][0] + (this.marke ? 1000 : 0), uv[i][1]] : this.marke ? [-3, -3] : [-1, -1])); this.m.push(...(mi ? mi[i] : this.fuss)); });
  }
  wand(a, b, h, f) { // a, b am Boden, von außen gesehen links nach rechts
    const A = [a[0], 0, a[1]], B = [b[0], 0, b[1]], C = [b[0], h, b[1]], D = [a[0], h, a[1]], w = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5)), s = Math.max(1, Math.round(h / 4.5));
    this.drei(A, B, C, f, [[0, 0], [w, 0], [w, s]]); this.drei(A, C, D, f, [[0, 0], [w, s], [0, s]]);
  }
  netz(stoff, tiefe) {
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.u, 2], ['fuss', this.m, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    const m = new THREE.Mesh(g, stoff); m.castShadow = m.receiveShadow = true; if (tiefe) m.customDepthMaterial = tiefe;
    return m;
  }
}
function kasten(ring) { // kleinstes umschließendes Rechteck
  let best = null, fl = 0;
  ring.forEach((q, i) => {
    const w = ring[(i + 1) % ring.length], a = Math.atan2(w[1] - q[1], w[0] - q[0]), c = Math.cos(a), s = Math.sin(a);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; fl += q[0] * w[1] - w[0] * q[1];
    for (const r of ring) { const x = r[0] * c + r[1] * s, y = -r[0] * s + r[1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const A = (x1 - x0) * (y1 - y0); if (!best || A < best.A) best = { A, c, s, x0, x1, y0, y1 };
  });
  return { ...best, fuell: Math.abs(fl / 2) / best.A };
}

// ---------- Boden: alles Flache wird einmal gemalt, danach kostet es fast nichts mehr ----------
const flaechen = new Map(); // je Größe eine Malfläche. Ohne Grafikkarte gemalt: Sonst stockt das Bild beim Hochladen, bis alles fertig ist
const malflaeche = (b, h) => { const k = `${b}/${h}`; if (!flaechen.has(k)) flaechen.set(k, Object.assign(document.createElement('canvas'), { width: b, height: h }).getContext('2d', { willReadFrequently: true })); return flaechen.get(k); };
/** Malt den Boden in `teile` Streifen und gibt jeden mit yield { ziel, streifen, y, ende } zum Hochladen heraus. Liefert die Textur. */
function* boden(d, L, S, W, gleise, { weit, bahn, haeuser, saum, ernst, teile }) {
  const k = W / S, striche = [];
  const weg = (ringe, zu, rand, dx, dy, mal) => { const p = new Path2D(); let y0 = Infinity, y1 = -Infinity; for (const r of ringe) { r.forEach((q, i) => { p[i ? 'lineTo' : 'moveTo'](q[0] + dx, q[1] + dy); y0 = Math.min(y0, q[1] + dy); y1 = Math.max(y1, q[1] + dy); }); if (zu) p.closePath(); } striche.push({ y0: y0 - rand, y1: y1 + rand, mal: (g) => mal(g, p) }); };
  const flaeche = (ringe, f, dx = 0, dy = 0, kontur = 0, kf = f) => weg(ringe, true, kontur, dx, dy, (g, p) => { g.fillStyle = f; g.fill(p, 'evenodd'); if (kontur) { g.lineWidth = kontur; g.strokeStyle = kf; g.setLineDash([]); g.stroke(p); } });
  const linie = (l, b, f, strich = []) => weg([l], false, b, 0, 0, (g, p) => { g.lineWidth = b; g.strokeStyle = f; g.setLineDash(strich); g.stroke(p); });
  const quadrat = [[0, 0], [S, 0], [S, S], [0, S]];
  if (d.land) { flaeche([quadrat], L.ausland ?? L.rand); for (const r of d.land) flaeche(r, L.boden, 0, 0, 3); } // Ausland bleibt hell
  for (const f of d.flaechen) flaeche(f.ringe, L[f.art] ?? L.park);
  for (const l of d.wasser) linie(l, 7, L.wasser);
  const st = [...d.strassen].sort((a, b) => a.b - b.b);
  const eng = ernst ? (weit ? 0.5 : 0.62) : 1; // Spielzeugstraßen sind absichtlich zu breit
  if (ernst && bahn && gleise.length) { for (const l of gleise) linie(l, 6.6, L.rand); for (const l of gleise) linie(l, 4.6, L.schotter); }
  for (const s of st) linie(s.l, s.b * eng + (ernst ? (weit ? 1.6 : 4.4) : weit ? 3 : 5), L.rand);
  for (const s of st) linie(s.l, s.b * eng, (weit && s.b > 9 && L.haupt) || L.weg);
  if (ernst && !weit) for (const h of d.haeuser) weg([h.ring], true, 14, 0, 0, (g, p) => { g.save(); g.shadowColor = '#00000059'; g.shadowBlur = 7 * k; g.fillStyle = L.rand; g.fill(p); g.restore(); }); // weicher Schatten am Fuß der Häuser
  if (L.strich && !weit && !ernst) for (const s of st) linie(s.l, 1.6, L.strich, [9, 11]);
  if (weit) for (const l of d.gleise) linie(l, 3.5, L.gleis);
  if (haeuser) {
    for (const h of d.haeuser) flaeche([h.ring], '#00000022', 4, 5);
    for (const h of d.haeuser) flaeche([h.ring], h.f, 0, 0, 2.2, '#ffffff66');
  }
  if (saum) linie([...quadrat, quadrat[0]], 5, L.rand);
  yield;
  const ziel = Object.assign(new THREE.FramebufferTexture(W, W), { colorSpace: THREE.SRGBColorSpace, anisotropy: 8, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, flipY: true }), h = W / teile, g = malflaeche(W, h);
  for (let i = 0; i < teile; i++) {
    g.setTransform(k, 0, 0, k, 0, -i * h); g.fillStyle = L.boden; g.fillRect(0, 0, S, S); g.lineJoin = g.lineCap = 'round';
    for (const x of striche) if (x.y1 * k > i * h && x.y0 * k < (i + 1) * h) x.mal(g);
    yield { ziel, streifen: g.canvas, y: W - (i + 1) * h, anfang: !i, ende: i === teile - 1 };
  }
  return ziel;
}

// ---------- Fahrbahnlinien und Schienen der sachlichen Karte, als Flächen, damit sie auch nah scharf bleiben ----------
function feinheiten(d, L, S, gleise) {
  const w = new Haufen(), weiss = F(L.strich), kante = F(L.kante), stahl = F(L.gleis);
  const stueck = (a, b, o, br, y, f) => { const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = -(b[1] - a[1]) / n, z = (b[0] - a[0]) / n, p = (q, s) => [q[0] + x * s, y, q[1] + z * s]; w.drei(p(a, o - br), p(a, o + br), p(b, o + br), f); w.drei(p(a, o - br), p(b, o + br), p(b, o - br), f); };
  for (const { l, b } of d.strassen) {
    const halb = (b * 0.62) / 2; let rest = 5;
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], c = l[i], n = Math.hypot(c[0] - a[0], c[1] - a[1]), bei = (m) => [a[0] + ((c[0] - a[0]) * m) / n, a[1] + ((c[1] - a[1]) * m) / n];
      if (n < 0.01 || Math.min(a[0], c[0]) > S || Math.min(a[1], c[1]) > S || Math.max(a[0], c[0]) < 0 || Math.max(a[1], c[1]) < 0) continue;
      if (b >= 19) for (const s of [-1, 1]) stueck(a, c, s * (halb - 0.7), 0.13, 0.14, b >= 24 ? kante : weiss);
      let m = rest; for (; m < n; m += 9) stueck(bei(m), bei(Math.min(n, m + 3.6)), 0, 0.14, 0.14, weiss);
      rest = m - n;
    }
  }
  for (const l of gleise) for (let i = 1; i < l.length; i++) for (const s of [-0.9, 0.9]) stueck(l[i - 1], l[i], s, 0.12, 0.3, stahl);
  return w;
}

// ---------- Häuser ----------
function* haeuser(d, L, gleise, z) {
  let n = 0;
  const w = new Haufen(), o3 = (q, y) => [q[0], y, q[1]];
  for (const h of d.haeuser) {
    if (++n % 25 === 0) yield;
    if (h.ring.some((q) => anLinie(q, gleise, 8))) continue; // Bahnsteigdächer würden die Züge verdecken
    w.fuss = h.mitte;
    const bahnhof = /Bahnhof/.test(h.klasse), kirche = /Kirche|Kapelle|Dom|Kloster/.test(h.klasse); w.marke = bahnhof || kirche || /Burg|Schloss|Stadion/.test(h.klasse);
    const H = Math.max(5, h.h * 1.2), f = F(h.f), k = kasten(h.ring), df = F(bahnhof ? '#d8432f' : L.dach[Math.floor(z() * L.dach.length)]);
    if (k.fuell > 0.7 && k.A < 1100) { // Bauklotz mit Satteldach
      const { x0, x1, y0, y1 } = k, e = (x, y) => [x * k.c - y * k.s, x * k.s + y * k.c], laengs = x1 - x0 >= y1 - y0, r = Math.min(x1 - x0, y1 - y0) * (kirche ? 0.8 : 0.48), u = 0.8, y = H - 0.4;
      const a = e(x0, y0), b = e(x1, y0), c = e(x1, y1), v = e(x0, y1), my = (y0 + y1) / 2, mx = (x0 + x1) / 2;
      w.wand(v, c, H, f); w.wand(c, b, H, f); w.wand(b, a, H, f); w.wand(a, v, H, f);
      const A = o3(e(x0 - u, y0 - u), y), B = o3(e(x1 + u, y0 - u), y), C = o3(e(x1 + u, y1 + u), y), V = o3(e(x0 - u, y1 + u), y);
      const G1 = o3(laengs ? e(x0 - u, my) : e(mx, y0 - u), H + r), G2 = o3(laengs ? e(x1 + u, my) : e(mx, y1 + u), H + r);
      if (laengs) { w.drei(V, C, G2, df); w.drei(V, G2, G1, df); w.drei(B, A, G1, df); w.drei(B, G1, G2, df); w.drei(A, V, G1, f); w.drei(C, B, G2, f); }
      else { w.drei(C, B, G1, df); w.drei(C, G1, G2, df); w.drei(A, V, G2, df); w.drei(A, G2, G1, df); w.drei(B, A, G1, f); w.drei(V, C, G2, f); }
    } else {
      const r = h.ring, hell = bahnhof ? df : f.clone().lerp(WEISS, L.hell ?? 0.35);
      r.forEach((q, i) => w.wand(r[(i + 1) % r.length], q, H, f));
      for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(r.map((q) => new THREE.Vector2(...q)), [])) w.drei(o3(r[i], H), o3(r[l], H), o3(r[j], H), hell);
    }
    if (kirche || bahnhof) { // Wahrzeichen: Turm mit Spitze
      const [x, y] = kirche ? h.ring[0] : h.mitte, s = kirche ? 4.5 : 5, T = H + (kirche ? 24 : 12), e = [[x - s, y + s], [x + s, y + s], [x + s, y - s], [x - s, y - s]], q = s + 1;
      e.forEach((a, i) => w.wand(a, e[(i + 1) % 4], T, f));
      const E = [[x - q, y + q], [x + q, y + q], [x + q, y - q], [x - q, y - q]].map((a) => o3(a, T)), S = [x, T + (kirche ? 20 : 8), y];
      E.forEach((a, i) => w.drei(a, E[(i + 1) % 4], S, df));
    }
  }
  w.marke = true; const hell = F(L.haus[0]), rot = F('#d8432f');
  for (const { q, art, h, r = 5 } of d.marken) {
    if (anLinie(q, gleise, 9)) continue;
    w.fuss = q; const ring = (y, a) => Array.from({ length: 13 }, (_, i) => [q[0] + Math.cos((i * Math.PI) / 6) * a, y, q[1] - Math.sin((i * Math.PI) / 6) * a]);
    const rohr = (stufen) => stufen.slice(1).forEach(([y1, a1, f = hell], k) => { const [y0, a0] = stufen[k], u = ring(y0, a0), o = ring(y1, a1); for (let i = 0; i < 12; i++) { w.drei(u[i], u[i + 1], o[i + 1], f); w.drei(u[i], o[i + 1], o[i], f); } });
    if (art === 'schlot') rohr([[0, 3.2], [h * 0.8, 2.3], [h * 0.86, 2.2, rot], [h * 0.92, 2.1], [h, 2, rot], [h, 0, rot]]);
    else if (art === 'funk') rohr([[0, h * 0.045], [h * 0.52, h * 0.018], [h * 0.55, h * 0.05], [h * 0.6, h * 0.05], [h * 0.64, h * 0.015], [h, 0.5, rot]]);
    else if (art === 'kuehl') rohr([[0, r], [h * 0.35, r * 0.75], [h * 0.75, r * 0.6], [h, r * 0.65], [h, 0]]);
    else if (art === 'rund') rohr([[0, r], [h, r], [h * 1.05, 0]]);
    else if (art === 'turm') rohr([[0, Math.min(r, 5)], [h * 0.75, Math.min(r, 5)], [h * 0.75, Math.min(r, 5) + 0.8], [h, 0, rot]]);
    else { // Windrad: Der Rotor steht quer zum Westwind
      rohr([[0, 2.2], [h, 1.2], [h + 1.5, 0]]); const v = wuerfelAus(q) * 2.09;
      for (let i = 0; i < 3; i++) { const a = v + i * 2.0944, p = (l, b) => [q[0] - 2.4, h + Math.cos(a) * l - Math.sin(a) * b, q[1] + Math.sin(a) * l + Math.cos(a) * b], [A, B, C] = [p(0, -1), p(h * 0.12, 2.4), p(h * 0.45, 0)]; for (const [x, y, c] of [[A, B, C], [C, B, A]]) w.drei(x, y, c, hell); }
    }
  }
  w.marke = false; return w;
}
const wuerfelAus = (q) => Math.abs(Math.sin(q[0] * 12.9898 + q[1] * 78.233));

/** Von weitem stehen Spielzeughäuser für die Orte: in Siedlungsflächen verstreut, ganz weit draußen als Grüppchen am Ortsnamen. */
function spielhaeuser(d, S, z, wuerfeln) {
  const dazu = (q, s, klasse = '') => {
    const w = wuerfeln() * 3.14, a = (10 + wuerfeln() * 5) * s, b = (7 + wuerfeln() * 2) * s, c = Math.cos(w), t = Math.sin(w);
    d.haeuser.push({ ring: [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => [q[0] + x * c - y * t, q[1] + x * t + y * c]), mitte: q, h: (9 + wuerfeln() * 7) * s, klasse });
  };
  if (z > 8) for (const { art, ringe } of d.flaechen) {
    if (art !== 'wohn') continue;
    const xs = ringe[0].map((q) => q[0]), ys = ringe[0].map((q) => q[1]), x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(S, Math.max(...xs)), y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(S, Math.max(...ys));
    if (x1 <= x0 || y1 <= y0) continue;
    for (let x = x0 + 14; x < x1; x += 40) for (let y = y0 + 14; y < y1; y += 40) { const q = [x + wuerfeln() * 14, y + wuerfeln() * 14]; if (innen(q, ringe[0]) && !d.strassen.some((s) => anLinie(q, [s.l], s.b / 2 + 11))) dazu(q, 1); }
  } else for (const o of d.orte) {
    const n = o.zahl > 1e6 ? 14 : o.zahl > 4e5 ? 9 : o.zahl > 1e5 ? 5 : 2;
    for (let i = 0; i < n; i++) { const w = i * 2.4, r = (z === 6 ? 15 : 21) * Math.sqrt(i + 0.3); dazu([o.q[0] + Math.cos(w) * r, o.q[1] + Math.sin(w) * r], z === 6 ? 0.8 : 1.15, i ? '' : n > 4 ? 'Kirche' : ''); }
  }
}

// ---------- Bäume ----------
const KRONE = new THREE.IcosahedronGeometry(1, 1), STAMM = new THREE.CylinderGeometry(0.9, 1.1, 1, 6);
KRONE.setAttribute('normal', KRONE.getAttribute('position').clone()); // rund statt kantig
/** Mehrere Kugeln als eine Krone, ohne die Dreiecke, die in einer Nachbarkugel stecken. */
const ballen = (teile) => mergeGeometries(teile.map(([x, y, z, r], n) => {
  const g = KRONE.clone().scale(r, r, r).translate(x, y, z), p = g.getAttribute('position'), drin = (i) => teile.some(([a, b, c, q], m) => m !== n && Math.hypot(p.getX(i) - a, p.getY(i) - b, p.getZ(i) - c) < q * 0.9), idx = [];
  for (let i = 0; i < p.count; i += 3) if (![i, i + 1, i + 2].every(drin)) idx.push(i, i + 1, i + 2);
  g.setIndex(idx); return g.toNonIndexed();
}));
const LAUB = ballen([[0, 0.1, 0, 0.78], [0.42, -0.22, 0.16, 0.56], [-0.36, -0.3, 0.3, 0.52], [-0.12, -0.18, -0.46, 0.56]]);
const NADEL = mergeGeometries([[-0.55, 0.78, 0.95], [0.1, 0.6, 0.9], [0.72, 0.4, 0.85]].map(([y, r, h]) => new THREE.ConeGeometry(r, h, 9).translate(0, y, 0)));
const OBEN = new THREE.Vector3(0, 1, 0);
function* baeume(d, S, gleise, z, weit, L, ernst, stoffe) {
  const orte = [], farben = L.baum ?? BAUM; // im Wald stehen die Bäume nur am Gleis dicht, das spart dem Handy viel Arbeit
  for (const { art, ringe, klasse } of d.flaechen) {
    const dicht = art === 'park' || art === 'wald' ? (weit ? 1600 : art === 'wald' ? 330 : 650) : art === 'wohn' && !weit ? 2400 : 0;
    if (!dicht) continue;
    const xs = ringe[0].map((q) => q[0]), ys = ringe[0].map((q) => q[1]), x0 = Math.max(0, Math.min(...xs)), x1 = Math.min(S, Math.max(...xs)), y0 = Math.max(0, Math.min(...ys)), y1 = Math.min(S, Math.max(...ys));
    if (x1 <= x0 || y1 <= y0) continue;
    yield; for (let i = Math.min(2500, ((x1 - x0) * (y1 - y0)) / dicht); i > 0; i--) { const q = [x0 + z() * (x1 - x0), y0 + z() * (y1 - y0)]; if (innen(q, ringe[0]) && (art !== 'wald' || weit || z() < 0.3 || anLinie(q, gleise, 220))) { q.wald = art !== 'wohn'; q.nadel = ernst && art === 'wald' && z() < nadelAnteil(klasse); orte.push(q); } }
  }
  for (const q of d.reihen) if (!anLinie(q, gleise, 30)) orte.push([q[0], q[1]]); // eine Reihe direkt am Gleis würde den Zug verdecken
  const seen = d.flaechen.filter((f) => f.art === 'wasser');
  const frei = []; for (const [i, q] of orte.entries()) { if (i % 60 === 59) yield; if (!anLinie(q, gleise, weit ? 48 : 13) && !seen.some((f) => innen(q, f.ringe[0])) && !anLinie(q, d.wasser, 8) && !d.strassen.some((s) => anLinie(q, [s.l], s.b / 2 + 2)) && !d.haeuser.some((h) => Math.abs(h.mitte[0] - q[0]) < 60 && Math.abs(h.mitte[1] - q[1]) < 60 && innen(q, h.ring))) frei.push(q); }
  // Die Zeichnung im Kopfbild zeigt vom Wald nur die ersten gut hundert Meter, der Rest (hinten) macht fast alle Dreiecke aus. Aus der Nähe in Felder geteilt, damit nur gezeichnet wird, was im Bild liegt.
  const alle = [];
  const felder = new Map(), feld = weit || !ernst ? S : S / 4;
  yield; for (const q of frei) { const hinten = !weit && !anLinie(q, gleise, q.wald ? 130 : 32), k = `${hinten}/${Math.floor(q[0] / feld)}/${Math.floor(q[1] / feld)}`; if (!felder.has(k)) felder.set(k, [[], hinten]); felder.get(k)[0].push(q); }
  for (const [gruppe, hinten] of felder.values()) {
    yield;
    const st = hinten ? stoffe.wald : stoffe.baum, spitz = gruppe.filter((q) => q.nadel).length, mm = (g, n) => Object.assign(new THREE.InstancedMesh(g, st, n), { customDepthMaterial: hinten ? stoffe.tiefeWald : stoffe.tiefeBaum });
    const krone = mm(ernst ? LAUB : KRONE, gruppe.length - spitz), nadel = mm(NADEL, spitz), stamm = mm(STAMM, gruppe.length), m = new THREE.Matrix4(), q0 = new THREE.Quaternion(), o = weit ? 1.1 : 0.75; let a = 0, b = 0;
    gruppe.forEach((q, i) => {
      const s = (5 + z() * 4) * o, hoch = 0.95 + z() * 0.45, n = q.nadel, wo = n ? nadel : krone, k = n ? b++ : a++, f = n ? L.nadel : farben;
      if (ernst) q0.setFromAxisAngle(OBEN, z() * 6.28);
      wo.setMatrixAt(k, m.compose(new THREE.Vector3(q[0], 5 * o + s * hoch, q[1]), q0, new THREE.Vector3(n ? s * 0.8 : s, s * hoch * (n ? 1.25 : 1), n ? s * 0.8 : s))); wo.setColorAt(k, F(f[Math.floor(z() * f.length)]));
      stamm.setMatrixAt(i, m.compose(new THREE.Vector3(q[0], 3.5 * o, q[1]), q0, new THREE.Vector3(o, 7 * o, o))); stamm.setColorAt(i, F(L.stamm ?? '#b98a5c'));
    });
    for (const x of [krone, stamm, nadel]) if (x.count) { x.castShadow = x.receiveShadow = true; x.frustumCulled = ernst; x.userData.hinten = hinten; alle.push(x); } // der Teppich rollt im Shader, dort stimmen die Grenzen nicht
  }
  return alle;
}

/** Querschnitte: [links, rechts, Höhe, Farbe, mit Seitenwand]. brett liegt von weitem auf der Karte, schmal und druck sind einzelne Gleise aus der Nähe. */
export const PROFIL = {
  brett: [[-7.5, 7.5, 2.2, HOLZ, true], [-4.8, -2.8, 2.45, RILLE], [2.8, 4.8, 2.45, RILLE]],
  schmal: [[-2.7, 2.7, 1, HOLZ, true], [-1.9, -1.1, 1.1, RILLE], [1.1, 1.9, 1.1, RILLE]],
  druck: [[-2.7, 2.7, 0.14, '#d9a86a'], [-1.75, -1.25, 0.3, '#8f5f30'], [1.25, 1.75, 0.3, '#8f5f30']],
  band: (kern, rand) => [[-7.5, 7.5, 2.2, rand, true], [-5.4, 5.4, 2.5, kern]],
  flachband: (kern, rand) => [[-7.5, 7.5, 0.16, rand], [-5.4, 5.4, 0.22, kern]],
};
/** Schwellen quer unter gedruckten Gleisen, damit man sie als Gleis erkennt. */
function schwellen(h, linien) {
  const f = F('#b98246');
  for (const l of linien) { let rest = 2; for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]], n = Math.hypot(b[0] - a[0], b[1] - a[1]); if (n < 0.01) continue;
    const x = (b[0] - a[0]) / n, y = (b[1] - a[1]) / n, p = (m, s) => [a[0] + x * m - y * s, 0.22, a[1] + y * m + x * s]; let m = rest;
    for (; m < n; m += 5) { h.drei(p(m, -2.7), p(m, 2.7), p(m + 1.4, 2.7), f); h.drei(p(m, -2.7), p(m + 1.4, 2.7), p(m + 1.4, -2.7), f); }
    rest = m - n;
  } }
  return h;
}
/** Lange gerade Stücke teilen, damit sich das Gleis mit dem Teppich aufrollen kann. */
const geteilt = (l) => l.flatMap((q, i) => { const a = l[i - 1]; if (!a) return [q]; const n = Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / 16) || 1; return Array.from({ length: n }, (_, k) => [a[0] + ((q[0] - a[0]) * (k + 1)) / n, a[1] + ((q[1] - a[1]) * (k + 1)) / n]); });
export function schienen(linien, profil) {
  const h = new Haufen();
  for (const l of linien) {
    if (l.length < 2) continue;
    const quer = l.map((_, k) => { const p = l[Math.max(0, k - 1)], q = l[Math.min(l.length - 1, k + 1)], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [-(q[1] - p[1]) / d, (q[0] - p[0]) / d]; });
    for (const [a, b, y, ton, seite] of profil) for (let i = 0; i < l.length - 1; i++) {
      const pt = (k, o, yy = y) => [l[k][0] + quer[k][0] * o, yy, l[k][1] + quer[k][1] * o], A = pt(i, a), B = pt(i, b), C = pt(i + 1, b), D = pt(i + 1, a), f = F(ton);
      const m = l[i], n = l[i + 1];
      h.drei(A, B, C, f, null, [m, m, n]); h.drei(A, C, D, f, null, [m, n, n]);
      if (seite) { const u = (q) => [q[0], 0.2, q[2]]; h.drei(B, u(B), u(C), f, null, [m, m, n]); h.drei(B, u(C), C, f, null, [m, n, n]); h.drei(u(A), A, D, f, null, [m, m, n]); h.drei(u(A), D, u(D), f, null, [m, n, n]); }
    }
  }
  return h;
}

/** Baut eine Kachel als Gruppe. `routen` sind die eigenen Strecken in Kachelmetern: Wo die Karte dort kein Gleis kennt, wird eines ergänzt, außer unter einem Bus (`strasse`). In Häppchen: jedes yield ist eine Stelle, an der das nächste Bild gezeichnet werden darf. Herausgegebene Streifen des Bodens muss der Aufrufer in die Textur laden. `teile`: Zahl der Streifen. */
export function* kachelBauen(d, { farben, S, W, z: stufe, saat, haus3d, schienen3d, teppich, laengs, ernst, routen, spur, spurrand, teile }, stoffe) {
  const gruppe = new THREE.Group(), weit = stufe < 14, L = { ...FARBEN[farben], ...(weit && FARBEN[farben].fern) }, z = wuerfel(saat % 2147483646 + 1);
  if (weit && ernst) haus3d = false; // sachliche Karten bleiben von weitem flach
  if (weit && haus3d && !d.haeuser.length) spielhaeuser(d, S, stufe, z);
  for (const h of d.haeuser) h.f = L.haus[Math.floor(z() * L.haus.length)];
  const extra = [];
  if (!weit) for (const l of routen) if (!l.strasse) l.forEach((b, i) => { const a = l[i - 1]; if (a && !anLinie([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [...d.gleise, ...d.tunnel], 14)) extra.push([a, b]); });
  const gleise = weit ? [] : [...d.gleise, ...extra], frei = weit ? routen : gleise, einzel = einzeln(gleise, gleisabstand(ernst));
  const bild = yield* boden(d, L, S, W, einzel, { weit, bahn: ernst, haeuser: !haus3d && !weit, saum: teppich, ernst, teile }), oben = stoffe.boden(bild);
  yield;
  // Der Teppich hat eine Dicke und genug Streifen, um sich aufzurollen
  const f = teppich ? new THREE.Mesh(new THREE.BoxGeometry(S, 14, S, laengs ? 1 : 72, 1, laengs ? 72 : 1).translate(S / 2, -7, S / 2), [0, 1, 2, 3, 4, 5].map((i) => (i === 2 ? oben : stoffe.saum)))
    : new THREE.Mesh(new THREE.PlaneGeometry(S, S).rotateX(-Math.PI / 2).translate(S / 2, 0, S / 2), oben);
  f.receiveShadow = true; f.frustumCulled = !teppich; if (teppich) { f.castShadow = true; f.customDepthMaterial = stoffe.tiefeBoden; } gruppe.add(f);
  if (haus3d && (d.haeuser.length || d.marken.length)) gruppe.add((yield* haeuser(d, L, frei.filter((l) => !l.strasse), z)).netz(stoffe.haus, stoffe.tiefeHaus));
  if (haus3d) gruppe.add(...(yield* baeume(d, S, weit ? frei : [...frei, ...routen], z, weit, L, ernst, stoffe)));
  yield; if (!ernst && einzel.length) { // Holzbrettchen oder aufgedruckt; der Druck rollt sich mit dem Teppich auf
    const x = schienen3d ? schienen(einzel, PROFIL.schmal).netz(stoffe.schiene) : schwellen(schienen(einzel.map(geteilt), PROFIL.druck), einzel).netz(stoffe.druck);
    x.castShadow = !!schienen3d; x.frustumCulled = !teppich; gruppe.add(x);
  }
  if (spur && !weit && routen.length) { const x = schienen(routen, PROFIL.flachband(spur, spurrand)).netz(stoffe.spur); x.castShadow = false; gruppe.add(x); }
  if (ernst && !weit) { const x = feinheiten(d, L, S, einzel).netz(stoffe.schiene); x.castShadow = false; gruppe.add(x); gruppe.userData.fein = x; }
  gruppe.userData.weg = () => { bild.dispose(); gruppe.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); for (const m of Object.values(stoffe)) m.dispose?.(); oben.dispose(); };
  return gruppe;
}
