import test from 'node:test';
import assert from 'node:assert/strict';
import { abschnittBei, ausschnitt, blickMeter, lageText, routeLesen, umstiegText, woText } from './route.js';

const T = Date.parse('2026-12-24T12:00:00+01:00'), min = (x) => T + x * 60000;
const zug = (name, halte, a, b, mehr) => ({ name, folgt: true, a, b, plan: halte.map(([n, an, ab], i) => ({ name: n, m: i * 10000, an: min(an), ab: min(ab) })), ...mehr });
const s9 = zug('S9 (30912)', [['Haltern', 0, 0], ['Bottrop', 20, 21], ['Essen', 40, 42], ['Wuppertal', 80, 80]], 1, 2);
const re2 = zug('RE2 (1)', [['Düsseldorf', 10, 10], ['Essen', 50, 52], ['Münster', 110, 112], ['Osnabrück', 140, 140]], 1, 2, { gleis: '4' });

test('Route kommt als Liste, sonst gilt der einzelne Zug mit Anschluss', () => {
  const P = (o) => new URLSearchParams(o);
  assert.deepEqual(routeLesen(P({ trip: 'x', route: JSON.stringify([['a', 'Bottrop', 'Essen', 5], ['b', 'Essen', 'Münster', 6]]) })).map((x) => x.tripId), ['a', 'b']);
  assert.deepEqual(routeLesen(P({ trip: 'x', route: 'kaputt' })), [{ tripId: 'x', von: null, nach: null, zeit: 0 }]);
  assert.deepEqual(routeLesen(P({ trip: 'x', halt: 'Essen', um: 'y', von: 'Essen', nach: 'Münster' })).map((x) => x.nach), ['Essen', 'Münster']);
  assert.deepEqual(routeLesen(P({})), []);
});
test('Einstieg und Ausstieg, auch wenn ein Halt zweimal vorkommt oder fehlt', () => {
  assert.deepEqual(ausschnitt(s9.plan, { von: 'Bottrop', nach: 'Essen' }), { a: 1, b: 2, gefunden: true });
  assert.deepEqual(ausschnitt(s9.plan, { von: null, nach: null }), { a: 0, b: 3, gefunden: true });
  assert.deepEqual(ausschnitt(s9.plan, { von: 'Köln', nach: 'Essen' }), { a: 0, b: 2, gefunden: false });
  const ring = zug('S41', [['Ost', 0, 0], ['West', 30, 30], ['Ost', 60, 60], ['West', 90, 90]], 0, 3).plan;
  assert.deepEqual(ausschnitt(ring, { von: 'Ost', nach: 'West', zeit: min(61) }), { a: 2, b: 3, gefunden: true });
});
test('Nach dem Aussteigen zählt der nächste Zug, der Blick wartet am Bahnsteig', () => {
  const z = [s9, re2];
  assert.equal(abschnittBei(z, min(39)), s9); assert.equal(abschnittBei(z, min(40)), re2);
  assert.equal(abschnittBei(z, min(40.2), 25000), s9); assert.equal(abschnittBei(z, min(40.5), 25000), re2);
  assert.equal(blickMeter(re2, 2000, true), 10000); assert.equal(blickMeter(re2, 2000, false), 2000); assert.equal(blickMeter(re2, 25000, true), 20000);
});
test('Wo der erste Zug gerade ist, bevor man einsteigt', () => {
  assert.equal(woText(s9, min(-60)), 'Startet um 12:00 in Haltern'); assert.equal(woText(s9, min(-24 * 60)), 'Startet am Do., 24.12. um 12:00 in Haltern');
  assert.equal(woText(s9, min(0)), 'Jetzt in Haltern'); assert.equal(woText(s9, min(10)), 'Jetzt vor Bottrop'); assert.equal(woText(s9, min(20)), '');
  assert.equal(woText({ ...s9, a: 0 }, min(-60)), '');
});
test('Die Tafel sagt, was als Nächstes zählt', () => {
  const w = [s9, re2], bus = { ...zug('Bus 12', [['Münster', 115, 115], ['Uni', 125, 125]], 0, 1), folgt: false };
  assert.equal(lageText(w, s9, min(10)), 'Kommt um 12:20 nach Bottrop');
  assert.equal(lageText(w, s9, min(30)), 'Nächster Halt Essen um 12:40, dort umsteigen');
  assert.equal(lageText(w, s9, min(40)), 'In Essen umsteigen: RE2 ab 12:52, Gleis 4');
  assert.equal(lageText(w, re2, min(45)), 'RE2 kommt um 12:50 nach Essen, Gleis 4');
  assert.equal(lageText(w, re2, min(51)), 'Hält in Essen bis 12:52');
  assert.equal(lageText(w, re2, min(110)), 'Am Ziel angekommen');
  assert.equal(lageText([...w, bus], re2, min(111)), 'In Münster umsteigen: Bus 12 ab 13:55');
  const spaet = zug('RB1', [['Uni', 140, 140], ['Ziel', 150, 150]], 0, 1); assert.equal(lageText([...w, bus, spaet], spaet, min(112)), 'Weiter mit Bus 12 ab 13:55, an 14:05'); assert.equal(lageText([...w, bus, spaet], spaet, min(130)), 'Abfahrt in Uni um 14:20');
  const allein = { ...s9, a: 0, b: 3 }; assert.equal(lageText([allein], allein, min(79)), 'Nächster Halt Wuppertal um 13:20'); assert.equal(lageText([allein], allein, min(80)), 'Am Ziel angekommen');
  assert.equal(umstiegText(s9, re2), 'Hier umsteigen: RE2 ab 12:52'); assert.equal(umstiegText(s9, re2, true), 'RE2 ab 12:52'); assert.equal(umstiegText({ ...s9, b: 2, plan: s9.plan.map((h) => ({ ...h, an: h.an + 9 * 60000 })) }, re2, true), 'Knapper Umstieg: RE2 ab 12:52');
  const weg = { ...re2, plan: re2.plan.map((h) => ({ ...h, an: h.an - 15 * 60000, ab: h.ab - 15 * 60000 })) }; assert.equal(lageText([s9, weg], s9, min(41)), 'Anschluss verpasst: RE2 fuhr um 12:37');
});
