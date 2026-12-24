import test from 'node:test';
import assert from 'node:assert/strict';
import { lage, zeitBei, korrektur, anpassen, kandidaten } from './mitfahrt.js';
import { strecke, punktBei, meterZurZeit, naechsteHalte, fahrplan } from './kern.js';

// ---------- Simulierte Fahrten ----------
const MIN = 60000, T0 = Date.UTC(2026, 11, 22, 12), O = { lat: 51.68, lon: 7.8 };
const ort = (x, y) => ({ lat: O.lat + y / 111195, lon: O.lon + x / (111195 * Math.cos((O.lat * Math.PI) / 180)) });
/** Zufall mit Startwert, damit jeder Lauf gleich ist */
const zufall = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Strecke nach Osten mit leichtem Bogen, bei `ab` Metern biegt sie um `steil` nach Norden ab */
const linie = (laenge, { ab = Infinity, steil = 0, richtung = 1 } = {}) => strecke(Array.from({ length: laenge / 200 + 1 }, (_, i) => { const x = i * 200; return ort(x * richtung, 400 * Math.sin(x / 9000) + Math.max(0, x - ab) * steil); }));
/** Halte [Meter, Ankunft, Abfahrt] in Minuten nach T0 */
const plan = (...h) => h.map(([m, an, ab], i) => ({ name: `Halt ${i}`, m, an: T0 + an * MIN, ab: T0 + (ab ?? an) * MIN }));
const HALTE = [[0, -5, 0], [12000, 8, 10], [25000, 19, 21], [40000, 32]];
const spaeter = (p, min, ab = 0) => p.map((h, i) => ({ ...h, an: i > ab ? h.an + min * MIN : h.an, ab: i >= ab ? h.ab + min * MIN : h.ab }));

/** Spielt eine Fahrt durch: `wo(t)` ist der wahre Ort. Gibt alle Lagen mit Zeit zurück. */
function spiele({ wo, von, bis, eigener, andere = [], fehler = 12, seed = 1, merk = {}, tunnel = () => false }) {
  const z = zufall(seed), g = () => Math.sqrt(-2 * Math.log(z() || 1e-9)) * Math.cos(2 * Math.PI * z()), spur = [], aus = [];
  for (let t = T0 + von * MIN; t <= T0 + bis * MIN; t += 5000) {
    if (!tunnel((t - T0) / MIN)) { const q = wo(t), k = 1 / 111195; spur.push({ t, lat: q.lat + g() * fehler * k, lon: q.lon + g() * fehler * k * 1.6, genau: fehler * 1.5 }); }
    const l = lage({ spur, eigener, andere, jetzt: t, merk }); merk = l.merk; aus.push({ ...l, min: (t - T0) / MIN });
  }
  return aus;
}
const mitZug = (str, p) => (t) => punktBei(str, meterZurZeit(p, t));
const arten = (l) => [...new Set(l.map((x) => x.art))];
const re7 = { id: 're7', name: 'RE7', str: linie(40000), plan: plan(...HALTE) };
const gegen = { id: 're7b', name: 'RE7 zurück', str: strecke([...linie(40000).p].reverse()), plan: plan([0, -30], [40000, 6]) };
const abzweig = { id: 'rb69', name: 'RB69', str: linie(40000, { ab: 5000, steil: 0.4 }), plan: plan([0, -3, 1], [16000, 13, 14], [40000, 34]) };
const west = { id: 're1', name: 'RE1', str: linie(40000, { richtung: -1 }), plan: plan([0, -3, 1], [15000, 12, 13], [40000, 34]) };
const alle = [re7, gegen, abzweig, west];

test('im eigenen Zug: nie eine falsche Behauptung, auch bei langem Halt, schlechtem Empfang und Tunnel', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const z = zufall(seed * 77), halt = Math.floor(z() * 3), min = Math.round(z() * 12), fehler = 5 + z() * 60, loch = 3 + z() * 20;
    const l = spiele({ wo: mitZug(re7.str, spaeter(re7.plan, min, halt)), von: -2, bis: 31 + min, eigener: re7, andere: alle, fehler, seed, tunnel: (m) => m > loch && m < loch + 4 });
    const falsch = l.filter((x) => ['anderer', 'raus', 'abseits'].includes(x.art));
    assert.deepEqual(falsch.map((x) => [x.min, x.art]), [], `Startwert ${seed}: ${min} min länger an Halt ${halt}, Fehler ${Math.round(fehler)} m`);
    assert.ok(l.some((x) => x.art === 'zug'), `Startwert ${seed}`);
  }
});

test('Zug steht zwei Minuten länger als gemeldet: keine Rückfrage, danach stimmt die gemessene Verspätung', () => {
  const l = spiele({ wo: mitZug(re7.str, spaeter(re7.plan, 2.5)), von: -1, bis: 9, eigener: re7 });
  assert.ok(l.some((x) => x.art === 'steht')); assert.ok(l.every((x) => !x.fragen));
  const { m, spaet } = l.filter((x) => x.art === 'zug').at(-1); assert.ok(m > 8000); assert.ok(Math.abs(spaet / MIN - 2.5) < 0.6, `${spaet / MIN}`);
});

