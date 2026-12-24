// Was an der eigenen Strecke steht. Oberleitung: Die Bundeskarte nennt zu jedem Gleis, ob es elektrifiziert ist, die Masten setzen wir im üblichen Abstand.
// Signale, Geschwindigkeits- und Kilometertafeln: echte Standorte aus OpenStreetMap (ODbL), geholt über Overpass.
export const STUECK = 6000, MAST = 60; // Meter Strecke je Abfrage, Abstand der Masten
const RAND = 2.4, HOCH = 5.3; // so weit neben der Gleismitte steht ein Signal, so hoch hängt der Fahrdraht

const zahl = (t) => { const n = parseInt(t, 10); return n > 0 && n % 10 === 0 ? String(n / 10) : null; };
/** Aus den Angaben eines Punktes wird ein Ding zum Aufstellen, null wenn wir es nicht zeichnen. */
export function deuten(t) {
  if (t.railway === 'milestone') { const [, a, b] = /^(\d+)(?:[.,](\d))?/.exec(t['railway:position'] ?? t['railway:position:exact'] ?? '') ?? []; return a ? { art: 'km', text: [a, b ?? '0'] } : null; }
  const s = (k) => t[`railway:signal:${k}`], vor = !s('main') && !s('combined');
  if (!vor || s('distant')) return { art: vor ? 'vor' : 'haupt', form: s(vor ? 'distant:form' : s('main') ? 'main:form' : 'combined:form') === 'semaphore' };
  const lf7 = s('speed_limit') === 'DE-ESO:lf7' && zahl(s('speed_limit:speed')), lf6 = s('speed_limit_distant') === 'DE-ESO:lf6' && zahl(s('speed_limit_distant:speed'));
  if (lf7) return { art: 'lf7', text: [lf7] };
  if (lf6) return { art: 'lf6', text: [lf6] };
  return s('stop') === 'DE-ESO:ne5' ? { art: 'halt', text: ['H'] } : null;
}
/** Antwort von Overpass zu Dingen mit Ort. `r` ist die Richtung [Ost, Nord], in der ein Zug fährt, für den das Signal gilt, null bei Kilometertafeln. */
export function auswerten(elemente) {
  const wege = elemente.filter((e) => e.type === 'way' && e.geometry), aus = [];
  for (const e of elemente) {
    const ding = e.type === 'node' && e.tags && deuten(e.tags); if (!ding) continue;
    let r = null;
    if (ding.art !== 'km') {
      const w = wege.find((x) => x.nodes.includes(e.id)); if (!w) continue; // steht nicht auf einem Gleis, die Richtung ist unbekannt
      const i = w.nodes.indexOf(e.id), a = w.geometry[Math.max(0, i - 1)], b = w.geometry[Math.min(w.geometry.length - 1, i + 1)], v = e.tags['railway:signal:direction'] === 'backward' ? -1 : 1;
      const x = (b.lon - a.lon) * Math.cos((e.lat * Math.PI) / 180) * v, y = (b.lat - a.lat) * v, n = Math.hypot(x, y); if (!n) continue;
      r = [x / n, y / n];
    }
    aus.push({ ...ding, lat: e.lat, lon: e.lon, r, links: e.tags['railway:signal:position'] === 'left' });
  }
  return aus;
}
/** Zu welchem Streckenmeter ein Ding gehört, wie weit rechts der Fahrtlinie es liegt (`q`) und ob es für die eigene Richtung gilt (`mit`: 1, -1, bei Tafeln 0). `proben`: Punkte alle `je` Meter ab Meter `m0`. */
export function einordnen(dinge, proben, m0, je) {
  const k = 111320, c = Math.cos((proben[0].lat * Math.PI) / 180) * k, p = proben.map((q) => [q.lon * c, q.lat * k]);
  return dinge.flatMap((d) => {
    const x = d.lon * c, y = d.lat * k; let i = 0, best = Infinity; p.forEach((q, j) => { const w = Math.hypot(q[0] - x, q[1] - y); if (w < best) { best = w; i = j; } });
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = [(b[0] - a[0]) / n, (b[1] - a[1]) / n], v = [x - p[i][0], y - p[i][1]];
    const cos = d.r ? d.r[0] * t[0] + d.r[1] * t[1] : 1; if (Math.abs(cos) < 0.8 || best > 40) return []; // gehört zu einem Gleis, das quer liegt
    return [{ ...d, m: m0 + i * je + v[0] * t[0] + v[1] * t[1], q: v[0] * t[1] - v[1] * t[0], mit: d.r ? Math.sign(cos) : 0 }];
  });
}
/** Dinge entlang einer Punktfolge laden. Sie ändern sich selten, darum liegt die fertige Liste 30 Tage im Speicher des Browsers. */
export async function dingeHolen(punkte) {
  const f = (q) => `${q.lat.toFixed(5)},${q.lon.toFixed(5)}`, linie = punkte.map(f).join(','), key = `https://bahnrand.invalid/1/${f(punkte[0])}/${f(punkte[punkte.length >> 1])}/${f(punkte.at(-1))}`;
  const lager = await globalThis.caches?.open('bahnrand').catch(() => null), alt = await lager?.match(key), stand = alt && await alt.json();
  if (stand && Date.now() - stand.t < 30 * 864e5) return stand.dinge;
  const data = `[out:json][timeout:20];node(around:25,${linie})[railway~"^(signal|milestone)$"]->.n;.n out body;way(bn.n)[railway=rail];out skel geom;`;
  try {
    const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data }), signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error(`OpenStreetMap meldet ${r.status}`);
    const j = await r.json(); if (j.remark) throw new Error(j.remark); // Overpass bricht mit 200 und einem Hinweis ab
    const dinge = auswerten(j.elements);
    if (lager) { const alle = await lager.keys(); await Promise.all(alle.slice(0, Math.max(0, alle.length - 80)).map((x) => lager.delete(x))); await lager.put(key, new Response(JSON.stringify({ t: Date.now(), dinge }))).catch(() => {}); }
    return dinge;
  } catch (e) { if (stand) return stand.dinge; throw e; }
}

