import test from 'node:test';
import assert from 'node:assert/strict';
import { strecke } from './kern.js';
import { packen } from './routennetz.js';
import { flotte, teilBei, ortBei, meterBei, richtung, umriss, nahe, schilder, finden } from './flotte.js';

const T = Date.parse('2026-12-23T17:00:00Z'), z = (m) => new Date(T + m * 60000).toISOString();
const kodiert = (punkte) => { let a = 0, b = 0; const w = (v) => { let x = v < 0 ? -v * 2 - 1 : v * 2, s = ''; while (x >= 32) { s += String.fromCharCode((x % 32) + 32 + 63); x = Math.floor(x / 32); } return s + String.fromCharCode(x + 63); }; return punkte.map(([p, q]) => { const x = Math.round(p * 1e5), y = Math.round(q * 1e5), s = w(x - a) + w(y - b); a = x; b = y; return s; }).join(''); };
const teil = (id, mode, ab, an, von, nach, mehr) => ({ mode, trips: [{ tripId: id, displayName: `${id} (123)` }], from: { stopId: String(von), lat: 51, lon: von }, to: { stopId: String(nach), lat: 51, lon: nach }, departure: z(ab), arrival: z(an), scheduledArrival: z(an - 4), realTime: true, polyline: kodiert([[51, von], [51, nach]]), ...mehr });

