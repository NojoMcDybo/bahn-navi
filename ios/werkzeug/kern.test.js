import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { packen, ZIEL } from './kern.mjs';
import { TYPEN } from '../../zugarten.js';
import { istNacht } from '../../teile.js';
import { zugart, lackierung, zugZeichnen } from '../../sbahn.js';

const umgebung = vm.createContext({}); vm.runInContext(packen(), umgebung); // leer wie JavaScriptCore: kein fetch, kein document
const ruf = (name, ...x) => JSON.parse(vm.runInContext('ruf', umgebung)(name, JSON.stringify(x)));
const T = Date.parse('2026-12-23T17:00:00Z'), z = (m) => new Date(T + m * 60000).toISOString(), halt = (name, track) => ({ name, track, lat: 51.7, lon: 7.8, stopId: 'h' });
const fahrt = (tripId, a, b, von, nach) => ({ tripId, displayName: tripId, mode: 'REGIONAL_RAIL', startTime: z(a), endTime: z(b), scheduledStartTime: z(a), scheduledEndTime: z(b), from: halt(von, '5'), to: halt(nach, '3'), realTime: true });
const fuss = (a, b) => ({ mode: 'WALK', startTime: z(a), endTime: z(b), from: halt('x'), to: halt('y') }), it = (...legs) => ({ startTime: legs[0].startTime, endTime: legs.at(-1).endTime, legs });
const von = { name: 'Mein Standort', lat: 1, lon: 2, id: '1,2', hier: true }, nach = { name: 'Köln Hbf', lat: 50.9, lon: 6.9, id: 'k' };

