import test from 'node:test';
import assert from 'node:assert/strict';
import { karteAus, stapel, sammeln, summe, zustand, zugDerKarte } from './fahrkarte.js';

const T = Date.parse('2026-12-23T17:00:00Z'), z = (m) => new Date(T + m * 60000).toISOString();
const halt = (name, track) => ({ name, track, lat: 51.7, lon: 7.8 });
const fahrt = (tripId, a, b, von, nach, mehr = {}) => ({ tripId, displayName: `${tripId} (1)`, mode: 'REGIONAL_RAIL', startTime: z(a), endTime: z(b), scheduledStartTime: z(a - 5), scheduledEndTime: z(b), from: halt(von, 'Gl.5'), to: halt(nach, '3'), realTime: true, ...mehr });
const fuss = (a, b) => ({ mode: 'WALK', startTime: z(a), endTime: z(b), from: halt('x'), to: halt('y') });
const it = (...legs) => ({ startTime: legs[0].startTime, endTime: legs.at(-1).endTime, legs });
const hamm = { name: 'Hamm (Westf) Hbf' }, muenster = { name: 'Münster Hauptbahnhof' };

test('Karte: Gleis, Verspätung, Umstiege und Strichcode', () => {
  const k = karteAus(it(fuss(-6, 0), fahrt('RE7', 0, 20, 'Hamm', 'Hiltrup', { intermediateStops: [{ arrival: z(10) }] }), fuss(20, 20), fahrt('RB1', 25, 34, 'Hiltrup', 'Münster')), hamm, muenster);
  assert.equal(k.umstiege, 1); assert.equal(k.spaetAb, 5); assert.equal(k.spaetAn, 0);
  assert.deepEqual(k.abschnitte.map((a) => a.art), ['fuss', 'fahrt', 'fahrt']); // Fußweg ohne Dauer fällt weg
  assert.equal(k.abschnitte[1].gleisAb, '5'); assert.equal(k.abschnitte[1].name, 'RE7'); assert.equal(k.km, 0);
  assert.deepEqual(k.striche, [[0.15, 1], [0.4, 0], [0.65, 1], [0.775, 1], [1, 1]]);
});
test('gleicher erster Zug, anderer Anschluss: zwei verschiedene Karten', () => {
  const mit = (x) => karteAus(it(fahrt('RE7', 0, 20, 'a', 'b'), fahrt(x, 25, 40, 'b', 'c')), hamm, muenster);
  assert.notEqual(mit('RB1').id, mit('RB2').id); assert.equal(mit('RB1').id, mit('RB1').id);
});
test('ausgefallene Verbindungen und reine Fußwege ergeben keine Karte', () => {
  assert.equal(karteAus(it(fahrt('RE7', 0, 9, 'a', 'b', { cancelled: true })), hamm, muenster), null);
  assert.equal(karteAus(it(fuss(0, 9)), hamm, muenster), null);
});
test('Sammlung: gleiche Fahrt nur einmal, gleiche Strecke als Stapel, nur Gefahrenes zählt', () => {
  const a = karteAus(it(fahrt('A', 0, 20, 'a', 'b')), hamm, muenster), b = karteAus(it(fahrt('B', 600, 630, 'a', 'b')), hamm, muenster), c = karteAus(it(fahrt('C', 0, 10, 'a', 'b')), muenster, hamm);
  a.km = 36; b.km = 36; c.km = 40;
  const s = [a, b, c, a].reduce(sammeln, []);
  assert.equal(s.length, 3);
  assert.deepEqual(stapel(s).map((x) => [x.karte.id, x.zahl]), [[b.id, 2], [c.id, 1]]);
  assert.deepEqual(summe(s, T + 30 * 60000), { fahrten: 2, km: 76, min: 30 });
  assert.deepEqual([-1, 0, 20].map((m) => zustand(a, T + m * 60000)), ['geplant', 'unterwegs', 'gefahren']);
});
test('3D zeigt den Zug, in dem man sitzt, nie den Bus', () => {
  const k = karteAus(it(fahrt('BUS', 0, 5, 'a', 'b', { mode: 'BUS' }), fahrt('RE', 6, 20, 'b', 'c'), fahrt('ICE', 25, 60, 'c', 'd')), hamm, muenster);
  assert.equal(zugDerKarte(k, T).tripId, 'RE'); assert.equal(zugDerKarte(k, T + 22 * 60000).tripId, 'ICE'); assert.equal(zugDerKarte(k, T + 90 * 60000).tripId, 'ICE');
  assert.equal(zugDerKarte(karteAus(it(fahrt('BUS', 0, 5, 'a', 'b', { mode: 'BUS' })), hamm, muenster), T), null);
});
