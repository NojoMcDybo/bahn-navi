// Gezeichneter Zug mit Landschaft in Ebenen, nur Rot, Weiß und Schwarz mit Abstufungen. Reine SVG-Texte, die Farben kommen aus dem CSS.
// Maße: 10 Einheiten sind ein Meter. Der Zug nutzt dieselben Kopfformen wie das 3D-Modell, damit er beim Übergang genau darüberpasst.
import { hoehe, nasen } from './zugarten.js';

export const HOEHE = 280, SCHIENE_Y = 218, BREITE = 1600, JE_METER = 10, OBEN = 8; // OBEN: Höhe des Zugbildes in Metern
const z = (x) => Math.round(x * 100) / 100;

// ---------- Zug ----------
const FARBEN = { ice: ['w', 'r'], ic: ['w', 'r', 'r'], ic2: ['w', 'r'], db: ['r', 'w'], rj: ['r', 's'], hgv: ['r', 'w'], nacht: ['s', 'r'], tgv: ['w', 's'] }; // Körper, Streifen, abweichende Lok
let nr = 0;
function wagen(l, form, rolle, [koerper, streifen, lokfarbe = koerper], rueck) {
  const U = 0.28, H = hoehe(rolle, form) - U, n = nasen(form, rolle), id = `w${++nr}`, vorn = rueck ? null : n.vorn, hinten = rueck ? n.vorn : n.hinten;
  const rand = (nase, da) => Array.from({ length: 15 }, (_, i) => { const t = i / 14, x = nase.l * (1 - t) ** nase.a, u = 0.35 * t ** 4; return [da ? l - x : x, u, H * (1 - nase.s * t ** nase.c)]; });
  const st = [...(hinten ? rand(hinten, false).reverse() : [[0.2, 0, H - 0.25], [0.5, 0, H]]), ...(vorn ? rand(vorn, true) : [[l - 0.5, 0, H], [l - 0.2, 0, H - 0.25]])], y = (h) => z(OBEN - U - h);
  const form2d = [...st.map(([x, , o]) => `${z(x)},${y(o)}`), ...st.toReversed().map(([x, u]) => `${z(x)},${y(u)}`)].join(' ');
  const r = (x, b, h0, h1, k, rund = 0) => `<rect class="${k}" x="${z(x)}" y="${y(h1)}" width="${z(b)}" height="${z(h1 - h0)}"${rund ? ` rx="${rund}"` : ''}/>`;
  const x0 = hinten?.l ?? 0, x1 = l - (vorn?.l ?? 0), lok = rolle === 'lok' || rolle === 'trieb', fern = /^(ice|ic|rj|tgv|hgv|nacht|flix)/.test(form);
  let innen = r(0, l, -1, H + 1, koerper) + r(0, l, H * 0.9, H + 1, 'd');
  if (rolle === 'lok') innen = r(0, l, -1, H + 1, lokfarbe) + (lokfarbe === koerper ? r(0, l, H * 0.3, H * 0.37, streifen) : '') + r(0, l, H * 0.9, H + 1, 'd') + Array.from({ length: Math.floor((x1 - x0 - 2) / 2.1) }, (_, i) => r(x0 + 1.2 + i * 2.1, 1.5, H * 0.5, H * 0.72, 'g', 0.1)).join('');
  else innen += r(0, l, H * (koerper === 'r' ? 0.1 : 0.3), H * (koerper === 'r' ? 0.18 : 0.37), streifen);
  if (rolle === 'trieb') innen += Array.from({ length: 5 }, (_, i) => r(x0 + 1.4 + i * 2.3, 1.5, H * 0.5, H * 0.68, 'g', 0.1)).join('');
  if (!lok) {
    const tueren = l < 16 ? [x0 + 1.4] : fern ? [x0 + 1.5, x1 - 1.5] : [0.27, 0.73].map((t) => x0 + t * (x1 - x0)), breit = fern ? 0.95 : 1.5;
    const reihen = rolle === 'doppel' ? [[0.2, 0.36], [0.58, 0.76]] : H > 4 ? [[0.4, 0.6]] : [[0.46, 0.7]];
    for (const [a, b] of reihen) {
      innen += r(hinten ? x0 * 0.55 : 0.5, (vorn ? l - vorn.l * 0.55 : l - 0.5) - (hinten ? x0 * 0.55 : 0.5), H * a - 0.08, H * b + 0.08, 'b');
      for (let m = x0 + 0.7, i = 0; m + 1.5 < x1 - 0.3; m += 2, i++) if (!tueren.some((t) => Math.abs(m + 0.75 - t) < breit / 2 + 0.8)) innen += r(m, 1.5, H * a, H * b, (i * 7 + Math.round(l)) % 9 > 1.5 ? 'f' : 'g', 0.12);
    }
    for (const t of tueren) innen += r(t - breit / 2, breit, H * 0.07, H * 0.76, koerper === 'r' ? 'w' : 't', 0.1) + r(t - breit * 0.3, breit * 0.6, H * 0.44, H * 0.68, 'f', 0.1);
  }
  for (const [nase, da] of [[vorn, true], [hinten, false]]) {
    if (!nase) continue;
    const p = (t, h) => { const x = nase.l * (1 - t) ** nase.a, u = 0.35 * t ** 4, o = H * (1 - nase.s * t ** nase.c); return `${z(da ? l - x : x)},${y(u + h * (o - u))}`; }, [a, b] = nase.glas, [q0, q1, h0] = nase.licht;
    innen += `<polygon class="b" points="${[p(a - 0.04, 1.1), p(a, nase.ab + 0.06), p(a + 0.05, nase.ab), p(b - 0.03, nase.ab - 0.03), p(b + 0.03, nase.ab + 0.04), p(b + 0.1, 1.1)].join(' ')}"/>`;
    const [lx, ly] = p((q0 + q1) / 2, h0 + 0.05).split(','); innen += `<circle class="${da ? 'l' : 'ro'}" cx="${lx}" cy="${ly}" r=".2"/>`;
  }
  const dg = l / 2 - (l < 16 ? 2.2 : 3.8), rad = [-dg, dg].flatMap((m) => [-1.2, 1.2].map((s) => `<circle class="rad" cx="${z(l / 2 + m + s)}" cy="${OBEN - 0.46}" r=".46"/>`)).join('');
  const drehgestell = [-dg, dg].map((m) => `<rect class="s" x="${z(l / 2 + m - 1.7)}" y="${OBEN - 0.75}" width="3.4" height=".4" rx=".1"/>`).join('');
  const buegel = (lok || (!rueck && (rolle === 'kopf' || rolle === 'solo') && form !== 'diesel')) && form !== 'ubahn' && !(rolle === 'trieb' && rueck)
    ? `<path class="bg" d="M${z(l * 0.3 - 0.9)} ${y(H + 0.12)}h1.8M${z(l * 0.3)} ${y(H + 0.12)}l-1.1 .1 1.3 -${z(6 - U - H - 0.45)}M${z(l * 0.3 - 0.7)} ${y(5.72)}h1.7"/>` : '';
  return `<clipPath id="${id}"><polygon points="${form2d}"/></clipPath>${buegel}${rad}${drehgestell}<g clip-path="url(#${id})">${innen}</g><polygon class="um" points="${form2d}"/>`;
}
/** Seitenansicht des ganzen Zuges, vorn ist rechts. */
export function zugZeichnen(art, lack) {
  const farben = FARBEN[lack] ?? ['w', 's']; let x = art.laenge, aus = '';
  art.teile.forEach(([rolle, l], i) => { x -= l; aus += `<g transform="translate(${z(x)})">${wagen(l, art.form, rolle, farben, rolle !== 'lok' && rolle !== 'solo' && i % art.einteil === art.einteil - 1)}</g>`; if (i) aus = `<rect class="s" x="${z(x + l - 0.4)}" y="${OBEN - 3.2}" width=".8" height="2.4"/>` + aus; });
  return `<svg class="zugbild" viewBox="0 0 ${art.laenge} ${OBEN}" style="--l:${art.laenge * JE_METER}">${aus}</svg>`;
}