/** Wo die Gleise eine Linie quer zur Strecke schneiden: Abstände in Metern, rechts positiv, `o` Mitte, `t` Fahrtrichtung [x, y], y zeigt nach Süden. */
export function querschnitt(o, t, linien, weit = 45) {
  const aus = [];
  for (const { l, strom } of linien) for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]].map(([x, y]) => [(x - o[0]) * t[0] + (y - o[1]) * t[1], (y - o[1]) * t[0] - (x - o[0]) * t[1]]);
    if (a[0] > 0 === b[0] > 0 || Math.abs(b[0] - a[0]) < 0.9 * Math.hypot(b[0] - a[0], b[1] - a[1])) continue;
    const q = a[1] - (a[0] * (b[1] - a[1])) / (b[0] - a[0]); if (Math.abs(q) < weit) aus.push({ q, strom });
  }
  return einmal(aus);
}
/** Der Reihe nach und jedes Gleis nur einmal: Manche stehen doppelt in der Karte oder in zwei Kacheln. */
export const einmal = (l) => l.sort((a, b) => a.q - b.q).filter((x, i) => !(i && x.q - l[i - 1].q < 1.5));
/** Gleise mit Oberleitung, die sich Masten teilen: bis neun Meter auseinander. */
export function gruppen(schnitt) {
  const aus = []; for (const x of schnitt) if (x.strom) { if (aus.length && x.q - aus.at(-1).at(-1) < 9) aus.at(-1).push(x.q); else aus.push([x.q]); } return aus;
}