test('Zug fährt ohne einen ab: erst Rückfrage, nie von allein eine Behauptung, nach „Ja“ ist Ruhe', () => {
  const p = { wo: () => ort(20, 15), von: -2, bis: 9, eigener: re7, andere: alle }, l = spiele(p);
  assert.deepEqual(arten(l), ['unklar', 'bahnhof', 'steht']);
  const erste = l.find((x) => x.fragen); assert.ok(erste.min >= 3 && erste.min < 3.5, `${erste.min}`);
  assert.ok(spiele({ ...p, merk: { ja: T0 + MIN } }).every((x) => !x.fragen));
});

test('verpasst und zu Fuß weg vom Gleis: raus, ohne Antwort', () => {
  const l = spiele({ wo: (t) => ort(20, Math.max(0, (t - T0) / 1000 - 90) * 1.3), von: -2, bis: 14, eigener: re7, andere: alle });
  assert.equal(l.at(-1).art, 'raus'); assert.ok(l.every((x) => x.art !== 'anderer'));
});

test('auf dem Weg zum Bahnhof und zu Hause neben dem Gleis wird nichts behauptet', () => {
  const weg = spiele({ wo: (t) => ort(0, Math.max(0, 900 - ((t - T0) / 1000 + 900) * 1.3)), von: -15, bis: -1, eigener: re7, andere: alle });
  assert.deepEqual(arten(weg), ['unklar', 'bahnhof']);
  assert.deepEqual(arten(spiele({ wo: () => ort(6000, 260), von: -10, bis: 20, eigener: re7, andere: alle })), ['unklar']);
});

test('falscher Zug: Gegenrichtung und Abzweig werden sicher erkannt, auch wenn er später fährt als gemeldet', () => {
  for (const [zug, spaetestens] of [[west, 3], [abzweig, 6.5]]) for (const min of [0, 4]) for (let seed = 1; seed <= 10; seed++) {
    const l = spiele({ wo: mitZug(zug.str, spaeter(zug.plan, min)), von: -2, bis: 12 + min, eigener: re7, andere: alle, seed, fehler: 8 + seed * 3 }), da = l.find((x) => x.art === 'anderer');
    assert.ok(da?.sicher && da.zug.id === zug.id, `${zug.name} +${min}: ${JSON.stringify(da?.zug.name)}`);
    assert.ok(da.min <= 1 + min + spaetestens, `${zug.name} +${min} erst nach ${da.min}`);
  }
});

test('Zug kurz danach auf derselben Strecke: es wird gefragt, nicht behauptet', () => {
  const re6 = { id: 're6', name: 'RE6', str: re7.str, plan: spaeter(re7.plan, 9) };
  const l = spiele({ wo: mitZug(re6.str, re6.plan), von: -2, bis: 16, eigener: re7, andere: [...alle, re6] }).filter((x) => x.art === 'anderer');
  assert.ok(l.length); assert.ok(l.every((x) => x.zug.id === 're6' && !x.sicher));
});

test('zwei Züge zur selben Zeit auf derselben Strecke bleiben offen, derselbe Zug aus zwei Quellen nicht', () => {
  const doppelt = (name) => spiele({ wo: mitZug(west.str, west.plan), von: 0, bis: 6, eigener: null, andere: [west, { ...west, id: 'x', name }] }).filter((x) => x.art === 'anderer');
  assert.ok(doppelt('RB89').every((x) => !x.sicher && x.zweiter)); assert.ok(doppelt('RE1').at(-1).sicher);
  assert.ok(spiele({ wo: mitZug(west.str, west.plan), von: 0, bis: 6, eigener: null, andere: [west], merk: { nicht: ['re1'] } }).every((x) => x.art === 'unklar'));
});

test('ausgestiegen und weggegangen: raus, am letzten Halt sofort', () => {
  const zu = (halt) => (t) => { const h = re7.plan[halt], seit = (t - h.an) / 1000; return seit < 0 ? mitZug(re7.str, re7.plan)(t) : ort(h.m, 400 * Math.sin(h.m / 9000) + seit * 1.2); };
  const l = spiele({ wo: zu(1), von: 1, bis: 20, eigener: re7, andere: alle }); assert.equal(l.at(-1).art, 'raus'); assert.ok(l.find((x) => x.art === 'raus').min > 8);
  const ende = spiele({ wo: zu(3), von: 25, bis: 34, eigener: re7, andere: alle }).find((x) => x.art === 'raus'); assert.ok(ende.min < 33.7, `${ende.min}`);
});

test('Umleitung ohne passenden Zug: Rückfrage statt neuer Route, nach „Ja“ Ruhe', () => {
  const p = { wo: mitZug(abzweig.str, abzweig.plan), von: 0, bis: 12, eigener: re7, andere: [re7], merk: { drin: true } };
  assert.equal(spiele(p).at(-1).art, 'abseits'); assert.ok(spiele({ ...p, merk: { drin: true, ja: T0 + 5 * MIN } }).every((x) => x.art !== 'abseits'));
});

