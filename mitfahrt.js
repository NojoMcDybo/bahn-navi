// Sitzt man wirklich im Zug? Vergleicht den Weg des Handys mit den Strecken der Züge. Reine Rechnung, ohne Browser und Netz.
// Der Fahrplandienst nennt Abfahrten nur als Vorhersage. Deshalb zählt für „ist weg“ nie die Uhrzeit allein, sondern nur Bewegung oder eine Antwort.
import { meter, meterZurZeit, polylinie, punktBei, verbinden } from './kern.js';
import { flotte } from './flotte.js';

const MIN = 60000, FENSTER = 3 * MIN, FRISCH = 45000; // so weit zurück wird verglichen, so alt darf der letzte Standort sein
export const GROB = 200; // Meter, ungenauere Standorte zählen nicht
const NEBEN = 60, AM_HALT = 300; // Meter: so weit neben der Linie gilt noch als darauf, so nah als am Bahnhof
const FAHRT = 5, SCHNELL = 100; // m/s: schneller ist niemand zu Fuß, schneller fährt kein Zug
const FRAGEN_AB = 3, RUHE = 10 * MIN; // Minuten nach der gemeldeten Abfahrt, Pause nach einem „Ja“

const weit = (q) => NEBEN + q.genau;
/** Alle Stellen der Strecke, an denen der Punkt liegen kann. Nach einem Kopfbahnhof führt dieselbe Strecke zurück, dann sind es zwei. */
function stellen(str, q, breit) {
  const ky = 111195, kx = ky * Math.cos((q.lat * Math.PI) / 180), aus = []; let best = null, vor = [0, 0];
  for (let i = 1; i < str.p.length; i++) {
    const a = str.p[i - 1], b = str.p[i], x = (a.lon - q.lon) * kx, y = (a.lat - q.lat) * ky, dx = (b.lon - a.lon) * kx, dy = (b.lat - a.lat) * ky;
    const u = Math.min(1, Math.max(0, -(x * dx + y * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(x + dx * u, y + dy * u);
    if (best && dx * vor[0] + dy * vor[1] < 0) { aus.push(best); best = null; } vor = [dx, dy]; // hier wendet der Zug
    if (d > breit) { if (best) aus.push(best); best = null; } else if (!best || d < best.d) best = { d, m: str.s[i - 1] + (str.s[i] - str.s[i - 1]) * u };
  }
  return best ? [...aus, best] : aus;
}
/** Wann der Zug laut Plan an diesem Meter ist, die Umkehrung von meterZurZeit. */
export function zeitBei(plan, m) {
  const i = plan.findIndex((h, j) => j > 0 && m <= h.m); if (m <= plan[0].m) return plan[0].ab; if (i < 0) return plan.at(-1).an;
  let a = plan[i - 1].ab, b = plan[i].an;
  while (b - a > 1000) { const c = (a + b) / 2; if (meterZurZeit(plan, c) < m) a = c; else b = c; }
  return (a + b) / 2;
}
/** Wie viel später als gemeldet man an diesem Meter ist. Am Bahnsteig passt jede Zeit zwischen Ankunft und Abfahrt. */
function verzugBei(plan, m, t) {
  const h = plan.find((x) => Math.abs(x.m - m) < AM_HALT);
  return h ? t - Math.min(Math.max(t, h.an), h.ab) : t - zeitBei(plan, m);
}
const schon = new WeakMap(); // Jeder Standort wird minutenlang bei jedem Schritt wieder gebraucht
function gemerkt(str, q) {
  let je = schon.get(q); if (!je) schon.set(q, (je = new WeakMap()));
  return je.get(str) ?? je.set(str, stellen(str, q, weit(q))).get(str);
}
/** Mögliche Wege des Handys auf einer Strecke, vom letzten Standort rückwärts verfolgt. `weg` sind Meter in Fahrtrichtung, negativ heißt Gegenrichtung. */
function wege(spur, str) {
  const l = spur.map((q) => gemerkt(str, q));
  return l.at(-1).map((e) => {
    const kette = [{ q: spur.at(-1), ...e }]; let c = kette[0];
    for (let j = spur.length - 2; j >= 0; j--) {
      const fern = (x) => Math.abs(x.m - c.m) * (x.m > c.m + 30 ? 3 : 1), n = l[j].reduce((a, b) => (!a || fern(b) < fern(a) ? b : a), null); // Züge kommen von hinten
      if (n && Math.abs(n.m - c.m) <= ((c.q.t - spur[j].t) / 1000) * SCHNELL + 300) kette.push((c = { q: spur[j], ...n }));
    }
    return { m: e.m, kette, weg: e.m - c.m, luft: meter(c.q, spur.at(-1)) };
  }).filter((w) => w.kette.length >= spur.length * 0.8);
}
/** Wie gut der Weg des Handys zu einem Zug passt, `null` wenn gar nicht. `spaet` ist, wie viel später als gemeldet man dort ist (ms). Kleine `kosten` heißen: passt. */
export function passung(spur, z) {
  let best = null;
  for (const { m, kette, weg, luft } of wege(spur, z.str)) {
    if (weg < luft * 0.6) continue;
    const verzug = (k) => verzugBei(z.plan, k.m, k.q.t), spaet = verzug(kette[0]), erst = kette.findLast((k) => z.plan.every((h) => Math.abs(h.m - k.m) > AM_HALT)); // am Bahnsteig wächst der Verzug von selbst
    const kosten = kette.reduce((s, k) => s + k.d, 0) / kette.length / 40 + (Math.abs(spaet) / MIN) * (spaet < 0 ? 1 : 0.5) + (erst ? Math.abs(spaet - verzug(erst)) / MIN : 0);
    if (!best || kosten < best.kosten) best = { m, weg, spaet, kosten };
  }
  return best;
}
/** Antwort von map/trips -> Züge zum Vergleichen, gleiche Form wie `fahrplan`, dazu ID und Name. */
export const kandidaten = (antwort) => [...flotte(antwort).values()].flatMap((z) => verbinden(z.teile.map((q) => ({ p: polylinie(q.linie, q.stellen), ab: q.ab, an: q.an }))).filter((v) => v.str.laenge > 0).map(({ str, plan }) => ({ id: z.id, name: z.name, str, plan })));

/** Der Zug, in dem man am ehesten sitzt. `sicher` nur, wenn kein anderer fast genauso gut passt. */
function waehle(spur, andere) {
  const alle = andere.map((zug) => ({ zug, p: passung(spur, zug) })).filter(({ p }) => p && p.weg >= 500 && p.spaet > -3 * MIN && p.spaet < 15 * MIN).sort((a, b) => a.p.kosten - b.p.kosten);
  const [a] = alle, b = alle.find((x) => x.zug.name !== a.zug.name); // derselbe Zug kann aus zwei Quellen doppelt da sein
  return a ? { zug: a.zug, zweiter: b && b.p.kosten - a.p.kosten < 1.5 ? b.zug : null, kosten: a.p.kosten, sicher: a.p.kosten < 4 && !(b && b.p.kosten - a.p.kosten < 1.5) } : null;
}

/**
 * Was gerade los ist. `spur`: Standorte { t, lat, lon, genau }, alt nach neu. `eigener`: { id, str, plan } oder null. `merk` kommt aus der vorigen Antwort zurück:
 * `drin` man saß schon im Zug, `stand` man stand bei der Abfahrt am Bahnhof, `amHalt` man war seit der letzten Fahrt an einem Halt, `ja` wann man bestätigt hat, `nicht` abgelehnte Züge.
 * `art`: unklar (grund), bahnhof (Zug kommt noch), steht (müsste weg sein, man ist noch da), zug (sitzt drin), anderer (anderer Zug), abseits (fährt, aber nicht auf der Strecke), raus.
 * `suchen` heißt: Die Züge der Umgebung würden helfen.
 */
export function lage({ spur, eigener, andere = [], jetzt, merk = {} }) {
  const gut = spur.filter((q) => q.genau <= GROB && jetzt - q.t < FENSTER), hier = gut.at(-1);
  const aus = (art, mehr = {}, neu = {}) => ({ art, ...mehr, merk: { ...merk, ...neu } }), fragen = jetzt - (merk.ja ?? -Infinity) > RUHE;
  if (!hier || jetzt - hier.t > FRISCH) return aus('unklar', { grund: 'empfang' });
  const kurz = gut.filter((q) => hier.t - q.t <= MIN), sek = (hier.t - kurz[0].t) / 1000, luft = meter(kurz[0], hier);
  if (kurz.length < 3 || sek < 20) return aus('unklar', { grund: 'anlauf' });
  if (kurz.some((q, i) => i && meter(kurz[i - 1], q) > ((q.t - kurz[i - 1].t) / 1000) * SCHNELL + kurz[i - 1].genau + q.genau)) return aus('unklar', { grund: 'anlauf' }); // Standort springt
  const faehrt = luft / sek > FAHRT && luft > kurz[0].genau + hier.genau, fremde = andere.filter((z) => z.id !== eigener?.id && !merk.nicht?.includes(z.id));
  const fremd = () => { const w = waehle(gut, fremde); return w && aus('anderer', w); };
  if (!eigener) return (faehrt && fremd()) || aus('unklar', { grund: faehrt ? 'suche' : 'wartet', suchen: faehrt });

  const letzte = gut.slice(-3), neben = (extra) => letzte.every((q) => !stellen(eigener.str, q, weit(q) + extra).length);
  if (faehrt) {
    merk = { ...merk, amHalt: false };
    const p = passung(gut, eigener);
    if (p && p.weg >= 300) {
      const krumm = fragen && (p.spaet < -3 * MIN || p.spaet > 6 * MIN), w = krumm ? waehle(gut, fremde) : null; // gleiche Strecke, aber vielleicht der Zug davor oder danach
      if (w && w.kosten + 2 < p.kosten) return aus('anderer', { ...w, sicher: false });
      return aus('zug', { m: p.m, spaet: p.spaet, suchen: krumm }, { drin: true });
    }
    const w = wege(gut, eigener.str), rueck = !p && luft > 500 && w.length > 0 && w.every((x) => x.weg < -0.6 * x.luft); // auf der Strecke, aber in Gegenrichtung
    if (neben(0) || rueck) return fremd() || aus(fragen && (merk.drin || merk.stand) ? 'abseits' : 'unklar', { grund: 'suche', suchen: true });
    return aus('unklar', { grund: 'anlauf' });
  }
  const [nah] = eigener.plan.map((h, i) => ({ h, i, d: meter(punktBei(eigener.str, h.m), hier) })).sort((a, b) => a.d - b.d);
  if (nah.d < AM_HALT + hier.genau) {
    merk = { ...merk, amHalt: true };
    const { h, i } = nah, seit = (jetzt - h.ab) / MIN, eben = kurz.findLast((q) => hier.t - q.t >= 15000), rollt = eben && meter(eben, hier) > ((hier.t - eben.t) / 1000) * 2.5 + hier.genau; // fährt gerade an
    if (i === eigener.plan.length - 1 && merk.drin && fragen) return aus('raus');
    if (seit < 1) return merk.drin ? aus('zug', { m: h.m, spaet: 0 }) : aus('bahnhof', { halt: h });
    return aus('steht', { halt: h, m: h.m, seit: Math.floor(seit), spaet: jetzt - h.ab, fragen: fragen && !rollt && seit >= FRAGEN_AB }, { stand: true });
  }
  const [s] = stellen(eigener.str, hier, weit(hier)).map((x) => ({ m: x.m, spaet: verzugBei(eigener.plan, x.m, hier.t) })).sort((a, b) => Math.abs(a.spaet) - Math.abs(b.spaet));
  if (s && merk.drin) return aus('zug', { ...s, fragen: fragen && s.spaet > 8 * MIN }); // Halt auf freier Strecke
  if ((merk.drin || merk.stand) && fragen && neben(90)) return aus(merk.amHalt ? 'raus' : 'abseits'); // aussteigen kann man nur am Halt, sonst steht ein umgeleiteter Zug
  return aus('unklar', { grund: merk.drin || merk.stand ? 'anlauf' : 'wartet' });
}

/** Wie viel Verspätung der Standort sicher zeigt (ms). Zwischen zwei Halten ist die gemeldete Lage nur geschätzt, auf langen Abschnitten entsprechend gröber. Früher als gemeldet zählt nicht, das kann der Zug wieder verlieren. */
export function korrektur(l, plan) {
  if (l?.art !== 'zug' && l?.art !== 'steht') return 0;
  const i = Math.max(1, plan.findIndex((h) => h.m >= l.m)), dauer = plan[i].an - plan[i - 1].ab;
  return l.spaet >= Math.max(2 * MIN, l.art === 'steht' ? 0 : dauer * 0.1) ? l.spaet : 0;
}
/** Antwort von v6/trip mit den Zeiten, die zum Standort passen: Halte voraus rücken um `spaet` nach hinten, Halte hinter einem sind vorbei. */
export function anpassen(trip, plan, m, spaet, jetzt) {
  const leg = trip.legs[0]; let i = 0;
  const neu = (h) => {
    if (h.cancelled) return h;
    const s = plan[i++].m, plus = (t) => t && new Date(new Date(t).getTime() + spaet).toISOString();
    if (s > m + AM_HALT) return { ...h, arrival: plus(h.arrival), departure: plus(h.departure) };
    return h.arrival && new Date(h.arrival) > jetzt && s < m - AM_HALT ? { ...h, arrival: new Date(jetzt).toISOString() } : h;
  };
  return { ...trip, legs: [{ ...leg, from: neu(leg.from), intermediateStops: (leg.intermediateStops ?? []).map(neu), to: neu(leg.to) }, ...trip.legs.slice(1)] };
}
