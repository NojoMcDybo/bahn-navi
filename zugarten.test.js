import test from 'node:test';
import assert from 'node:assert/strict';
import { zugart, zugText, TYPEN } from './zugarten.js';

const muenster = { lat: 51.96, lon: 7.63 }, hamburg = { lat: 53.55, lon: 9.99 };
test('ICE: Baureihe kommt aus der Linie, Alternativen werden genannt', () => {
  const a = zugart('ICE 956', 'HIGHSPEED_RAIL', { linie: '10' });
  assert.equal(a.typ, 'ice2'); assert.equal(a.teile.length, 8); assert.equal(a.laenge, 205);
  assert.equal(zugText(a), 'Üblich hier: ICE 2 oder ICE 4 (kurz), etwa 205 m');
});
test('ohne Linie bleibt es bei einer Schätzung', () => {
  const a = zugart('ICE 1171', 'HIGHSPEED_RAIL');
  assert.equal(a.form, 'ice4'); assert.equal(a.bekannt, false); assert.match(zugText(a), /geschätzt/);
});
test('Regionallinien gelten nur in NRW, Zugnummer in Klammern stört nicht', () => {
  const a = zugart('RE7 (32718)', 'REGIONAL_RAIL', { q: muenster });
  assert.equal(a.typ, 'talent2'); assert.equal(a.zuege, 2); assert.equal(a.teile.length, 10);
  assert.equal(zugart('RE7', 'REGIONAL_RAIL', { q: hamburg }).bekannt, false);
  assert.equal(zugart('RE 11', 'REGIONAL_RAIL', { q: muenster }).typ, 'hc');
});
test('Gattungen und unbekannte Züge', () => {
  for (const [n, m, typ] of [['RJX 60', 'HIGHSPEED_RAIL', 'rj'], ['NJ 421', 'NIGHT_RAIL', 'nacht'], ['FLX30', 'LONG_DISTANCE', 'flix'], ['IC 2045', 'LONG_DISTANCE', 'ic1'], ['EC 8', 'LONG_DISTANCE', 'ic1'], ['U47', 'SUBWAY', 'ubahn'], ['XY 1', 'WAS_NEUES', 'regio']]) assert.equal(zugart(n, m).typ, typ, n);
});
test('jede Linie zeigt auf einen Typ, Längen sind plausibel', () => {
  for (let i = 0; i < 100; i++) for (const [n, m] of [[`ICE ${i}`, 'HIGHSPEED_RAIL'], [`IC ${i}`, 'LONG_DISTANCE'], [`RE${i}`, 'REGIONAL_RAIL'], [`RB${i}`, 'REGIONAL_RAIL'], [`S${i}`, 'SUBURBAN']]) {
    const a = zugart(n, m, { linie: String(i), q: muenster });
    assert.ok(a.laenge >= 24 && a.laenge <= 400, `${n}: ${a.laenge} m`); assert.ok(TYPEN[a.typ]);
  }
});
