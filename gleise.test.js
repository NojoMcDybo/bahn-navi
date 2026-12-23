import test from 'node:test';
import assert from 'node:assert/strict';
import { angleichen, versatz, versetzt, einzeln, beruehren } from './gleise.js';

const linie = (y, zwei, x0 = 0, x1 = 500) => Object.assign([[x0, y], [x1, y]], { zwei });
const fahrt = (y, zurueck) => { const p = Array.from({ length: 50 }, (_, i) => [i * 10, y(i)]); return zurueck ? p.reverse() : p; };

test('zweigleisig: Gegenrichtungen bekommen getrennte Gleise, jeweils rechts', () => {
  const g = [linie(0, true)]; // Osten ist +x, Süden +y: nach Osten liegt rechts im Süden
  for (const k of angleichen(fahrt(() => 0), g, 4.5)) assert.equal(k.y, 2.25);
  for (const k of angleichen(fahrt(() => 0, true), g, 4.5)) assert.equal(k.y, -2.25);
});
test('Zug bleibt auf einem Gleis, auch wenn die Fahrtlinie zwischen zweien zittert', () => {
  const g = [linie(0), linie(5)], k = angleichen(fahrt((i) => 2.2 + (i % 2) * 0.7), g, 4.5);
  assert.equal(new Set(k.map((x) => x.l)).size, 1);
});
test('Gleiswechsel über mehrere Punkte statt Sprung', () => {
  const v = versatz(fahrt(() => 0), [linie(1, false, 0, 250), linie(-3, false, 250, 500)], 4.5);
  for (let i = 1; i < v.length; i++) assert.ok(Math.abs(v[i].y - v[i - 1].y) < 0.4);
});
test('ohne Gleis und bei kreuzendem Gleis gilt die Fahrtlinie', () => {
  for (const g of [[], [Object.assign([[250, -200], [250, 200]], {})], [linie(60)]]) for (const v of versatz(fahrt(() => 0), g, 4.5)) assert.deepEqual([v.x, v.y, v.l], [0, 0, null]);
  assert.deepEqual(angleichen([], [], 4.5), []);
});
test('zweigleisige Linie wird zu zwei Gleisen im richtigen Abstand', () => {
  assert.deepEqual(versetzt([[0, 0], [10, 0]], 2), [[0, 2], [10, 2]]);
  assert.deepEqual(einzeln([linie(0, true), linie(9)], 5).map((l) => l[0][1]), [-2.5, 2.5, 9]);
});
test('Wagen berühren sich nur, wenn sie sich wirklich überlappen', () => {
  const k = (x, y, w = 0) => ({ x, y, w, l: 13, b: 1.8 });
  assert.equal(beruehren(k(0, 0), k(0, 4.5)), false); // Nachbargleis
  assert.equal(beruehren(k(0, 0), k(20, 0)), true); // ineinander gefahren
  assert.equal(beruehren(k(0, 0), k(27, 0)), false); // Wagen dahinter
  assert.equal(beruehren(k(0, 0), k(5, 5, Math.PI / 2)), true); // kreuzt
});
test('ist die Spur belegt, weicht der Zug dort auf ein freies Gleis aus und kehrt zurück', () => {
  const g = [linie(0), linie(9)], k = angleichen(fahrt(() => 0), g, 4.5, (i) => (i > 15 && i < 35 ? [{ l: g[0], s: 0 }] : []));
  assert.equal(k[25].l, g[1]); assert.equal(k[2].l, g[0]); assert.equal(k[47].l, g[0]);
  const e = angleichen(fahrt(() => 0), [g[0]], 4.5, () => [{ l: g[0], s: 0 }]); assert.equal(e[20].l, g[0]); // kein anderes da: bleibt auf dem Gleis
  const z = [linie(0, true)], v = angleichen(fahrt(() => 0), z, 4.5, () => [{ l: z[0], s: 1 }]); assert.equal(v[20].s, -1); // Gegengleis
});
