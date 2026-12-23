import test from 'node:test';
import assert from 'node:assert/strict';
import { strecke } from './kern.js';
import { flotte, teilBei, ortBei, richtung, umriss, nahe } from './flotte.js';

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