// ---------- Zeichnen ----------
/** Stab zwischen zwei Punkten, `b` breit; flach reicht für Drähte. */
function stab(w, a, b, d, f, flach) {
  const v = b.map((x, i) => x - a[i]), n = Math.hypot(...v) || 1, h = Math.abs(v[1]) / n > 0.9 ? [1, 0, 0] : [0, 1, 0], kreuz = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const s = kreuz(v, h), sn = Math.hypot(...s), S = s.map((x) => (x / sn) * (d / 2)), T = kreuz(S, v).map((x) => x / n), e = (p, i, j) => p.map((x, k) => x + S[k] * i + T[k] * j);
  const flaeche = (i, j, k, l) => { const A = e(a, i, j), B = e(a, k, l), C = e(b, k, l), D = e(b, i, j); w.drei(A, B, C, f); w.drei(A, C, D, f); };
  if (flach) { flaeche(1, 0, -1, 0); flaeche(0, 1, 0, -1); } else { flaeche(1, 1, -1, 1); flaeche(-1, 1, -1, -1); flaeche(-1, -1, 1, -1); flaeche(1, -1, 1, 1); }
}
/** Oberleitung über ein Stück Strecke. `schnitte`: { o, t, g } je Mastreihe mit g aus gruppen(), Punkte in Metern der Gruppe. */
export function leitung(w, schnitte, farbe) {
  const p = ({ o, t }, q, y) => [o[0] - t[1] * q, y, o[1] + t[0] * q];
  schnitte.forEach((x, i) => {
    const vor = schnitte[i + 1];
    if (vor || schnitte.length === 1) for (const g of x.g) { // die letzte Reihe gehört schon dem nächsten Stück
      const [a, b] = [g[0] - 2.9, g.at(-1) + 2.9], mast = (q) => stab(w, p(x, q, 0), p(x, q, 8), 0.24, farbe);
      if (g.length > 2) { mast(a); mast(b); stab(w, p(x, a, 7.7), p(x, b, 7.7), 0.24, farbe); for (const q of g) stab(w, p(x, q, 7.7), p(x, q, HOCH), 0.09, farbe, true); }
      else for (const [q, m] of g.length === 2 ? [[g[0], a], [g[1], b]] : [[g[0], b]]) { mast(m); stab(w, p(x, m, 7.5), p(x, q, 7.1), 0.1, farbe, true); stab(w, p(x, m, 6.1), p(x, q, 7.1), 0.09, farbe, true); stab(w, p(x, m, 6.1), p(x, q, HOCH), 0.08, farbe, true); }
    }
    if (vor) for (const q of x.g.flat()) {
      const z = vor.g.flat().reduce((a, b) => (Math.abs(b - q) < Math.abs(a - q) ? b : a), Infinity); if (Math.abs(z - q) > 3) continue;
      const bei = (s, y) => { const A = p(x, q, y), B = p(vor, z, y); return [A[0] + (B[0] - A[0]) * s, y, A[2] + (B[2] - A[2]) * s]; }, seil = (s) => 7.1 - 1.05 * 4 * s * (1 - s);
      stab(w, bei(0, HOCH), bei(1, HOCH), 0.07, farbe, true);
      for (let k = 0; k < 6; k++) { stab(w, bei(k / 6, seil(k / 6)), bei((k + 1) / 6, seil((k + 1) / 6)), 0.06, farbe, true); if (k) stab(w, bei(k / 6, HOCH), bei(k / 6, seil(k / 6)), 0.035, farbe, true); }
    }
  });
}
/** Neben welchem Gleis ein Ding steht, als Abstand zur Fahrtlinie: Karte und OpenStreetMap liegen oft ein paar Meter auseinander. */
export function aufstellort(d, schnitt) {
  const o = schnitt.reduce((a, x) => (Math.abs(x.q - d.q) < Math.abs(a - d.q) ? x.q : a), Infinity), gleis = Math.abs(o - d.q) < 7 ? o : d.q;
  return gleis + RAND * (d.mit ? d.mit * (d.links ? -1 : 1) : d.q < gleis ? -1 : 1);
}
/** Ein Signal oder eine Tafel. `x` ist { o Fußpunkt, t Fahrtrichtung, für die es gilt }, `F` Farben, `w.marke` heißt: behält auch in der Zeichnung seine Farbe, `w.lampe` [Streckenmeter, Hauptsignal]: der Shader wählt die Lampenfarbe. `schrift` sammelt Ziffern. */
export function ding(w, schrift, d, { o, t }, F) {
  const p = (l, q, y) => [o[0] + t[0] * l - t[1] * q, y, o[1] + t[1] * l + t[0] * q]; // l voraus, q nach rechts; vorn ist, wo der Zug herkommt
  const platte = (b, y0, y1, l, f, dreieck) => { const e = [p(l, -b, y1), p(l, b, y1), p(l, b, y0), p(l, -b, y0)]; if (dreieck) return w.drei(p(l, -b, y1), p(l, 0, y0), p(l, b, y1), f); w.drei(e[0], e[3], e[2], f); w.drei(e[0], e[2], e[1], f); };
  const zeile = (text, y, h, l, s = 1) => { const n = text.length, b = h * 0.62; [...text].forEach((z, i) => { const x = (i - n / 2) * b; schrift.push({ z, o, e: [p(l, s * x, y + h), p(l, s * x, y), p(l, s * (x + b), y), p(l, s * (x + b), y + h)] }); }); };
  const kasten = (b, y0, y1, t0, f) => { stab(w, p(0, 0, y0), p(0, 0, y1), 0.12, f); platte(b, y0, y1, -t0, f); platte(b, y0, y1, t0, f); for (const s of [-b, b]) { const a = [p(-t0, s, y0), p(t0, s, y0), p(t0, s, y1), p(-t0, s, y1)]; w.drei(a[0], a[1], a[2], f); w.drei(a[0], a[2], a[3], f); } };
  w.fuss = o; // um diesen Punkt dreht der Shader Schilder in der Seitenansicht zum Betrachter
  if (d.art === 'haupt' || d.art === 'vor') {
    const haupt = d.art === 'haupt', H = haupt ? 5.6 : 3.9, h = haupt ? 1.9 : 1.3; w.marke = false; stab(w, p(0, 0, 0), p(0, 0, H), 0.18, F.mast); w.marke = true;
    if (haupt) [F.weiss, F.rot, F.weiss].forEach((f, i) => { platte(0.17, 1.9 + i * 0.45, 2.33 + i * 0.45, -0.12, f); });
    if (d.form && haupt) { stab(w, p(-0.15, 0, H), p(-0.15, 1.3, H + 1.3), 0.3, F.rot); return; } // Formsignal: Flügel schräg nach oben heißt Fahrt
    if (d.form) { platte(0.55, H - 0.4, H + 0.7, -0.1, F.gelb); return; }
    kasten(haupt ? 0.55 : 0.5, H - 0.3, H - 0.3 + h, 0.16, F.schwarz);
    w.lampe = d.mit > 0 ? [d.m, haupt ? 1 : 0] : null; const y = H - 0.3 + h * 0.62; if (w.lampe) { stab(w, p(-0.5, 0, y), p(-0.1, 0, y), 0.36, F.weiss); platte(0.18, y - 0.18, y + 0.18, -0.5, F.weiss); } w.lampe = null;
    return;
  }
  w.marke = false; stab(w, p(0, 0, 0), p(0, 0, d.art === 'km' ? 2.7 : 3), 0.12, F.mast); w.marke = true;
  if (d.art === 'km') { for (const s of [-1, 1]) { platte(0.45, 1.9, 3, s * 0.08, F.weiss); zeile(d.text[0], 2.45, 0.5, s * 0.11, -s); zeile(d.text[1], 1.95, 0.45, s * 0.11, -s); } return; }
  if (d.art === 'lf6') { platte(0.85, 2.3, 3.8, -0.08, F.gelb, true); zeile(d.text[0], 3.1, 0.6, -0.11); return; }
  platte(0.5, 2.6, 3.8, -0.08, F.weiss); zeile(d.text[0], 2.85, 0.7, -0.11);
}
export const ZEICHEN = '0123456789H';
