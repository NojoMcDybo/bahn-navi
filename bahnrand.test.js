import test from 'node:test';
import assert from 'node:assert/strict';
import { aufstellort, auswerten, deuten, dingeHolen, einordnen, gruppen, querschnitt } from './bahnrand.js';

const S = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [`railway:signal:${k}`, v]));
test('Signale und Tafeln werden erkannt, Unbekanntes bleibt weg', () => {
  assert.deepEqual(deuten({ railway: 'milestone', 'railway:position': '73.4' }), { art: 'km', text: ['73', '4'] });
  assert.deepEqual(deuten({ railway: 'milestone', 'railway:position': '167,0+12' }).text, ['167', '0']); assert.equal(deuten({ railway: 'milestone' }), null);
  assert.equal(deuten({ railway: 'signal', ...S({ main: 'DE-ESO:ks', speed_limit: 'DE-ESO:zs3' }) }).art, 'haupt'); assert.equal(deuten({ railway: 'signal', ...S({ combined: 'DE-ESO:ks', distant: 'x' }) }).art, 'haupt');
  assert.equal(deuten({ railway: 'signal', ...S({ distant: 'DE-ESO:vr' }) }).art, 'vor');
  assert.deepEqual(deuten({ railway: 'signal', ...S({ speed_limit: 'DE-ESO:lf7', 'speed_limit:speed': '120' }) }), { art: 'lf7', text: ['12'] });
  assert.equal(deuten({ railway: 'signal', ...S({ speed_limit: 'DE-ESO:lf7', 'speed_limit:speed': '?' }) }), null); assert.equal(deuten({ railway: 'signal', ...S({ minor: 'DE-ESO:sh1' }) }), null);
});
const weg = { type: 'way', nodes: [1, 2, 3], geometry: [{ lat: 50, lon: 9 }, { lat: 50, lon: 9.001 }, { lat: 50, lon: 9.002 }] }, sig = (richtung, seite) => ({ type: 'node', id: 2, lat: 50, lon: 9.001, tags: { railway: 'signal', ...S({ main: 'DE-ESO:ks', direction: richtung, position: seite }) } });
const proben = Array.from({ length: 16 }, (_, i) => ({ lat: 50, lon: 9 + (i * 10) / (111320 * Math.cos((50 * Math.PI) / 180)) }));
test('ein Signal steht rechts vom Gleis in der Richtung, für die es gilt', () => {
  const schnitt = [{ q: -4.5 }, { q: 0 }], setze = (r, s) => { const [d] = einordnen(auswerten([weg, sig(r, s)]), proben, 1000, 10); return { ...d, ort: aufstellort(d, schnitt) }; };
  const vor = setze('forward', 'right'); assert.equal(vor.mit, 1); assert.ok(Math.abs(vor.m - 1071.6) < 1, String(vor.m)); assert.ok(vor.ort > 2 && vor.ort < 3);
  const gegen = setze('backward', 'right'); assert.equal(gegen.mit, -1); assert.ok(gegen.ort < -2); assert.ok(setze('forward', 'left').ort < -2);
  assert.deepEqual(auswerten([sig('forward')]), []); // ohne Gleis keine Richtung
});
test('rechts der Fahrtlinie ist positiv, auch im Querschnitt', () => {
  const [d] = einordnen([{ art: 'km', lat: 50 - 5 / 111320, lon: proben[5].lon, r: null }], proben, 0, 10); assert.ok(Math.abs(d.q - 5) < 0.1, String(d.q)); assert.equal(d.mit, 0); // nach Osten, der Punkt liegt südlich
  const l = (y, strom) => ({ l: [[-50, y], [50, y]], strom }), q = querschnitt([0, 0], [1, 0], [l(5, true), l(0, true), l(0.4, true), l(20, true), l(30, false), { l: [[0, -9], [3, 9]], strom: true }]);
  assert.deepEqual(q.map((x) => x.q), [0, 5, 20, 30]); assert.deepEqual(gruppen(q), [[0, 5], [20]]);
});
test('bricht Overpass ab, ist das ein Fehler und keine leere Strecke', async (k) => {
  k.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ elements: [], remark: 'runtime error' }))); await assert.rejects(dingeHolen(proben), /runtime/);
});
