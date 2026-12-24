import test from 'node:test';
import assert from 'node:assert/strict';
import { nachspielen, auswerten } from './nachspielen.mjs';
import { strecke, punktBei, meterZurZeit } from '../kern.js';

const MIN = 60000, T0 = Date.UTC(2026, 11, 22, 12), p = Array.from({ length: 200 }, (_, i) => [51.68, 7.8 + i * 0.003]), str = strecke(p.map(([lat, lon]) => ({ lat, lon })));
const plan = [[0, -5, 0], [20000, 14, 15], [str.laenge, 28, 28]].map(([m, an, ab], i) => ({ name: `Halt ${i}`, m, an: T0 + an * MIN, ab: T0 + ab * MIN }));
/** Der Zug fährt wirklich `spaet` Minuten nach der gemeldeten Zeit los */
function aufnahme(spaet) {
  const wahr = plan.map((h, i) => ({ ...h, an: i ? h.an + spaet * MIN : h.an, ab: h.ab + spaet * MIN })), e = [{ a: 'zug', t: T0 - 2 * MIN, id: 'x', name: 'RE7 (1)', merk: {} }, { a: 'plan', t: T0 - 2 * MIN + 1, id: 'x', plan, p }];
  for (let t = T0 - 2 * MIN + 5000; t < T0 + 12 * MIN; t += 5000) {
    if (t === T0 - MIN) e.push({ a: 'marke', t, text: 'Eingestiegen' }); if (t === T0 + spaet * MIN) e.push({ a: 'marke', t, text: 'Zug fährt los' });
    e.push({ a: 'ort', t, ...punktBei(str, meterZurZeit(wahr, t)), genau: 15 });
  }
  return JSON.parse(JSON.stringify(e)); // so kommt sie aus der Datei
}

test('Zug steht vier Minuten länger: eine Rückfrage, keine falsche Behauptung, Abfahrt richtig gemessen', () => {
  const e = nachspielen(aufnahme(4)), a = auswerten(e);
  assert.deepEqual(a.falsch, []); assert.ok(a.fragen.length >= 1 && a.fragen.every((x) => x.art === 'steht'));
  assert.deepEqual(a.abfahrten.map((x) => [x.halt, x.sek]), [['Halt 0', 240]]); assert.equal(e.jetzt.at(-1).art, 'zug'); assert.equal(e.jetzt.at(-1).spaet, 4);
});
test('Antwort „Ja“ und Zugwechsel aus der Aufnahme gelten auch beim Nachspielen', () => {
  const e = aufnahme(4), ja = { a: 'ja', t: T0 + 2 * MIN + 1, merk: { drin: true, ja: T0 + 2 * MIN + 1 } }, mit = [...e, ja].sort((a, b) => a.t - b.t);
  assert.deepEqual(auswerten(nachspielen(mit)).fragen, []);
  const ohne = nachspielen([...e.filter((x) => x.t <= T0 + 8 * MIN), { a: 'zug', t: T0 + 8 * MIN + 1, id: null, merk: {} }, ...e.filter((x) => x.t > T0 + 8 * MIN)]); assert.equal(ohne.jetzt.at(-1).grund, 'suche');
});
test('falsche Behauptung im Zug wird gezählt, nach dem Aussteigen nicht', () => {
  const x = (min, art) => ({ t: T0 + min * MIN, art }), m = (min, text) => ({ a: 'marke', t: T0 + min * MIN, text });
  const a = auswerten({ jetzt: [x(1, 'raus'), x(5, 'raus'), x(12, 'raus')], marken: [m(2, 'Eingestiegen'), m(3, 'Zug fährt los'), m(10, 'Ausgestiegen')] });
  assert.deepEqual(a.falsch.map((y) => y.t), [T0 + 5 * MIN]);
});
test('grobe Standorte und alles vor einer Unterbrechung zählen nicht, wie in der Seite', () => {
  const e = aufnahme(0), bis = e.filter((x) => x.t <= T0 + 8 * MIN), t = T0 + 8 * MIN + 1;
  assert.equal(nachspielen(e.map((x) => (x.a === 'ort' ? { ...x, genau: 5000 } : x))).jetzt.length, 0);
  assert.equal(nachspielen(bis).jetzt.at(-1).art, 'zug');
  const neu = nachspielen([...bis, { a: 'neu', t }, { ...e[0], t }, { ...e[1], t }, { ...bis.at(-1), t: t + 1 }]); assert.equal(neu.jetzt.at(-1).grund, 'anlauf');
});
