// Zugmodelle in echten Metern: Länge in x (vorn ist +x), Höhe ab Schienenoberkante, Breite in z. Eigene, vereinfachte Formen ohne Logos.
import * as THREE from 'three';
import { LACK, hoehe as hoeheSonst, nasen } from './zugarten.js';
import { tuerlagen } from './sbahn.js';
import { mergeGeometries } from './bib/BufferGeometryUtils.js';

export const WAND = 1.47, SCHIENE = 0.3; // halbe Wagenbreite: Die Seitenwand steht der Kamera näher als die Gleismitte. Höhe, auf der die Züge stehen
const hoehe = (rolle, form) => (form === 'bus' ? 3.05 : hoeheSonst(rolle, form));
// Halber Querschnitt von der Schürze zum Dach: Breite, Höhe, Lage im Bild
const RING = [[0.84, 0, 0], [0.97, 0.05, 0.05], [1, 0.18, 0.18], [1, 0.56, 0.54], [0.97, 0.74, 0.7], [0.87, 0.87, 0.81], [0.66, 0.955, 0.89], [0.35, 0.992, 0.95], [0, 1, 1]];
const v = (h) => { const i = Math.max(1, RING.findIndex((r) => r[1] >= h)), [a, b] = [RING[i - 1], RING[i]]; return a[2] + ((h - a[1]) / (b[1] - a[1])) * (b[2] - a[2]); };
const DUNKEL = [0.5, 0.02], BUG = 0.2, STUFEN = 14; // BUG: Anteil des Bildes, der einem Kopf gehört

