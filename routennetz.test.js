import test from 'node:test';
import assert from 'node:assert/strict';
import { einmal, glaetten, packen, wegeAus } from './routennetz.js';
import { polylinie } from './kern.js';

const L = (...p) => p.map(([lat, lon]) => ({ lat, lon }));
test('packen und polylinie sind Gegenstücke, auf vier Stellen genau', () => {
  for (let n = 0; n < 200; n++) {
    const p = Array.from({ length: 1 + (n % 9) }, () => ({ lat: Math.random() * 170 - 85, lon: Math.random() * 360 - 180 })), q = polylinie(packen(p), 4);
    assert.equal(q.length, p.length); q.forEach((x, i) => assert.ok(Math.abs(x.lat - p[i].lat) < 6e-5 && Math.abs(x.lon - p[i].lon) < 6e-5));
  }
});
test('Hin- und Gegenrichtung ergeben eine Strecke, ein Abzweig bleibt erhalten', () => {
  const hin = L([51, 7], [51, 7.1]), her = L([51.0002, 7.1], [51.0002, 7]), ab = L([51, 7.05], [51.05, 7.05]);
  assert.equal(einmal([hin, her]).length, 1); const n = einmal([hin, her, ab]); assert.equal(n.length, 2);
  assert.ok(Math.min(...n[1].map((p) => p.lat)) < 51.001, 'der Abzweig schließt an'); assert.ok(Math.max(...n[1].map((p) => p.lat)) > 51.049);
});
test('Glätten behält Enden und Ecken und wirft Gerades weg', () => {
  assert.deepEqual(glaetten([[0, 0], [10, 1], [20, 0], [20, 100]], 5), [[0, 0], [20, 0], [20, 100]]);
});
test('nur passende Linien, am Kasten abgeschnitten', () => {
  const a = { routes: [{ mode: 'BUS' }, { mode: 'TRAM' }], polylines: [{ polyline: { points: packen(L([51, 7], [51, 7.05], [51, 9]), 6), precision: 6 }, routeIndexes: [1] }, { polyline: { points: packen(L([51, 7], [51, 7.05]), 6), precision: 6 }, routeIndexes: [0] }] };
  const w = wegeAus(a, ['TRAM'], { west: 6, ost: 8, sued: 50, nord: 52 }); assert.equal(w.length, 1); assert.equal(w[0].length, 2);
  assert.deepEqual(wegeAus([{ mode: 'TRAM', polyline: packen(L([51, 7], [51.5, 7.5]), 5) }], ['TRAM'], { west: 6, ost: 8, sued: 50, nord: 52 }), [], 'Luftlinien fliegen raus');
});
test('das ausgelieferte Netz lädt und liegt in Deutschland', async () => {
  const { default: r } = await import('./routen.js'); assert.ok(r.fern.length > 300 && r.nah.length > 5000);
  for (const x of [...r.fern, ...r.nah]) { const p = polylinie(x, r.stellen); assert.ok(p.length > 1 && p.every((q) => q.lat > 47 && q.lat < 55.3 && q.lon > 5.5 && q.lon < 15.4)); }
});
