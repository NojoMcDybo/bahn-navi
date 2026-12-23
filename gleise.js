// Setzt Züge auf die Gleise der Karte. Die Karte zeichnet eine zweigleisige Strecke als eine Linie in der Mitte (l.zwei),
// die Fahrtlinie liegt meist zwei Meter daneben. Alle Punkte sind [x, y] in Metern, y zeigt nach Süden.
export const PROBE = 10; // alle so viele Meter wird die Lage bestimmt

/** Linie um `o` Meter nach rechts verschoben (in Zeichenrichtung). */
export function versetzt(l, o) {
  return l.map((q, i) => {
    const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [q[0] - ((b[1] - a[1]) / n) * o, q[1] + ((b[0] - a[0]) / n) * o];
  });
}
/** Aus Kartenlinien werden einzelne Gleise, `d` ist ihr Abstand auf zweigleisigen Strecken. */
export const einzeln = (linien, d) => linien.flatMap((l) => (l.zwei ? [versetzt(l, -d / 2), versetzt(l, d / 2)] : [l]));

const WEIT = 24, AUSWEICHEN = 45; // so weit darf ein Gleis neben der Fahrtlinie liegen, beim Ausweichen weiter
/** `meide`: Spuren { l, s }, die hier schon ein anderer Zug braucht. */
function kandidaten(q, r, linien, d, meide) {
  const aus = [], weit = meide.length ? AUSWEICHEN : WEIT;
  for (const l of linien) {
    let best = null;
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], x = b[0] - a[0], y = b[1] - a[1], n = Math.hypot(x, y);
      if (n < 0.01) continue;
      const cos = (x * r[0] + y * r[1]) / n; if (Math.abs(cos) < 0.86) continue; // quer dazu
      const u = ((q[0] - a[0]) * x + (q[1] - a[1]) * y) / (n * n); if (u * n < -6 || (u - 1) * n > 6) continue;
      const t = Math.max(0, Math.min(1, u)), m = [a[0] + x * t, a[1] + y * t], w = Math.hypot(m[0] - q[0], m[1] - q[1]);
      if (w < weit && !(best?.w <= w)) best = { w, m, cos: Math.sign(cos), nx: -y / n, ny: x / n };
    }
    if (!best) continue;
    for (const s of l.zwei ? [best.cos, -best.cos] : [0]) { // rechts fahren, das Gegengleis nur zur Not
      const x = best.m[0] + (best.nx * s * d) / 2, y = best.m[1] + (best.ny * s * d) / 2, w = Math.hypot(x - q[0], y - q[1]);
      aus.push({ l, s, x, y, kosten: (w < 8 ? (w * w) / 18 : 3.6 + (w - 8) * 0.2) + (s === -best.cos ? 5 : 0) + (meide.some((k) => k.l === l && k.s === s) ? 15 : 0) });
    }
  }
  aus.push({ l: null, s: 0, x: q[0], y: q[1], kosten: aus.length ? 25 : 9 }); // kein Gleis gefunden: Fahrtlinie gilt
  return aus.sort((a, b) => a.kosten - b.kosten).slice(0, 12);
}
/**
 * Günstigste durchgehende Gleisfolge zu den Punkten einer Fahrt (Viterbi): nah an der Fahrtlinie, ohne Sprünge zur Seite.
 * Liefert je Punkt { x, y, l, s }: l ist das Gleis oder null, s die Seite bei zweigleisigen Linien. `meide(i)` nennt Spuren, die am Punkt i belegt sind.
 */
export function angleichen(punkte, linien, d, meide = () => []) {
  if (!punkte.length) return [];
  const n = punkte.length, stufen = punkte.map((q, i) => {
    const a = punkte[Math.max(0, i - 1)], b = punkte[Math.min(n - 1, i + 1)], w = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return kandidaten(q, [(b[0] - a[0]) / w, (b[1] - a[1]) / w], linien, d, meide(i));
  });
  for (let i = 1; i < n; i++) {
    const [p, q] = [punkte[i - 1], punkte[i]];
    for (const k of stufen[i]) {
      let best = Infinity;
      for (const v of stufen[i - 1]) {
        const s = Math.hypot(k.x - v.x - q[0] + p[0], k.y - v.y - q[1] + p[1]), c = v.kosten + Math.min((s * s) / 6, 16) + (v.l === k.l && v.s === k.s ? 0 : 0.6);
        if (c < best) { best = c; k.vor = v; }
      }
      k.summe = best;
    }
    for (const k of stufen[i]) k.kosten += k.summe;
  }
  let k = stufen[n - 1].reduce((a, b) => (b.kosten < a.kosten ? b : a));
  const aus = []; for (; k; k = k.vor) aus.push(k);
  return aus.reverse();
}
/** Seitlicher Versatz je Punkt. Gleiswechsel werden über etwa 160 Meter gezogen wie über eine Weiche, sonst wird nur leicht geglättet. */
export function versatz(punkte, linien, d, meide) {
  const g = angleichen(punkte, linien, d, meide), roh = g.map((k, i) => [k.x - punkte[i][0], k.y - punkte[i][1]]);
  const sprung = g.map((k, i) => i > 0 && k.l && g[i - 1].l && Math.hypot(roh[i][0] - roh[i - 1][0], roh[i][1] - roh[i - 1][1]) > 1.5);
  return g.map((k, i) => {
    if (!k.l) return { x: 0, y: 0, l: null, s: 0 };
    let nah = 99; for (let j = Math.max(1, i - 8); j <= Math.min(g.length - 1, i + 9); j++) if (sprung[j]) nah = Math.min(nah, j > i ? j - 1 - i : i - j);
    let x = 0, y = 0, n = 0; const r = nah < 9 ? 8 : 2;
    for (let j = Math.max(0, i - r); j <= Math.min(g.length - 1, i + r); j++) if (g[j].l) { x += roh[j][0]; y += roh[j][1]; n++; }
    return { x: x / n, y: y / n, l: k.l, s: k.s };
  });
}

/** Berühren sich zwei Wagen? Je Wagen { x, y, w Richtung, l halbe Länge, b halbe Breite }. */
export function beruehren(a, b) {
  const x = b.x - a.x, y = b.y - a.y;
  if (x * x + y * y > (a.l + a.b + b.l + b.b) ** 2) return false;
  for (const w of [a.w, a.w + Math.PI / 2, b.w, b.w + Math.PI / 2]) {
    const c = Math.cos(w), s = Math.sin(w), halb = (k) => k.l * Math.abs(Math.cos(k.w - w)) + k.b * Math.abs(Math.sin(k.w - w));
    if (Math.abs(x * c + y * s) >= halb(a) + halb(b)) return false;
  }
  return true;
}