test('nur Schienenverkehr, Teilstrecken je Zug sortiert, Verspätung in Minuten', () => {
  const f = flotte([teil('RE7', 'REGIONAL_RAIL', 12, 20, 7.5, 8), teil('RE7', 'REGIONAL_RAIL', 0, 10, 7, 7.5), teil('X', 'BUS', 0, 10, 7, 8), teil('Y', 'AIRPLANE', 0, 10, 7, 8), teil('ICE 1', 'HIGHSPEED_RAIL', 0, 10, 7, 8)]);
  assert.deepEqual([...f.values()].map((x) => [x.name, x.klasse, x.teile.map((q) => (q.ab - T) / 60000)]), [['RE7', 'regio', [0, 12]], ['ICE 1', 'fern', [0]]]); assert.equal(f.get('RE7').teile[0].spaet, 4);
});
test('Ort: fährt, wartet am Halt, verschwindet vor und nach der Fahrt', () => {
  const x = flotte([teil('A', 'SUBURBAN', 0, 10, 7, 7.5), teil('A', 'SUBURBAN', 12, 20, 7.5, 8)]).get('A'), lon = (m) => { const q = teilBei(x, T + m * 60000); return q && ortBei(q, T + m * 60000).lon; };
  assert.ok(Math.abs(lon(5) - 7.25) < 0.001); assert.equal(lon(11), 7.5); assert.ok(Math.abs(lon(16) - 7.75) < 0.001);
  assert.equal(lon(-1), 7); assert.equal(lon(-5), null); assert.equal(lon(22), 8); assert.equal(lon(30), null);
  let vor = 0; for (let m = 0; m <= 20; m += 0.25) { const l = lon(m); assert.ok(l >= vor); vor = l; }
});
test('Umriss liegt auf dem Gleis, endet an der Spitze und ist höchstens so lang wie der Zug', () => {
  const q = flotte([teil('A', 'SUBURBAN', 0, 10, 7, 7.5)]).get('A').teile[0], u = umriss(q, T + 5 * 60000, 200);
  assert.ok(u.length > 2 && u.every((p) => Math.abs(p.lat - 51) < 1e-9)); assert.ok(Math.abs(u.at(-1).lon - 7.25) < 0.001); assert.ok(Math.abs((u.at(-1).lon - u[0].lon) * 70050 - 200) < 2);
  assert.equal(umriss(q, T, 200).every((p) => p.lon === 7), true);
});
test('Ausschnitt und Weitergabe entpackter Strecken', () => {
  const roh = [teil('A', 'SUBURBAN', 0, 10, 7, 7.5)], a = flotte(roh), q = a.get('A').teile[0]; ortBei(q, T);
  assert.equal(flotte(roh, a).get('A').teile[0].str, q.str);
  assert.equal(nahe(q, { west: 7.2, ost: 7.3, sued: 50.9, nord: 51.1 }), true); assert.equal(nahe(q, { west: 9, ost: 10, sued: 50.9, nord: 51.1 }), false);
});
test('Pfeil zeigt in Fahrtrichtung, auch am ersten und letzten Meter', () => {
  for (const [nach, soll] of [[[51, 7.1], 90], [[51, 6.9], 270], [[51.1, 7], 0], [[50.9, 7], 180]]) { const str = strecke([{ lat: 51, lon: 7 }, { lat: nach[0], lon: nach[1] }]); for (const m of [0, str.laenge / 2, str.laenge]) { const d = Math.abs(richtung(str, m) - soll); assert.ok(Math.min(d, 360 - d) < 0.5); } }
});
test('Züge auf der Grenze einer geteilten Abfrage zählen nur einmal', () => {
  const a = teil('A', 'SUBURBAN', 0, 10, 7, 7.5); assert.equal(flotte([a, { ...a }]).get('A').teile.length, 1);
});
const breit = (teile, mehr) => teile.reduce((s, q) => s + q.n.length * 8 + 12, 0) + (mehr ? 20 : 0), zug = (id, n, x, y = 0, k = 'regio') => ({ id, n, k, x, y }), wo = (g) => new Map(g.flatMap((q) => q.alle.map((w) => [w.id, q])));
const namen = (g) => g.filter((q) => !q.weg).map((q) => q.teile.map((w) => w.n).join('/') + (q.mehr ? `+${q.mehr}` : ''));
test('nur überlappende Schilder verschmelzen und trennen sich, sobald Platz ist', () => { // RE3 ist 36 breit, RB32 44: ab 40 Abstand passen beide
  const s = (x, v) => schilder([zug(1, 'RE3', 0), zug(2, 'RB32', x)], breit, v), nah = s(20);
  assert.deepEqual(namen(nah), ['RE3/RB32']); assert.equal(nah[0].x, 10); assert.deepEqual(namen(s(40)), ['RE3', 'RB32']);
  assert.deepEqual(namen(s(42, wo(nah))), ['RE3/RB32']); assert.deepEqual(namen(s(45, wo(nah))), ['RE3', 'RB32']);
  assert.deepEqual(namen(schilder([zug(1, 'S7', 0), zug(2, 'S7', 5), zug(3, 'S5', 5)], breit)), ['S7/S5']);
  assert.deepEqual(namen(schilder([1, 2, 3, 4, 5].map((i) => zug(i, `S${i}`, i)), breit)), ['S1/S2/S3+2']);
});
test('ein ausgewichenes Schild kommt zurück nach oben, sobald dort Platz ist', () => {
  const s = (x, v) => schilder([zug(1, 'RE3', 0), zug(2, 'RB32', x), zug(3, 'S1', 55)], breit, v), eng = s(20);
  assert.equal(eng.find((g) => g.unten)?.teile[0].n, 'S1'); assert.ok(!s(300, wo(eng)).some((g) => g.unten));
});
test('eine Kette von Zügen wird nicht zu einem einzigen Schild', () => {
  const g = schilder(Array.from({ length: 12 }, (_, i) => zug(i, `S${i}`, i * 20)), breit); assert.ok(g.length >= 5, String(g.length)); for (const q of g) assert.ok(Math.max(...q.alle.map((z) => Math.abs(z.x - q.x))) < 40);
});
test('sichtbare Schilder überlappen nie, bleiben bei ihren Zügen, und kein Zug geht verloren', () => {
  let v = new Map();
  for (let r = 0; r < 80; r++) { const zuege = Array.from({ length: 1 + r }, (_, id) => zug(id, `Z${id}`, Math.random() * 500, Math.random() * 500)), g = schilder(zuege, breit, v), da = g.filter((q) => !q.weg); v = wo(g);
    assert.deepEqual(g.flatMap((q) => q.alle.map((z) => z.id)).sort((x, y) => x - y), zuege.map((z) => z.id)); assert.ok(!g[0].weg); // der wichtigste Zug behält seinen Namen
    for (const p of da) { for (const z of p.alle) assert.ok(Math.abs(z.x - p.x) < 60 && Math.abs(z.y - p.u) < 80); for (const q of da) if (p !== q) assert.ok(Math.abs(p.x - q.x) >= (p.b + q.b) / 2 || Math.abs(p.u - q.u) >= 20); } }
});
test('Suche findet Züge nach Name, Anfang und Nummer', () => {
  const z = ['RE3', 'RE34', 'ICE 26', 'ICE 278', 'S9', 'Ex6 (IC 554)', '26'].map((name, id) => ({ id, name })), f = (s) => { const m = finden(s, z); return m && [...m].map((i) => z[i].name); };
  assert.deepEqual(f('re 3'), ['RE3']); assert.deepEqual(f('RE'), ['RE3', 'RE34']); assert.deepEqual(f('ice2'), ['ICE 26', 'ICE 278']); assert.deepEqual(f('26'), ['ICE 26', '26']);
  assert.deepEqual(f('RE3 / S9'), ['RE3', 'S9']); assert.deepEqual(f('re3 und ice 26'), ['RE3', 'ICE 26']); assert.deepEqual(f('ic 554'), ['Ex6 (IC 554)']);
  assert.deepEqual(f('RE99'), []); for (const leer of ['', '  ', ' / ,', '()']) assert.equal(f(leer), null);
});
test('grobe Linien: gleicher Ort auf 100 m, gleiche Richtung, und feine ersetzen sie', () => {
  const punkte = Array.from({ length: 60 }, (_, i) => ({ lat: 51 + i * 0.0021, lon: 7 + i * 0.0043 })), lang = (s) => { const x = teil('A', 'SUBURBAN', 0, 10, 7, 7.25); return { ...x, polyline: packen(punkte, s) }; };
  const fein = flotte([lang(5)]), grob = flotte([lang(3)], new Map(), 3), [f, g] = [fein, grob].map((m) => m.get('A').teile[0]);
  for (let m = 1; m < 10; m++) { const t = T + m * 60000, a = ortBei(f, t), b = ortBei(g, t); assert.ok(Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 70000) < 100); assert.ok(Math.abs(richtung(f.str, meterBei(f, t)) - richtung(g.str, meterBei(g, t), 750)) < 8); }
  assert.equal(flotte([lang(5)], grob).get('A').teile[0].str, undefined);
});