test('die eingecheckte kern.js ist aktuell', () => assert.equal(readFileSync(ZIEL, 'utf8').replace(/\r\n/g, '\n'), packen(), 'node ios/werkzeug/kern.mjs ausführen'));
test('Suche: sortiert, Standort wird zur Haltestelle, zu Fuß erkannt', () => {
  const r = ruf('verbindungen', { itineraries: [it(fahrt('B', 30, 60, 'Hamm', 'Köln')), it(fuss(-5, 0), fahrt('A', 0, 40, 'Hamm', 'Köln'))], nextPageCursor: 'w' }, von, nach, T);
  assert.deepEqual(r.karten.map((k) => k.abschnitte.find((a) => a.art === 'fahrt').tripId), ['A', 'B']); assert.equal(r.karten[0].von.name, 'Hamm'); assert.equal(r.weiter, 'w'); assert.equal(JSON.stringify(r).includes('Mein Standort'), false);
  assert.deepEqual(ruf('verbindungen', { itineraries: [], direct: [{}] }, von, nach, T), { karten: [], beste: 0, weiter: null, zuFuss: true });
  const beste = (...l) => ruf('verbindungen', { itineraries: l.map(([a, b]) => it(fahrt(`${a}`, a, b, 'x', 'y'))) }, von, nach, T).beste;
  assert.equal(beste([0, 112], [2, 82], [30, 120]), 1); assert.equal(beste([0, 60], [10, 60]), 1); assert.equal(beste([0, 40], [10, 60]), 0);
});
test('Weg: Fußwege, knapper Umstieg und verpasster Anschluss', () => {
  const zeilen = (...l) => ruf('weg', ruf('verbindungen', { itineraries: [it(...l)] }, von, nach, T).karten[0]).zeilen.map((x) => [x.art, x.text, x.knapp ?? x.gleis]);
  assert.deepEqual(zeilen(fuss(-6, 0), fahrt('RE7', 0, 20, 'Hamm Hbf', 'Hagen Hbf'), fahrt('RE4', 23, 60, 'Hagen Hbf', 'Köln Hbf'), fuss(60, 65)), [
    ['wechsel', '6 min zu Fuß zum Start', false], ['halt', 'Hamm', '5'], ['zug', 'RE7 nach Hagen', undefined], ['halt', 'Hagen', '3'], ['wechsel', '3 min umsteigen, knapp', true], ['halt', 'Hagen', '5'], ['zug', 'RE4 nach Köln', undefined], ['halt', 'Köln', '3'], ['wechsel', '5 min zu Fuß zum Ziel', false]]);
  assert.deepEqual(zeilen(fahrt('A', 0, 20, 'a', 'b'), fahrt('B', 18, 60, 'b', 'c'))[3], ['wechsel', 'Anschluss verpasst', true]);
});
test('Hell und dunkel: App und Webseite wechseln in derselben Minute', () => {
  for (const ort of [von, { lat: 54.8, lon: 9.4 }, null]) for (let m = 0; m < 1440; m += 5) assert.equal(ruf('istNacht', T + m * 60000, ort), istNacht(T + m * 60000, ort), `${m}`);
});
const PUNKTE = { M: 1, L: 1, Q: 2, C: 3, Z: 0 }, BEKANNT = new Set('w s b f g d t l ro r rad um bg'.split(' ')) /* die Farben in Zug.swift */;
const passt = (gruppen) => { for (const g of gruppen) for (const f of [...g.teile, ...(g.schnitt ? [{ k: 'w', ...g.schnitt }] : [])]) { assert.ok(BEKANNT.has(f.k) || /^#[0-9a-f]{6}$/.test(f.k), f.k); assert.equal(f.p.length, 2 * [...f.o].reduce((s, b) => s + PUNKTE[b], 0)); assert.ok(f.p.every(Number.isFinite)); assert.equal(f.o[0], 'M'); } };
test('S-Bahnen tragen in der App dieselben Farben wie im Web, Züge mit Stromschiene haben keinen Bügel', () => {
  for (const [voll, lat, lon, farbe, buegel] of [['S1', 51.45, 7.0, '#3da932', true], ['S7', 52.52, 13.4, '#e2c384', false], ['S1', 53.55, 10, null, false], ['S1', 48.78, 9.18, '#f5c400', true]]) {
    const teile = ruf('zugBild', { voll, mode: 'SUBURBAN', ort: { lat, lon } }).gruppen.flatMap((g) => g.teile.map((t) => t.k)), web = zugart(voll, 'SUBURBAN', { q: { lat, lon } });
    if (farbe) assert.ok(teile.includes(farbe), `${voll} ${lat}: ${farbe}`); assert.equal(teile.includes('bg'), buegel, `${voll} ${lat}`);
    const farben = new Set([...zugZeichnen(web, lackierung(web)).matchAll(/fill:(#\w+)/g)].map((x) => x[1])); assert.ok(farben.size > 2); assert.deepEqual(new Set(teile.filter((k) => k[0] === '#')), farben);
  }
});
test('Heißt der Bahnhof nur „Hauptbahnhof“, bleibt nirgends eine Lücke', () => {
  assert.equal(ruf('ortsname', 'Hauptbahnhof'), 'Hauptbahnhof'); assert.equal(ruf('ortsname', 'Köln Hbf'), 'Köln');
  const w = ruf('weg', ruf('verbindungen', { itineraries: [it({ ...fahrt('S1', 0, 20, 'Hauptbahnhof', 'Vaihingen'), headsign: 'Hauptbahnhof' })] }, von, nach, T).karten[0]);
  assert.deepEqual(w.zeilen.map((x) => x.text), ['Hauptbahnhof', 'S1', 'Vaihingen']);
});
test('Zeichnung: jeder Zugtyp bleibt in seiner Länge und zwischen Schiene und Bügel', () => {
  const namen = [['ICE 1', 'HIGHSPEED_RAIL', '11'], ['IC 2442', 'LONG_DISTANCE', '35'], ['RE1', 'REGIONAL_RAIL'], ['RB89', 'REGIONAL_RAIL'], ['S1', 'SUBURBAN'], ['U47', 'SUBWAY'], ['TGV 1', 'HIGHSPEED_RAIL'], ['RJ 1', 'LONG_DISTANCE'], ['NJ 1', 'NIGHT_RAIL'], ['FLX 1', 'LONG_DISTANCE'], ['4', 'TRAM']];
  for (const [voll, mode, linie] of namen) { const b = ruf('zugBild', { voll, mode, linie, ort: { lat: 51.7, lon: 7.8 } }); passt(b.gruppen); for (const g of b.gruppen) for (const t of g.schnitt ? [g.schnitt] : g.teile) for (let i = 0; i < t.p.length; i += 2) assert.ok(t.p[i] > -0.6 && t.p[i] < b.laenge + 0.6 && t.p[i + 1] > 1 && t.p[i + 1] <= 8.05, `${voll} ${t.p[i]} ${t.p[i + 1]}`); }
  assert.ok(Object.keys(TYPEN).length > 30); assert.ok(ruf('zugBild', null).laenge > 100);
});
