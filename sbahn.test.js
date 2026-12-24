import test from 'node:test';
import assert from 'node:assert/strict';
import { zugart, lackierung, zugZeichnen } from './sbahn.js';
import { zugart as artSonst, zugText, LACK } from './zugarten.js';

const ORT = { essen: [51.45, 7.01], koeln: [50.94, 6.96], hannover: [52.377, 9.741], paderborn: [51.72, 8.74], leipzig: [51.345, 12.38], dresden: [51.04, 13.73], mainz: [50.0, 8.26], mannheim: [49.48, 8.47], stuttgart: [48.784, 9.18], berlin: [52.52, 13.38], bremen: [53.083, 8.81], freiburg: [47.997, 7.84], karlsruhe: [48.99, 8.4], kiel: [54.31, 10.13] };
const bei = (o, betreiber) => ({ q: { lat: ORT[o][0], lon: ORT[o][1] }, betreiber });
test('Linie und Ort bestimmen Fahrzeug und Farben', () => {
  for (const [name, o, typ, lack, betreiber] of [['S9 (30915)', 'essen', 'flirt5xl', 'vrr'], ['S 6', 'essen', 'br422', 'db'], ['S12', 'koeln', 'br423', 'db'], ['S5', 'paderborn', 'flirt3xl', 'transdev'], ['S5X', 'leipzig', 'mireo', 'mdsb'], ['S2', 'leipzig', 'talent3', 'mdsilber'], ['S1', 'dresden', 'dosto2', 'db'],
    ['S6', 'mainz', 'mireo', 'neckar', 'DB Regio AG Mitte Region Südwest'], ['S8', 'mainz', 'br430', 'db', 'DB Regio AG S-Bahn Rhein-Main'], ['S1', 'mannheim', 'br425', 'db'], ['S1', 'stuttgart', 'br430', 'stuttgart'], ['S7', 'berlin', 'br481', 'berlin'], ['RS1', 'bremen', 'conti3', 'transdev'], ['S2', 'freiburg', 'talentdrei', 'bwegt'], ['RB40', 'essen', 'flirt5xl', 'vrr']]) {
    const a = zugart(name, 'SUBURBAN', bei(o, betreiber)); assert.deepEqual([a.typ, lackierung(a, betreiber)], [typ, lack], `${name} in ${o}`); assert.ok(LACK[lack]);
  }
  assert.equal(zugart('S4', 'REGIONAL_RAIL', bei('karlsruhe')).lack, 'avg');
  assert.equal(zugText(zugart('S9', 'SUBURBAN', bei('essen'))), 'Üblich hier: Stadler FLIRT 3 XL, etwa 106 m');
});
test('alles andere bleibt wie in zugarten.js', () => {
  for (const [n, m, w] of [['ICE 956', 'HIGHSPEED_RAIL', { linie: '10' }], ['RE7', 'REGIONAL_RAIL', bei('koeln')], ['S1', 'SUBURBAN', bei('kiel')], ['S1', 'SUBURBAN', {}]]) assert.deepEqual(zugart(n, m, w), artSonst(n, m, w));
});
test('die Zeichnung trägt die Farben, ohne Lücken und für jeden Wagen', () => {
  for (const [n, o] of [['S9', 'essen'], ['S7', 'berlin'], ['S1', 'stuttgart'], ['S4', 'karlsruhe'], ['S28', 'essen'], ['S1', 'leipzig']]) {
    const a = zugart(n, 'REGIONAL_RAIL', bei(o)), b = zugZeichnen(a, a.lack); assert.equal(b.split(`fill:${LACK[a.lack].t}`).length - 1 >= a.teile.length * (n === 'S4' ? 1 : 2), true, n);
    assert.equal(/NaN|undefined/.test(b), false); assert.equal((b.match(/<g/g) ?? []).length, (b.match(/<\/g>/g) ?? []).length); assert.equal((b.match(/class="b"/g) ?? []).length, a.zuege * 2, `${n}: jede Frontscheibe bleibt`);
  }
});