// ---------- Landschaft ----------
const zufall = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
/** Wellenlinie, die sich nach BREITE nahtlos wiederholt. */
const welle = (h, teile) => (x) => h + teile.reduce((s, [a, n, p]) => s + a * Math.sin((2 * Math.PI * n * x) / BREITE + p), 0);
const boden = (f, k) => { let d = `M0 ${SCHIENE_Y + 4}`; for (let x = 0; x <= BREITE; x += 16) d += `L${x} ${z(SCHIENE_Y - f(x))}`; return `<path class="${k}" d="${d}V${SCHIENE_Y + 4}Z"/>`; };

function berge() {
  const f = welle(78, [[26, 2, 0.4], [16, 5, 1.9], [5, 11, 0.2]]);
  return boden(f, 'e1');
}
function huegel() {
  const f = welle(46, [[14, 3, 2.1], [8, 7, 0.6]]); let aus = boden(f, 'e2');
  for (const [x, h] of [[210, 66], [262, 58], [330, 70], [905, 62], [968, 70], [1420, 60]]) {
    const y = SCHIENE_Y - f(x);
    aus += `<path class="e2" d="M${x - 1.6} ${z(y + 3)}l1 -${h}h1.2l1 ${h}z"/><g transform="translate(${x} ${z(y + 3 - h)})"><g class="rotor" style="animation-delay:-${(x % 7) / 2}s">${[0, 120, 240].map((w) => `<path class="e2" transform="rotate(${w})" d="M-.6 0L-1.6 -8L0 -31L.9 -8L.6 0z"/>`).join('')}</g></g>`;
  }
  return aus;
}
function ort() {
  const f = welle(20, [[5, 2, 0.3], [3, 5, 1]]), w = zufall(11); let aus = boden(f, 'e3');
  const fenster = (x, y, b, h) => { let s = ''; for (let i = x + 3; i < x + b - 4; i += 6) for (let j = y + 4; j < y + h - 4; j += 7) if (w() > 0.35) s += `<rect class="hf" x="${z(i)}" y="${z(j)}" width="2.6" height="3.4"/>`; return s; };
  for (const [von, bis] of [[70, 420], [720, 1010], [1240, 1500]]) for (let x = von; x < bis;) {
    const b = 16 + w() * 14, h = 13 + w() * 12, y = SCHIENE_Y - f(x + b / 2) - h + 3, d = 7 + w() * 5;
    aus += `<rect class="e3" x="${z(x)}" y="${z(y)}" width="${z(b)}" height="${z(h + 4)}"/><path class="${w() > 0.72 ? 'ro' : 'dach'}" d="M${z(x - 2)} ${z(y + 0.4)}L${z(x + b / 2)} ${z(y - d)}L${z(x + b + 2)} ${z(y + 0.4)}Z"/>${fenster(x, y, b, h)}`;
    x += b + (w() > 0.7 ? 14 : 1.5);
  }
  for (const x of [250, 860]) { const y = SCHIENE_Y - f(x); aus += `<path class="e3" d="M${x} ${z(y + 3)}v-52h13v52z"/><path class="ro" d="M${x - 1.5} ${z(y - 48)}L${x + 6.5} ${z(y - 82)}L${x + 14.5} ${z(y - 48)}Z"/><circle class="hf" cx="${x + 6.5}" cy="${z(y - 38)}" r="3"/>`; }
  for (const x of [1130, 1158]) aus += `<path class="e3" d="M${x} ${z(SCHIENE_Y - 14)}V${SCHIENE_Y - 80}h9V${SCHIENE_Y - 14}z"/><path class="ro" d="M${x} ${SCHIENE_Y - 80}h9v7h-9zM${x} ${SCHIENE_Y - 66}h9v7h-9z"/>`;
  return aus;
}
function baeume() {
  const f = welle(11, [[4, 3, 1.2], [2, 8, 0]]), w = zufall(23); let aus = boden(f, 'e4');
  for (const [von, bis, dicht] of [[0, 190, 15], [430, 700, 34], [800, 930, 13], [1060, 1180, 40], [1330, 1580, 17]]) for (let x = von + 8; x < bis; x += dicht * (0.6 + w() * 0.8)) {
    const h = 26 + w() * 26, y = z(SCHIENE_Y - f(x) + 2);
    aus += w() > 0.42 ? `<path class="e4" d="M${z(x)} ${z(y - h)}l${z(h * 0.13)} ${z(h * 0.36)}h-${z(h * 0.05)}l${z(h * 0.11)} ${z(h * 0.3)}h-${z(h * 0.05)}l${z(h * 0.12)} ${z(h * 0.34)}H${z(x - h * 0.26)}l${z(h * 0.12)} -${z(h * 0.34)}h-${z(h * 0.05)}l${z(h * 0.11)} -${z(h * 0.3)}h-${z(h * 0.05)}z"/>`
      : `<path class="e4" d="M${z(x - 1.2)} ${y}v-${z(h * 0.5)}h2.4v${z(h * 0.5)}z"/><ellipse class="e4" cx="${z(x)}" cy="${z(y - h * 0.62)}" rx="${z(h * 0.27)}" ry="${z(h * 0.36)}"/>`;
  }
  return aus;
}
function gleis() {
  const S = SCHIENE_Y; let aus = '';
  for (let x = 100; x < BREITE; x += 400) aus += `<path class="mast" d="M${x} ${S + 4}V${S - 76}M${x} ${S - 70}l34 -4M${x} ${S - 58}l34 0"/>`;
  for (let x = -300; x < BREITE; x += 400) aus += `<path class="draht" d="M${x + 34} ${S - 74}Q${x + 234} ${S - 58} ${x + 434} ${S - 74}M${x + 34} ${S - 58}H${x + 434}"/>${[100, 200, 300].map((d) => `<path class="draht" d="M${x + 34 + d} ${S - 58}v-${z(16 - (d === 200 ? 8 : 6))}"/>`).join('')}`;
  aus += `<path class="mast" d="M1270 ${S}V${S - 40}"/><rect class="s" x="1263" y="${S - 58}" width="14" height="20" rx="3"/><circle class="ro" cx="1270" cy="${S - 52}" r="3.4"/><circle class="w" cx="1270" cy="${S - 44}" r="2.2"/>`; // Signal
  for (const x of [610, 1050]) aus += `<rect class="w" x="${x}" y="${S - 26}" width="13" height="16"/><path class="mast" d="M${x + 6.5} ${S - 10}v12"/><text class="tafelzahl" x="${x + 6.5}" y="${S - 14}">${x === 610 ? 4 : 7}</text>`; // Hektometertafel
  return aus;
}
function vorn() {
  const w = zufall(5); let aus = '';
  for (const x of [120, 178, 560, 900, 962, 1016, 1400]) { // runde Büsche, die nur über die Räder reichen
    const b = 46 + w() * 34, h = 7 + w() * 7, y = SCHIENE_Y + 14;
    for (const [d, k] of [[-0.3, 0.72], [0, 1], [0.32, 0.62]]) aus += `<ellipse class="vorn" cx="${z(x + d * b)}" cy="${y}" rx="${z(b * 0.27 * (0.7 + k * 0.4))}" ry="${z((14 + h) * k)}"/>`;
  }
  return aus;
}
/** Von hinten nach vorn. `tempo`: Anteil an der Fahrgeschwindigkeit, `tiefe`: Abstand beim Aufklappen. */
export const EBENEN = [
  { name: 'berge', tempo: 0.03, tiefe: 900, bild: berge }, { name: 'huegel', tempo: 0.08, tiefe: 620, bild: huegel }, { name: 'ort', tempo: 0.2, tiefe: 380, bild: ort },
  { name: 'baeume', tempo: 0.42, tiefe: 180, bild: baeume }, { name: 'gleis', tempo: 1, tiefe: 30, bild: gleis }, { name: 'vorn', tempo: 1.7, tiefe: -90, bild: vorn },
];
/** Eine Ebene, zweimal nebeneinander, damit sie endlos laufen kann. */
export const ebeneZeichnen = (e) => { const b = e.bild(); return `<svg class="ebenenbild" viewBox="0 0 ${BREITE * 2} ${HOEHE}">${b}<g transform="translate(${BREITE})">${b}</g></svg>`; };