function rumpf(l, form, rolle) {
  const B = form === 'tram' || form === 'bus' ? 1.25 : 1.47, U = 0.28, H = hoehe(rolle, form) - U, { vorn, hinten } = nasen(form, rolle), st = [];
  const bug = (n, wo) => Array.from({ length: STUFEN + 1 }, (_, i) => { const t = i / STUFEN; return { x: wo * (l / 2 - n.l * (1 - t) ** n.a), u: wo > 0 ? 1 - BUG * (1 - t) : BUG * (1 - t), b: 1 - n.q * t ** n.r, o: 1 - n.s * t ** n.c, y: 0.35 * t ** 4 }; });
  st.push(...(hinten ? bug(hinten, -1).reverse() : [{ x: -l / 2 + 0.25, u: 0, b: 1, o: 1, y: 0 }]), ...(vorn ? bug(vorn, 1) : [{ x: l / 2 - 0.25, u: 1, b: 1, o: 1, y: 0 }]));
  const ring = [...RING.map(([b, y, w]) => [-b, y, w]), ...RING.slice(0, -1).reverse()], n = ring.length, p = [], uv = [], idx = [];
  for (const s of st) for (const [b, y, w] of ring) { p.push(s.x, U + s.y + y * (H * s.o - s.y), b * B * s.b); uv.push(s.u, w); }
  for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  const deckel = (s, wo, spitz) => { // Stirnseite, am Wagenübergang dunkel
    const a = p.length / 3; for (const [b, y, w] of ring) { p.push(s.x, U + s.y + y * (H * s.o - s.y), b * B * s.b); uv.push(...(spitz ? [s.u, w] : DUNKEL)); }
    p.push(s.x + (spitz ? wo * 0.12 : 0), U + 0.45 * H * s.o, 0); uv.push(...(spitz ? [s.u, 0.2] : DUNKEL)); const m = a + n;
    for (let j = 0; j < n; j++) { const k = (j + 1) % n; idx.push(...(wo > 0 ? [a + j, a + k, m] : [a + k, a + j, m])); }
  };
  deckel(st[0], -1, !!hinten); deckel(st.at(-1), 1, !!vorn);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const kiste = (x, y, z, a, b, c, uv = DUNKEL, dreh = 0) => { const g = new THREE.BoxGeometry(a, b, c); if (dreh) g.rotateZ(dreh); g.translate(x, y, z); const t = g.getAttribute('uv'); for (let i = 0; i < t.count; i++) t.setXY(i, ...uv); return g; };
const formen = new Map(), bilder = new Map();
export function wagenForm(l, form, rolle) {
  const k = `${form}/${rolle}/${l}`; if (formen.has(k)) return formen.get(k);
  const H = hoehe(rolle, form), teile = [rumpf(l, form, rolle)], dg = l / 2 - (l < 16 ? 2.2 : 3.8), dach = [0.5, 0.985];
  if (form === 'bus') for (const x of [-3.2, 3.1]) teile.push(kiste(x, 0.45, 0, 1, 0.9, 2.42)); else for (const x of [-dg, dg]) teile.push(kiste(x, 0.42, 0, 3.1, 0.62, 2.3), ...[-1, 1].map((s) => kiste(x + s * 1.2, 0.36, 0, 0.78, 0.72, 1.7)));
  if (rolle !== 'lok' && rolle !== 'trieb' && !/^ice3|^hgv/.test(form)) for (const x of l > 20 ? [-l / 5, l / 7] : [-l / 6]) teile.push(kiste(x, H + 0.06, 0, l > 20 ? 3.6 : 2.4, 0.32, 1.5, dach));
  if ((rolle === 'lok' || rolle === 'trieb' || ((rolle === 'kopf' || rolle === 'solo') && form !== 'diesel')) && !/^(ubahn|schiene|bus)$/.test(form)) { // Stromabnehmer
    const x = -l * (rolle === 'lok' ? 0.3 : 0.22);
    teile.push(kiste(x, H + 0.14, 0, 1.9, 0.1, 1.3), kiste(x - 0.1, H + 0.42, 0, 1.5, 0.07, 0.12, DUNKEL, -0.42), kiste(x - 0.05, H + 0.92, 0, 1.55, 0.07, 0.12, DUNKEL, 0.5), kiste(x + 0.6, H + 1.28, 0, 0.3, 0.07, 1.75));
  }
  const g = mergeGeometries(teile); g.computeBoundingSphere(); formen.set(k, g); return g;
}

/** Seitenansicht als Bild. Die Deckkraft verrät dem Shader, was nachts leuchtet: 0,6 Fenster, 0,2 Lampe. */
export function wagenBild(l, form, rolle, lack, schluss) {
  const k = `${form}/${rolle}/${l}/${lack}/${schluss}`; if (bilder.has(k)) return bilder.get(k);
  const W = 1024, H = 192, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d'), L = LACK[lack], { vorn, hinten } = nasen(form, rolle);
  const u0 = hinten ? BUG : 0, u1 = vorn ? 1 - BUG : 1, x0 = -l / 2 + (hinten?.l ?? 0), x1 = l / 2 - (vorn?.l ?? 0), ux = (m) => u0 + ((m - x0) / (x1 - x0)) * (u1 - u0);
  const flaeche = (a, b, y0, y1, f, d = 1) => { const q = [a * W, (1 - y1) * H, (b - a) * W, (y1 - y0) * H]; g.clearRect(...q); g.globalAlpha = d; g.fillStyle = f; g.fillRect(...q); g.globalAlpha = 1; };
  const quer = (a, b, h0, h1, f, d) => flaeche(a, b, v(h0), v(h1), f, d);
  const lok = rolle === 'lok' || rolle === 'trieb', doppel = rolle === 'doppel', grund = (rolle === 'lok' && L.lok) || L.g;
  flaeche(0, 1, 0, 1, grund); quer(0, 1, 0.88, 1, L.d); quer(0, 1, 0.862, 0.88, '#6a7078');
  for (const [a, b, f] of L.s) if (!(rolle === 'lok' && L.lok)) quer(0, 1, ...(a === 0.33 ? [0.3, 0.37] : [a, b]), f); // shortcut: Streifen wie in zeichnung.js, beim nächsten Umbau der App gleich in LACK ändern
  quer(0, 1, 0, 0.06, '#34383e');
  if (rolle === 'lok') { quer(ux(x0 + 0.6), ux(x1 - 0.6), 0.5, 0.74, '#5a6068'); for (let m = x0 + 1; m < x1 - 1.2; m += 2.1) quer(ux(m), ux(m + 1.6), 0.53, 0.71, '#3a3f46'); }
  if (rolle === 'trieb') { quer(0, ux(x1), 0.45, 0.7, L.b); for (let m = x0 + 1; m < x1 - 3; m += 2.6) quer(ux(m), ux(m + 1.8), 0.49, 0.66, '#454c55'); quer(ux(x1 - 1.6), ux(x1 - 0.7), 0.12, 0.74, L.t); }
  if (!lok) {
    const tueren = l < 16 && form !== 'bus' ? [x0 + 1.4] : /^(ice|ic|rj|tgv|hgv|nacht|flix)/.test(form) ? [x0 + 1.5, x1 - 1.5] : tuerlagen(form, l, x0, x1);
    const breit = /^(ice|ic|rj|tgv|hgv|nacht|flix)/.test(form) ? 0.95 : 1.5, reihen = doppel ? [[0.2, 0.36], [0.58, 0.76]] : hoehe(rolle, form) > 4.2 ? [[0.38, 0.58]] : [[0.46, 0.7]], band = /^(ice|hc|tgv|hgv|rj)/.test(form) || lack === 'ic2' || L.band, feld = L.feld?.[rolle];
    for (const [a, b] of reihen) {
      if (band) quer(0, vorn ? u1 : 1, a - 0.02, b + 0.02, L.b);
      const raster = form === 'nacht' ? 1.5 : 2, glas = form === 'nacht' ? 0.8 : 1.5; let i = 0;
      for (let m = x0 + 0.7; m + glas < x1 - 0.3; m += raster, i++) if (!tueren.some((t) => Math.abs(m + glas / 2 - t) < breit / 2 + 0.8)) quer(ux(m), ux(m + glas), a, b, band ? '#38424e' : L.b, (i * 7 + Math.round(l)) % 9 > 1.5 ? 0.6 : 1); // Raster wie in zeichnung.js, damit sich beim Übergang nichts verschiebt
    }
    if (feld) for (const t of L.feld.alle ? tueren : tueren.slice(0, 1)) quer(ux(t - 1.6), ux(t + 1.6), 0.06, 0.86, feld);
    for (const t of tueren) { const a = ux(t - breit / 2), b = ux(t + breit / 2); quer(a - 0.0025, b + 0.0025, 0.07, 0.76, '#5d636b'); quer(a, b, 0.08, 0.75, L.t); for (let i = 0; i < (breit > 1 ? 2 : 1); i++) { const q = (b - a) / (breit > 1 ? 2 : 1); quer(a + q * (i + 0.2), a + q * (i + 0.8), 0.42, 0.68, '#38424e', 0.6); } }
  }
  for (const [n, spiegel] of [[vorn, false], [hinten, true]]) {
    if (!n) continue;
    const U = (t) => (spiegel ? BUG * (1 - t) : 1 - BUG * (1 - t)), feld = (a, b, y0, y1, f, d) => flaeche(Math.min(U(a), U(b)), Math.max(U(a), U(b)), y0, y1, f, d), [a, b] = n.glas;
    if (L.m) feld(0.12, 1, 0.06, 1, L.m); else feld(a, 1, v(0.86), 1, grund);
    g.fillStyle = '#151a21'; g.beginPath(); for (const [t, y] of [[a - 0.05, 1.02], [a, n.ab + 0.06], [a + 0.05, n.ab], [b - 0.03, n.ab - 0.03], [b, n.ab + 0.02], [b + 0.05, 1.02]]) g.lineTo(U(t) * W, (1 - y) * H); g.fill();
    if (n.l > 4) feld(0, a - 0.03, v(0.44), v(0.72), L.b); // Seitenfenster laufen in den Kopf aus
    feld(0.97, 1, 0, 0.3, '#2a2e34');
    const [p, q, y0, y1] = n.licht; feld(p - 0.02, q + 0.02, y0 - 0.03, y1 + 0.03, '#1b2027'); feld(p, q, y0, y1, schluss || spiegel ? '#ff2a1f' : '#fffbe8', 0.2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; bilder.set(k, t); return t;
}