test('umgeleiteter Zug bleibt neben der Strecke stehen: Rückfrage, nie von allein raus', () => {
  const l = spiele({ wo: (t) => mitZug(abzweig.str, abzweig.plan)(Math.min(t, T0 + 9 * MIN)), von: -1, bis: 16, eigener: re7, andere: [], merk: { drin: true } });
  assert.equal(l.at(-1).art, 'abseits'); assert.ok(l.every((x) => x.art !== 'raus'));
});

test('Kopfbahnhof: auf dem Rückweg über dieselbe Strecke bleibt es der eigene Zug', () => {
  const hin = linie(12000).p, z = { id: 'ice', name: 'ICE', str: strecke([...hin, ...[...hin].reverse().slice(1)]), plan: plan([0, -2, 0], [12000, 7, 11], [24000, 18]) };
  const l = spiele({ wo: mitZug(z.str, z.plan), von: 0, bis: 17, eigener: z, andere: alle }); assert.ok(l.every((x) => ['unklar', 'bahnhof', 'zug', 'steht'].includes(x.art)), arten(l).join());
  assert.ok(Math.abs(l.at(-1).m - meterZurZeit(z.plan, T0 + 17 * MIN)) < 300);
});

test('ungenauer, alter oder springender Standort führt zu nichts', () => {
  const q = (s, x, genau = 10) => ({ t: T0 + s * 1000, ...ort(x, 0), genau }), eben = [0, 10, 20, 30].map((s) => q(s, 0));
  const ruf = (spur, jetzt = T0 + 30000) => lage({ spur, eigener: re7, jetzt, merk: { drin: true } });
  assert.equal(ruf([]).grund, 'empfang'); assert.equal(ruf(eben, T0 + 5 * MIN).grund, 'empfang'); assert.equal(ruf(eben.map((x) => ({ ...x, genau: 900 }))).grund, 'empfang'); assert.equal(ruf(eben.slice(0, 2)).grund, 'anlauf');
  assert.ok(!['raus', 'anderer', 'abseits'].includes(ruf([...eben.slice(0, 3), q(30, -9000)]).art));
});

test('zeitBei ist die Umkehrung von meterZurZeit', () => {
  for (let m = 100; m < 40000; m += 700) if (!HALTE.some(([h]) => h === m)) assert.ok(Math.abs(meterZurZeit(re7.plan, zeitBei(re7.plan, m)) - m) < 40, `${m}`);
  assert.equal(zeitBei(re7.plan, -5), re7.plan[0].ab); assert.equal(zeitBei(re7.plan, 99999), re7.plan.at(-1).an);
});

test('Korrektur: nur deutliche Verspätung zählt, der Halt voraus bleibt trotz Meldung „vorbei“ stehen', () => {
  assert.equal(korrektur({ art: 'zug', m: 5000, spaet: 1 * MIN }, re7.plan), 0); assert.equal(korrektur({ art: 'zug', m: 5000, spaet: -5 * MIN }, re7.plan), 0);
  assert.equal(korrektur({ art: 'zug', m: 5000, spaet: 4 * MIN }, re7.plan), 4 * MIN); assert.equal(korrektur({ art: 'raus' }, re7.plan), 0);
  const kode = (p) => { let a = 0, b = 0, t = ''; const z = (v) => { v = v < 0 ? ~(v << 1) : v << 1; while (v >= 32) { t += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } t += String.fromCharCode(v + 63); }; for (const q of p) { const x = Math.round(q.lat * 1e5), y = Math.round(q.lon * 1e5); z(x - a); z(y - b); a = x; b = y; } return t; };
  const h = (i) => ({ name: `Halt ${i}`, ...punktBei(re7.str, re7.plan[i].m), arrival: new Date(re7.plan[i].an).toISOString(), departure: new Date(re7.plan[i].ab).toISOString() });
  const trip = { legs: [{ from: h(0), intermediateStops: [h(1), { ...h(1), name: 'entfällt', cancelled: true }, h(2)], to: h(3), legGeometry: { points: kode(re7.str.p), precision: 5 } }] }, { plan: p } = fahrplan(trip), jetzt = T0 + 9 * MIN;
  assert.deepEqual(naechsteHalte(trip, jetzt).map((x) => x.name), ['Halt 2', 'Halt 3']);
  const neu = naechsteHalte(anpassen(trip, p, 6000, 4 * MIN, jetzt), jetzt); assert.deepEqual(neu.map((x) => x.name), ['Halt 1', 'Halt 2', 'Halt 3']); assert.equal(new Date(neu[0].arrival).getTime(), T0 + 12 * MIN);
  const x = { mode: 'REGIONAL_RAIL', departure: h(0).departure, arrival: h(1).arrival, from: { stopId: 'a' }, to: { stopId: 'b' }, polyline: trip.legs[0].legGeometry.points, trips: [{ tripId: 'k', displayName: 'RE7 (1)' }] };
  const [k] = kandidaten([x, x, { ...x, mode: 'BUS' }]); assert.equal(k.name, 'RE7'); assert.equal(k.plan.length, 2); assert.equal(k.str.p.length, re7.str.p.length);
});
